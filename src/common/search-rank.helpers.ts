// Instagram-style match ranking, shared by any search that matches a name
// field against a query: an exact match first, then a prefix match, then
// anywhere-in-the-name -- ties broken by shorter value (closer to the
// query length). A plain `contains` filter with no ordering would
// otherwise surface "xyzjsdoe" above "doe" for a query of "doe".
export function matchRank(value: string | null, q: string): number {
  if (!value) return 2;
  const lower = value.toLowerCase();
  if (lower === q) return 0;
  if (lower.startsWith(q)) return 1;
  return 2;
}

export function sortByMatchRank<T>(items: T[], q: string, getValue: (item: T) => string | null): T[] {
  const qLower = q.toLowerCase();
  return items.slice().sort((a, b) => {
    const rankDiff = matchRank(getValue(a), qLower) - matchRank(getValue(b), qLower);
    if (rankDiff !== 0) return rankDiff;
    const aLen = getValue(a)?.length ?? Infinity;
    const bLen = getValue(b)?.length ?? Infinity;
    return aLen - bLen;
  });
}
