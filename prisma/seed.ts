import { PrismaClient, Difficulty } from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'devsgram123';

function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}

// Longest run of consecutive integers in a sorted-ascending array, e.g.
// [0,1,2,4,6] -> 3 (the 0,1,2 run), not the total element count.
function longestConsecutiveRun(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < sortedAsc.length; i++) {
    current = sortedAsc[i] === sortedAsc[i - 1] + 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
  }
  return longest;
}

const USERS = [
  {
    email: 'aminoxix@duck.com',
    username: 'aminoxix',
    bio: 'Building devsgram. TypeScript, React Native, occasional Rust.',
  },
  {
    email: 'ada@devsgram.dev',
    username: 'ada_builds',
    bio: 'Compiler nerd. Currently obsessed with borrow checkers.',
  },
  {
    email: 'kernel@devsgram.dev',
    username: 'kernelpanic',
    bio: 'Systems programming, Go, and way too much coffee.',
  },
  {
    email: 'riya@devsgram.dev',
    username: 'rustacean_riya',
    bio: 'Rust evangelist. Will rewrite your project in Rust, unprompted.',
  },
  {
    email: 'py@devsgram.dev',
    username: 'pybytes',
    bio: 'Python + data. I automate things that didn\'t need automating.',
  },
  {
    email: 'css@devsgram.dev',
    username: 'css_wizard',
    bio: 'Making the web less ugly, one flexbox at a time.',
  },
];

const POSTS: Array<{
  author: string;
  title: string;
  content: string;
  language: string;
  tags: string[];
  aiSummary: string;
  aiTags: string[];
  published: boolean;
}> = [
  {
    author: 'ada_builds',
    title: 'Debounced search hook in 12 lines',
    content:
      'function useDebouncedValue<T>(value: T, delay = 300) {\n' +
      '  const [debounced, setDebounced] = useState(value);\n' +
      '  useEffect(() => {\n' +
      '    const id = setTimeout(() => setDebounced(value), delay);\n' +
      '    return () => clearTimeout(id);\n' +
      '  }, [value, delay]);\n' +
      '  return debounced;\n' +
      '}',
    language: 'TypeScript',
    tags: ['react', 'hooks', 'performance'],
    aiSummary:
      'A minimal generic debounce hook that delays updating a value until the input has settled for `delay` ms.',
    aiTags: ['react', 'typescript', 'debounce', 'hooks'],
    published: true,
  },
  {
    author: 'rustacean_riya',
    title: 'Lost an hour to the borrow checker, learned a lifetime',
    content:
      "fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {\n" +
      '    if x.len() > y.len() { x } else { y }\n' +
      '}\n\n' +
      "The compiler was right. It's always right. I just didn't want it to be.",
    language: 'Rust',
    tags: ['rust', 'lifetimes', 'til'],
    aiSummary:
      'Demonstrates an explicit lifetime annotation so the borrow checker can verify both references outlive the returned value.',
    aiTags: ['rust', 'lifetimes', 'ownership'],
    published: true,
  },
  {
    author: 'kernelpanic',
    title: 'Goroutine leak that took down staging',
    content:
      'go func() {\n' +
      '    for {\n' +
      '        msg := <-ch // never closed, never selected with ctx.Done()\n' +
      '        process(msg)\n' +
      '    }\n' +
      '}()\n\n' +
      'Fix: always select on ctx.Done() alongside your channel reads.',
    language: 'Go',
    tags: ['go', 'concurrency', 'debugging'],
    aiSummary:
      'An unbounded goroutine reading from a channel with no cancellation path, causing a leak under load. Fixed by selecting on a context\'s Done channel.',
    aiTags: ['go', 'goroutines', 'memory-leak', 'context'],
    published: true,
  },
  {
    author: 'pybytes',
    title: 'Partial index cut this query from 4s to 80ms',
    content:
      'CREATE INDEX idx_orders_pending\n' +
      'ON orders (created_at)\n' +
      "WHERE status = 'pending';\n\n" +
      'Only indexes the rows you actually query for. Huge win on skewed data.',
    language: 'SQL',
    tags: ['postgres', 'performance', 'indexing'],
    aiSummary:
      'A partial index scoped to `status = pending` rows only, avoiding the cost of indexing the full table and dramatically speeding up the filtered query.',
    aiTags: ['postgres', 'sql', 'indexing', 'performance'],
    published: true,
  },
  {
    author: 'css_wizard',
    title: 'Centering a div (yes, still a post in 2026)',
    content:
      '.center {\n' +
      '  display: grid;\n' +
      '  place-items: center;\n' +
      '  min-height: 100dvh;\n' +
      '}\n\n' +
      'One line, no flexbox gymnastics, works with unknown child height.',
    language: 'CSS',
    tags: ['css', 'layout'],
    aiSummary:
      'Uses CSS Grid\'s `place-items: center` shorthand to center a child both horizontally and vertically without flexbox wrapper hacks.',
    aiTags: ['css', 'grid', 'centering'],
    published: true,
  },
  {
    author: 'aminoxix',
    title: 'structuredClone > JSON.parse(JSON.stringify())',
    content:
      'const copy = structuredClone(original);\n\n' +
      'Handles Dates, Maps, Sets, circular refs. No more silently broken deep clones.',
    language: 'JavaScript',
    tags: ['javascript', 'til'],
    aiSummary:
      'Highlights the native `structuredClone` API as a safer alternative to the JSON round-trip hack for deep cloning, since it preserves complex types.',
    aiTags: ['javascript', 'structuredclone', 'deep-copy'],
    published: true,
  },
  {
    author: 'aminoxix',
    title: 'WIP: draft - devsgram AI summary prompt',
    content:
      'Still tuning the system prompt for post summaries. Draft, not ready to publish yet.',
    language: 'Markdown',
    tags: ['devsgram', 'wip'],
    aiSummary: '',
    aiTags: [],
    published: false,
  },
];

