import { addDays, parseDateKey, toLocalDateKey } from './utils';

export interface DiaryPostSample {
  id: string;
  content: string;
  title?: string;
  createdAt: string;
  images?: readonly string[];
  isLiked?: boolean;
  xSync?: boolean;
  substackSync?: boolean;
  threadsSync?: boolean;
}

export interface HeatmapCell {
  day: string;
  count: number;
  chars: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface TimeBucket {
  key: 'dawn' | 'morning' | 'afternoon' | 'evening';
  label: string;
  range: string;
  count: number;
}

export interface PersonalDiaryStats {
  totalPosts: number;
  periodPosts: number;
  prevPeriodPosts: number;
  periodChars: number;
  prevPeriodChars: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  avgCharsPerPost: number;
  prevAvgCharsPerPost: number;
  privateCount: number;
  publicCount: number;
  heatmap: HeatmapCell[];
  dailySeries: Array<{ key: string; label: string; count: number; chars: number }>;
  timeBuckets: TimeBucket[];
}

function charCount(post: DiaryPostSample): number {
  const title = post.title?.trim() ?? '';
  const body = post.content.trim();
  return (title ? title.length : 0) + body.length;
}

function isPublic(post: DiaryPostSample): boolean {
  return Boolean(post.xSync || post.substackSync || post.threadsSync);
}

function bucketForHour(hour: number): TimeBucket['key'] {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 23) return 'evening';
  return 'dawn';
}

function intensityLevel(count: number, maxCount: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (maxCount <= 1) return 2;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

/**
 * Pure personal writing statistics separated from external social analytics.
 * Computes streaks, 12-week heatmap, writing rhythm by time-of-day, and
 * period-over-period comparisons using real diary records only.
 */
export function computePersonalDiaryStats(
  posts: readonly DiaryPostSample[],
  today: string,
  days: number,
): PersonalDiaryStats {
  const byDay = new Map<string, { count: number; chars: number }>();
  const timeCounts: Record<TimeBucket['key'], number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    dawn: 0,
  };

  const periodStart = addDays(today, -(days - 1));
  const prevStart = addDays(periodStart, -days);
  const prevEnd = addDays(periodStart, -1);

  let periodPosts = 0;
  let prevPeriodPosts = 0;
  let periodChars = 0;
  let prevPeriodChars = 0;
  let privateCount = 0;
  let publicCount = 0;

  for (const post of posts) {
    const date = new Date(post.createdAt);
    if (Number.isNaN(date.getTime())) continue;
    const key = toLocalDateKey(date);
    const chars = charCount(post);
    const existing = byDay.get(key) ?? { count: 0, chars: 0 };
    existing.count += 1;
    existing.chars += chars;
    byDay.set(key, existing);

    if (isPublic(post)) publicCount += 1;
    else privateCount += 1;

    if (key >= periodStart && key <= today) {
      periodPosts += 1;
      periodChars += chars;
      timeCounts[bucketForHour(date.getHours())] += 1;
    } else if (key >= prevStart && key <= prevEnd) {
      prevPeriodPosts += 1;
      prevPeriodChars += chars;
    }
  }

  // Current streak: consecutive days with >=1 post ending today (or yesterday if today hasn't started yet).
  let currentStreak = 0;
  let cursor = byDay.has(today) ? today : addDays(today, -1);
  while (byDay.has(cursor)) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  // Longest streak across all history.
  const allDays = [...byDay.keys()].sort();
  let longestStreak = 0;
  let run = 0;
  let prevDay = '';
  for (const day of allDays) {
    if (prevDay && addDays(prevDay, 1) === day) run += 1;
    else run = 1;
    if (run > longestStreak) longestStreak = run;
    prevDay = day;
  }

  // 12 weeks (84 days) aligned so the last cell is today.
  const heatmapDays = 84;
  const heatmapStart = addDays(today, -(heatmapDays - 1));
  let maxHeat = 0;
  const rawHeat: Array<{ day: string; count: number; chars: number }> = [];
  for (let i = 0; i < heatmapDays; i += 1) {
    const day = addDays(heatmapStart, i);
    const entry = byDay.get(day) ?? { count: 0, chars: 0 };
    if (entry.count > maxHeat) maxHeat = entry.count;
    rawHeat.push({ day, count: entry.count, chars: entry.chars });
  }
  const heatmap: HeatmapCell[] = rawHeat.map((cell) => ({
    ...cell,
    level: intensityLevel(cell.count, maxHeat),
  }));

  // Daily series for the selected window (7 / 30 / 90 / 365 days).
  const dailySeries: Array<{ key: string; label: string; count: number; chars: number }> = [];
  let activeDays = 0;
  for (let i = 0; i < days; i += 1) {
    const key = addDays(periodStart, i);
    const d = parseDateKey(key);
    const entry = byDay.get(key) ?? { count: 0, chars: 0 };
    if (entry.count > 0) activeDays += 1;
    dailySeries.push({
      key,
      label: `${d.getMonth() + 1}月${d.getDate()}日`,
      count: entry.count,
      chars: entry.chars,
    });
  }

  const timeBuckets: TimeBucket[] = [
    { key: 'morning', label: '上午', range: '05–11', count: timeCounts.morning },
    { key: 'afternoon', label: '下午', range: '11–17', count: timeCounts.afternoon },
    { key: 'evening', label: '夜晚', range: '17–23', count: timeCounts.evening },
    { key: 'dawn', label: '深夜', range: '23–05', count: timeCounts.dawn },
  ];

  return {
    totalPosts: posts.length,
    periodPosts,
    prevPeriodPosts,
    periodChars,
    prevPeriodChars,
    activeDays,
    currentStreak,
    longestStreak,
    avgCharsPerPost: periodPosts > 0 ? Math.round(periodChars / periodPosts) : 0,
    prevAvgCharsPerPost: prevPeriodPosts > 0 ? Math.round(prevPeriodChars / prevPeriodPosts) : 0,
    privateCount,
    publicCount,
    heatmap,
    dailySeries,
    timeBuckets,
  };
}
