import { Injectable, Logger } from '@nestjs/common';

export type PostAnalysis = {
  language: string | null;
  aiSummary: string;
  aiTags: string[];
};

export type Explanation = {
  text: string;
  // AiController only caches a 'claude' explanation -- caching a 'heuristic'
  // one would make a transient outage (or an unset key) a permanent answer.
  source: 'claude' | 'heuristic';
};

const MAX_TAGS = 5;
// Guards the prompt (and the bill) against a pathologically large post.
const MAX_CONTENT_CHARS = 4000;
// Bounds how long a publish/update (or an /explain call) can be blocked on
// Anthropic before giving up and falling back to the heuristic path.
const CLAUDE_TIMEOUT_MS = 8000;

class ClaudeApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  async analyzePost(input: { title: string; content: string }): Promise<PostAnalysis> {
    const content = input.content.slice(0, MAX_CONTENT_CHARS);
    const { value } = await this.withClaudeFallback(
      () => this.claudeAnalyze(input.title, content),
      () => heuristicAnalyze(input.title, content),
    );
    return { ...value, aiTags: dedupeTags(value.aiTags, value.language) };
  }

  async explainCode(input: {
    title: string;
    content: string;
    language: string | null;
  }): Promise<Explanation> {
    const content = input.content.slice(0, MAX_CONTENT_CHARS);
    const { value, source } = await this.withClaudeFallback(
      () => this.claudeExplain(input.title, content, input.language),
      () => heuristicExplain(input.title, content, input.language),
    );
    return { text: value, source };
  }

  // Owns the "no key -> heuristic; try Claude, catch -> log + heuristic"
  // control flow once, shared by analyzePost and explainCode, so the two
  // can't drift (e.g. one forgetting to log, or to fall back at all).
  private async withClaudeFallback<T>(
    primary: () => Promise<T>,
    fallback: () => T,
  ): Promise<{ value: T; source: 'claude' | 'heuristic' }> {
    if (!process.env.ANTHROPIC_API_KEY) {
      return { value: fallback(), source: 'heuristic' };
    }
    try {
      return { value: await primary(), source: 'claude' };
    } catch (error) {
      this.logClaudeFailure(error);
      return { value: fallback(), source: 'heuristic' };
    }
  }

  private logClaudeFailure(error: unknown): void {
    // A 401/403 means the key is missing/revoked/wrong -- that's a config
    // problem an operator should notice, not a transient blip to shrug off
    // at warn level like a timeout or a 5xx.
    if (error instanceof ClaudeApiError && (error.status === 401 || error.status === 403)) {
      this.logger.error(
        `Claude API rejected the request as unauthorized (status ${error.status}) -- ` +
          'check ANTHROPIC_API_KEY. Falling back to heuristic.',
      );
      return;
    }
    this.logger.warn(`Claude call failed, falling back to heuristic: ${error}`);
  }

  private async callClaude(prompt: string, maxTokens: number): Promise<string> {
    const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CLAUDE_TIMEOUT_MS);
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY as string,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new ClaudeApiError(response.status, `Anthropic API responded ${response.status}`);
      }
      const data = await response.json();
      const text = data?.content?.[0]?.text;
      if (typeof text !== 'string' || !text.trim()) {
        throw new Error('Anthropic API returned an empty response');
      }
      return text;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async claudeAnalyze(title: string, content: string): Promise<PostAnalysis> {
    const prompt =
      'You are analyzing a developer\'s code post for a social app. Given the title and ' +
      'content below, respond with ONLY a JSON object (no markdown fences, no commentary) of ' +
      'the exact shape {"language": string|null, "summary": string, "tags": string[]}. ' +
      '"language" is the primary programming language of the content, or null if it is not ' +
      'code. "summary" is one short sentence (under 160 characters) describing what the ' +
      `content does or is about. "tags" is 1-${MAX_TAGS} short lowercase topic tags (e.g. ` +
      `"recursion", "api", "css-grid").\n\nTitle: ${title}\n\nContent:\n${content}`;
    const raw = await this.callClaude(prompt, 300);
    const parsed = parseAnalysis(raw);
    if (!parsed) {
      throw new Error('Could not parse Claude analysis response');
    }
    return parsed;
  }

  private async claudeExplain(
    title: string,
    content: string,
    language: string | null,
  ): Promise<string> {
    const prompt =
      `Explain the following ${language ?? ''} code/post from a developer social app in ` +
      'plain English, in 2-4 short sentences a less experienced developer could follow. ' +
      `Do not repeat the raw code back verbatim.\n\nTitle: ${title}\n\nContent:\n${content}`;
    const raw = await this.callClaude(prompt, 400);
    return raw.trim();
  }
}