const CHALLENGES: Array<{
  offset: number;
  title: string;
  prompt: string;
  language: string;
  difficulty: Difficulty;
  xpReward: number;
}> = [
  {
    offset: 6,
    title: 'Reverse a linked list',
    prompt: 'Write a function that reverses a singly linked list in place.',
    language: 'Any',
    difficulty: Difficulty.EASY,
    xpReward: 10,
  },
  {
    offset: 5,
    title: 'Two Sum, but one pass',
    prompt:
      'Given an array and a target, return indices of the two numbers that add up to target, using a single pass.',
    language: 'Any',
    difficulty: Difficulty.EASY,
    xpReward: 10,
  },
  {
    offset: 4,
    title: 'Debounce from scratch',
    prompt: 'Implement a debounce(fn, delay) higher-order function with no libraries.',
    language: 'JavaScript',
    difficulty: Difficulty.MEDIUM,
    xpReward: 15,
  },
  {
    offset: 3,
    title: 'Detect a cycle in a graph',
    prompt: 'Given an adjacency list, detect whether the directed graph contains a cycle.',
    language: 'Any',
    difficulty: Difficulty.MEDIUM,
    xpReward: 15,
  },
  {
    offset: 2,
    title: 'LRU cache',
    prompt: 'Implement an LRU cache with O(1) get and put.',
    language: 'Any',
    difficulty: Difficulty.HARD,
    xpReward: 20,
  },
  {
    offset: 1,
    title: 'Longest substring without repeats',
    prompt: 'Find the length of the longest substring without repeating characters.',
    language: 'Any',
    difficulty: Difficulty.MEDIUM,
    xpReward: 15,
  },
  {
    offset: 0,
    title: "Today's challenge: Balanced parentheses",
    prompt: 'Check whether a string of brackets is balanced, supporting (), [] and {}.',
    language: 'Any',
    difficulty: Difficulty.EASY,
    xpReward: 10,
  },
];

