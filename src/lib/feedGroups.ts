/**
 * O(log N) day-group counting for a newest-first timeline (`ids`).
 * Because items are sorted descending by timestamp, every day's entries form a
 * contiguous slice — binary search finds the exact group size in ~17 steps even
 * at 100,000 posts without scanning or allocating grouped arrays.
 */

export function countContiguousDay(
  ids: readonly string[],
  startIndex: number,
  getDay: (id: string) => string,
): number {
  const n = ids.length;
  if (startIndex < 0 || startIndex >= n) return 0;
  const target = getDay(ids[startIndex]);
  if (!target) return 0;

  // Binary search right boundary: last index >= startIndex whose day >= target (newest-first descending).
  let lo = startIndex;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (getDay(ids[mid]) >= target) lo = mid;
    else hi = mid - 1;
  }
  const end = lo;

  // Binary search left boundary: first index <= startIndex whose day <= target.
  lo = 0;
  hi = startIndex;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (getDay(ids[mid]) <= target) hi = mid;
    else lo = mid + 1;
  }
  const start = lo;

  return end - start + 1;
}