function parseAnalysis(raw: string): PostAnalysis | null {
  try {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end === -1 || end < start) {
      return null;
    }
    const parsed = JSON.parse(raw.slice(start, end + 1));
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    if (!summary) {
      return null;
    }
    const language = typeof parsed.language === 'string' ? parsed.language : null;
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((tag: unknown): tag is string => typeof tag === 'string' && tag.trim().length > 0)
          .slice(0, MAX_TAGS)
      : [];
    return { language, aiSummary: summary, aiTags: tags };
  } catch {
    return null;
  }
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

// A language's own tag always leads, deduped against itself and against any
// overlapping keyword tag (case-insensitively) -- both Claude's own tag list
// and the keyword heuristic can otherwise repeat the language name.
function dedupeTags(tags: string[], language: string | null): string[] {
  const languageTag = language?.toLowerCase().trim() || null;
  const rest: string[] = [];
  const seen = new Set<string>(languageTag ? [languageTag] : []);
  for (const raw of tags) {
    const tag = raw.toLowerCase().trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    rest.push(tag);
  }
  const ordered = languageTag ? [languageTag, ...rest] : rest;
  return ordered.slice(0, MAX_TAGS);
}

// Each pattern is chosen to be reasonably unique to its language so checking
// order doesn't matter for correctness (e.g. Go's `:=` and TypeScript's
// `<Generic>` syntax were dropped from here specifically because they also
// match Python's walrus operator and Rust's `Option<T>` respectively).
const LANGUAGE_SIGNATURES: { language: string; pattern: RegExp }[] = [
  { language: 'Rust', pattern: /\bfn\s+\w+\s*\(|\blet mut\b|::<|\bimpl\s+\w+/ },
  { language: 'Go', pattern: /\bfunc\s+\w+\s*\(|\bpackage\s+main\b/ },
  { language: 'Python', pattern: /\bdef\s+\w+\s*\([^)]*\)\s*:|\bself\.\w+|\belif\b/ },
  { language: 'SQL', pattern: /\bSELECT\b[\s\S]*\bFROM\b/i },
  { language: 'CSS', pattern: /[.#][\w-]+\s*\{[^}]*:[^}]*\}/ },
  { language: 'TypeScript', pattern: /:\s*(string|number|boolean|void|any)\b|\binterface\s+\w+/ },
  { language: 'JavaScript', pattern: /\bconst\s+\w+\s*=|\bfunction\s+\w+\s*\(|=>/ },
];

function detectLanguageHeuristic(content: string): string | null {
  for (const { language, pattern } of LANGUAGE_SIGNATURES) {
    if (pattern.test(content)) return language;
  }
  return null;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'into', 'your', 'have',
  'const', 'function', 'return', 'import', 'export', 'class', 'public',
  'private', 'static', 'interface', 'struct', 'package', 'default',
]);

function extractKeywordTags(content: string): string[] {
  const words = content.toLowerCase().match(/[a-z][a-z0-9_-]{3,}/g) ?? [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const word of words) {
    if (STOPWORDS.has(word) || seen.has(word)) continue;
    seen.add(word);
    tags.push(word);
    if (tags.length >= 4) break;
  }
  return tags;
}

function heuristicAnalyze(title: string, content: string): PostAnalysis {
  const language = detectLanguageHeuristic(content);
  const firstLine = content
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const aiSummary = truncate(firstLine || title, 160);
  // dedupeTags (called by analyzePost) prepends the language tag, so this
  // only needs to contribute the keyword-derived ones.
  return { language, aiSummary, aiTags: extractKeywordTags(content) };
}

function heuristicExplain(title: string, content: string, language: string | null): string {
  const lineCount = content.split('\n').filter((line) => line.trim().length > 0).length;
  const label = language ?? 'code';
  return `This post ("${title}") shares ${lineCount} line${lineCount === 1 ? '' : 's'} of ${label}.`;
}