async function main() {
  console.log(`Seeding with demo password: ${DEMO_PASSWORD}`);
  const demoHash = await hashPassword(DEMO_PASSWORD);

  const users = await Promise.all(
    USERS.map((u) =>
      prisma.user.upsert({
        where: { email: u.email },
        update: { username: u.username, bio: u.bio },
        create: {
          email: u.email,
          username: u.username,
          bio: u.bio,
          hashPassword: demoHash,
        },
      }),
    ),
  );
  const userByUsername = new Map(users.map((u) => [u.username!, u]));

  const posts = await Promise.all(
    POSTS.map((p) => {
      const author = userByUsername.get(p.author)!;
      return prisma.post.create({
        data: {
          title: p.title,
          content: p.content,
          assets: [],
          tags: p.tags,
          published: p.published,
          language: p.language,
          aiSummary: p.aiSummary,
          aiTags: p.aiTags,
          authorId: author.id,
        },
      });
    }),
  );
  const postIds = posts.map((p) => p.id);

  // Likes + comments so the feed isn't empty of interaction
  const usernames = [...userByUsername.keys()];
  const likeRows = postIds.flatMap((postId) =>
    usernames
      .filter(() => Math.random() > 0.4)
      .map((name) => ({ postId, userId: userByUsername.get(name)!.id })),
  );
  if (likeRows.length > 0) {
    await prisma.like.createMany({ data: likeRows, skipDuplicates: true });
  }
  const [firstPost] = postIds;
  if (firstPost) {
    await prisma.comment.create({
      data: {
        postId: firstPost,
        userId: userByUsername.get('pybytes')!.id,
        content: 'Stealing this, thanks!',
      },
    });
  }

  // Follows: everyone follows aminoxix, aminoxix follows everyone back
  const me = userByUsername.get('aminoxix')!;
  const followRows = usernames
    .filter((name) => name !== 'aminoxix')
    .flatMap((name) => {
      const other = userByUsername.get(name)!;
      return [
        { followerId: other.id, followingId: me.id },
        { followerId: me.id, followingId: other.id },
      ];
    });
  if (followRows.length > 0) {
    await prisma.follow.createMany({ data: followRows, skipDuplicates: true });
  }

  // Daily challenges for the past week through today
  const challenges = await Promise.all(
    CHALLENGES.map((c) =>
      prisma.dailyChallenge.upsert({
        where: { date: daysAgo(c.offset) },
        update: {},
        create: {
          date: daysAgo(c.offset),
          title: c.title,
          prompt: c.prompt,
          language: c.language,
          difficulty: c.difficulty,
          xpReward: c.xpReward,
        },
      }),
    ),
  );
  const challengeByOffset = new Map(
    CHALLENGES.map((c, i) => [c.offset, challenges[i]]),
  );

  // Streaks: ada_builds solves every day (7-day streak), aminoxix solves the
  // last 3 days, kernelpanic solves sporadically (broken streak).
  const streakPlan: Record<string, number[]> = {
    ada_builds: [6, 5, 4, 3, 2, 1, 0],
    aminoxix: [2, 1, 0],
    kernelpanic: [6, 4, 0],
    pybytes: [1, 0],
  };

  await Promise.all(
    Object.entries(streakPlan).map(async ([username, offsets]) => {
      const user = userByUsername.get(username)!;
      const xp = offsets.reduce(
        (sum, offset) => sum + CHALLENGES.find((c) => c.offset === offset)!.xpReward,
        0,
      );
      await prisma.challengeSubmission.createMany({
        data: offsets.map((offset) => ({
          challengeId: challengeByOffset.get(offset)!.id,
          userId: user.id,
          code: '// seeded accepted solution',
          passed: true,
          submittedAt: daysAgo(offset),
        })),
        skipDuplicates: true,
      });

      const sorted = [...offsets].sort((a, b) => a - b);
      let currentStreak = 0;
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i] === i) currentStreak = i + 1;
        else break;
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          xp,
          currentStreak,
          longestStreak: Math.max(currentStreak, longestConsecutiveRun(sorted)),
          lastActiveDate: daysAgo(Math.min(...offsets)),
        },
      });
    }),
  );

  console.log(`Seeded ${userByUsername.size} users, ${postIds.length} posts, ${CHALLENGES.length} daily challenges.`);
  console.log('All seeded users share the password:', DEMO_PASSWORD);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
