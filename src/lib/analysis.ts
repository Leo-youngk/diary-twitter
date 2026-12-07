import { median, myTweets, type MyTweet } from './growth';
import type { XFollowersRow, XMetricRow, XTweetRow } from './schema';
import { addDays, parseDateKey } from './utils';
import { hasMetric, HOUR_MS, STAGES, type Metric, type Stage } from './xMetrics';

/**
 * 分析: the post-level patterns creator tools surface (docs/2026-10-05-creator-data-practices.md),
 * from same-age observations only. Uses single-pass stage indexing and O(log N) binary-search
 * baselines so 100k+ tweets compute in a few milliseconds.
 */

const DAY = 24 * HOUR_MS;
const FEEDBACK: Metric[] = ['likes', 'replies', 'reposts', 'quotes', 'bookmarks'];
export const BASELINE_POSTS = 10;
export const MIN_BASELINE = 5;
export const MIN_GROUP = 3;
export const OUTLIER_RATIO = 2;
const OUTLIER_MIN_VIEWS = 20;
export const WINDOW_DAYS = 30;

type Rows = Record<string, Partial<XTweetRow>>;
type Metrics = Record<string, Partial<XMetricRow>>;
export type Entry = 'original' | 'reply';

export interface Point {
  id: string;
  text: string;
  at: number;
  entry: Entry;
  format: string;
  views: number;
  feedback: number;
  feedbackKnown: boolean;
  parentFollowers: number | null;
  parentAt: number | null;
}

const STAGE_BY_KEY = new Map(STAGES.map((s) => [s.key, s]));

/** Single-pass O(N + M) checkpoint extraction across one or all stages. */
function indexStages(
  rows: Rows,
  metrics: Metrics,
  stages: readonly Stage[],
  now: number,
  precomputedTweets?: MyTweet[],
): Map<Stage, Map<string, Point>> {
  const tweets = precomputedTweets ?? myTweets(rows);
  const posts = new Map<string, MyTweet>();
  for (const t of tweets) {
    const parent = rows[t.id]?.inReplyTo;
    if ((t.original || t.reply) && !(parent && rows[parent])) posts.set(t.id, t);
  }
  const byStage = new Map<Stage, Map<string, Point>>(stages.map((s) => [s, new Map()]));
  const wanted = new Set<string>(stages);

  for (const row of Object.values(metrics)) {
    const stage = row.stage as Stage | undefined;
    if (!stage || !wanted.has(stage)) continue;
    const post = posts.get(row.tweetId ?? '');
    if (!post || !hasMetric(row, 'views') || typeof row.views !== 'number' || !Number.isFinite(row.views) || row.views < 0) continue;
    const checkpoint = STAGE_BY_KEY.get(stage)!;
    const at = row.at ?? 0;
    const age = at - post.at;
    if (at > now || age < checkpoint.age || age > checkpoint.age + checkpoint.grace) continue;
    const map = byStage.get(stage)!;
    if ((map.get(post.id)?.at ?? Infinity) <= at) continue;

    let feedback = 0;
    let allKnown = true;
    const likes = row.likes ?? 0;
    const replies = Math.max(0, (row.replies ?? 0) - (row.ownReplies ?? 0));
    const reposts = row.reposts ?? 0;
    const quotes = row.quotes ?? 0;
    const bookmarks = row.bookmarks ?? 0;
    const counts: Record<string, number> = { likes, replies, reposts, quotes, bookmarks };
    for (const key of FEEDBACK) {
      if (hasMetric(row, key)) feedback += counts[key];
      else allKnown = false;
    }
    const source = rows[post.id] ?? {};
    const parentFollowers = source.parentFollowers;
    const parentAt = Date.parse(source.parentAt ?? '');
    map.set(post.id, {
      id: post.id, text: post.text, at, entry: post.original ? 'original' : 'reply',
      format: post.format || '未识别', views: row.views, feedback,
      feedbackKnown: feedback > 0 || allKnown,
      parentFollowers: typeof parentFollowers === 'number' && parentFollowers >= 0 ? parentFollowers : null,
      parentAt: Number.isFinite(parentAt) ? parentAt : null,
    });
  }
  for (const map of byStage.values()) {
    for (const point of map.values()) point.at = posts.get(point.id)!.at;
  }
  return byStage;
}

/** Each original and external reply, read at one checkpoint: the first observation inside its window. */
export function pointsAt(rows: Rows, metrics: Metrics, stage: Stage, now: number): Map<string, Point> {
  return indexStages(rows, metrics, [stage], now).get(stage)!;
}

/** Pre-sorted originals ascending by `at` for O(log N) baseline lookup. */
function sortedOriginals(points: Map<string, Point>): Point[] {
  const originals: Point[] = [];
  for (const p of points.values()) if (p.entry === 'original') originals.push(p);
  return originals.sort((a, b) => a.at - b.at);
}

/** O(log N) binary-search slice of up to BASELINE_POSTS originals strictly before `at`. */
function baselineBeforeSorted(originals: Point[], at: number): number[] {
  let lo = 0;
  let hi = originals.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (originals[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  const start = Math.max(0, lo - BASELINE_POSTS);
  const out: number[] = [];
  for (let i = start; i < lo; i++) out.push(originals[i].views);
  return out;
}

export interface Live {
  id: string;
  text: string;
  at: number;
  stage: string;
  views: number;
  usual: number | null;
  rank: number | null;
  of: number | null;
}

function liveFromStages(tweets: MyTweet[], byStage: Map<Stage, Map<string, Point>>, now: number): Live[] {
  const originalsByStage = new Map<Stage, Point[]>();
  const recent = tweets.filter((t) => t.original && now - t.at < 2 * DAY && t.at <= now).reverse();
  const out: Live[] = [];
  for (const t of recent) {
    let matched: typeof STAGES[number] | undefined;
    for (let i = STAGES.length - 1; i >= 0; i--) {
      if (byStage.get(STAGES[i].key)!.has(t.id)) { matched = STAGES[i]; break; }
    }
    if (!matched) continue;
    const points = byStage.get(matched.key)!;
    let originals = originalsByStage.get(matched.key);
    if (!originals) {
      originals = sortedOriginals(points);
      originalsByStage.set(matched.key, originals);
    }
    const views = points.get(t.id)!.views;
    const before = baselineBeforeSorted(originals, t.at);
    const enough = before.length >= MIN_BASELINE;
    let higher = 0;
    if (enough) for (const v of before) if (v > views) higher++;
    out.push({
      id: t.id, text: t.text, at: t.at, stage: matched.label, views,
      usual: enough ? median(before) : null,
      rank: enough ? 1 + higher : null,
      of: enough ? before.length + 1 : null,
    });
  }
  return out;
}

/** Originals of the last 48 hours at their latest checkpoint, against the usual at that checkpoint. */
export function livePosts(rows: Rows, metrics: Metrics, now: number): Live[] {
  const tweets = myTweets(rows);
  const byStage = indexStages(rows, metrics, STAGES.map((s) => s.key), now, tweets);
  return liveFromStages(tweets, byStage, now);
}

export interface Outlier { id: string; text: string; views: number; usual: number; ratio: number }

/** Originals whose 24-hour views reached OUTLIER_RATIO times the median of the posts before them. O(N log N). */
export function outliers(points24: Map<string, Point>, from: number): Outlier[] {
  const originals = sortedOriginals(points24);
  const found: Outlier[] = [];
  for (let i = 0; i < originals.length; i++) {
    const p = originals[i];
    if (p.at < from || p.views < OUTLIER_MIN_VIEWS) continue;
    const before = baselineBeforeSorted(originals, p.at);
    if (before.length < MIN_BASELINE) continue;
    const usual = median(before);
    const ratio = p.views / Math.max(1, usual);
    if (ratio >= OUTLIER_RATIO) found.push({ id: p.id, text: p.text, views: p.views, usual, ratio });
  }
  return found.sort((a, b) => b.ratio - a.ratio).slice(0, 3);
}

export interface Group { key: string; posts: number; medianViews: number; responded: number; known: number }

function group(points: Point[], keyOf: (p: Point) => string | null, order: string[]): Group[] {
  const buckets = new Map<string, Point[]>();
  for (const p of points) {
    const k = keyOf(p);
    if (!k) continue;
    let list = buckets.get(k);
    if (!list) { list = []; buckets.set(k, list); }
    list.push(p);
  }
  const groups: Group[] = [];
  for (const key of order) {
    const members = buckets.get(key);
    if (!members || members.length < MIN_GROUP) continue;
    const views: number[] = [];
    let responded = 0;
    let known = 0;
    for (const p of members) {
      views.push(p.views);
      if (p.feedbackKnown) { known++; if (p.feedback > 0) responded++; }
    }
    groups.push({ key, posts: members.length, medianViews: median(views), responded, known });
  }
  return groups.length >= 2 ? groups : [];
}

export const HOUR_GROUPS = Array.from({ length: 6 }, (_, i) => `${i * 4}–${(i + 1) * 4} 点`);
export const TARGET_GROUPS = ['不到 1 千粉', '1 千–1 万粉', '1 万–10 万粉', '10 万粉以上'];
export const DELAY_GROUPS = ['半小时内', '半小时到 2 小时', '2 小时以后'];
const FORMAT_GROUPS = ['文字', '图文', '视频', '引用'];

function targetOf(p: Point): string | null {
  const f = p.parentFollowers;
  if (f === null) return null;
  return TARGET_GROUPS[f < 1_000 ? 0 : f < 10_000 ? 1 : f < 100_000 ? 2 : 3];
}

function delayOf(p: Point): string | null {
  if (p.parentAt === null) return null;
  const delay = p.at - p.parentAt;
  return DELAY_GROUPS[delay < 30 * 60_000 ? 0 : delay < 2 * HOUR_MS ? 1 : 2];
}

export interface Patterns {
  formats: Group[];
  hours: Group[];
  targets: Group[];
  delays: Group[];
}

export function patterns(points24: Map<string, Point>, from: number): Patterns {
  const originals: Point[] = [];
  const replies: Point[] = [];
  for (const p of points24.values()) {
    if (p.at < from) continue;
    if (p.entry === 'original') originals.push(p);
    else replies.push(p);
  }
  return {
    formats: group(originals, (p) => p.format, FORMAT_GROUPS),
    hours: group(originals, (p) => HOUR_GROUPS[Math.floor(new Date(p.at).getHours() / 4)], HOUR_GROUPS),
    targets: group(replies, targetOf, TARGET_GROUPS),
    delays: group(replies, delayOf, DELAY_GROUPS),
  };
}

type FollowerRows = Record<string, Partial<XFollowersRow>>;

function followerPoints(rows: FollowerRows): XFollowersRow[] {
  return Object.values(rows)
    .filter((r): r is XFollowersRow => typeof r.at === 'number' && r.at > 0 && typeof r.followers === 'number' && Number.isFinite(r.followers) && r.followers >= 0)
    .sort((a, b) => a.at - b.at);
}

/** O(log F) binary search for the last follower count at or before `time`. */
function countAt(points: XFollowersRow[], time: number): number | null {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].at <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? points[lo - 1].followers : null;
}

export function followerDays(rows: FollowerRows, today: string, now: number, span = 14): Array<{ key: string; gain: number | null }> {
  const points = followerPoints(rows);
  return Array.from({ length: span }, (_, i) => {
    const key = addDays(today, i - span + 1);
    const start = countAt(points, parseDateKey(key).getTime());
    const end = countAt(points, key === today ? now : parseDateKey(addDays(key, 1)).getTime());
    return { key, gain: start === null || end === null ? null : end - start };
  });
}

export interface Week {
  originals: number;
  replies: number;
  followers: { gain: number; since: number | null } | null;
  medianViews: number | null;
  responded: number;
  known: number;
}

export interface Review {
  thisWeek: Week;
  lastWeek: Week;
  actions: string[];
}

const quoteOf = (text: string) => `「${text.length > 14 ? `${text.slice(0, 14)}…` : text || '（无文字）'}」`;
const times = (ratio: number) => (ratio >= 10 ? String(Math.round(ratio)) : ratio.toFixed(1));

function leader(groups: Group[], by: 'feedback' | 'views'): [Group, Group] | null {
  if (groups.length < 2) return null;
  const score = (g: Group) => (by === 'views' ? g.medianViews : g.known ? g.responded / g.known : -1);
  const sorted = [...groups].sort((a, b) => score(b) - score(a));
  const [best, next] = sorted;
  if (by === 'views' ? best.medianViews < 1.5 * Math.max(1, next.medianViews) : score(best) <= score(next) || best.responded === 0) return null;
  return [best, next];
}

function buildReview(
  tweets: MyTweet[],
  points24: Map<string, Point>,
  followers: XFollowersRow[],
  foundPatterns: Patterns,
  topOutliers: Outlier[],
  now: number,
): Review {
  const week = (from: number, to: number): Week => {
    const read: Point[] = [];
    for (const p of points24.values()) if (p.entry === 'original' && p.at >= from && p.at < to) read.push(p);
    let responded = 0;
    let known = 0;
    for (const p of read) if (p.feedbackKnown) { known++; if (p.feedback > 0) responded++; }
    const limit = Math.min(to, now);
    const first = followers.find((point) => point.at > from && point.at <= limit);
    const beforeStart = countAt(followers, from);
    const start = beforeStart ?? first?.followers ?? null;
    const end = countAt(followers, limit);
    let originals = 0;
    let replies = 0;
    for (const t of tweets) {
      if (t.at >= from && t.at < to) {
        if (t.original) originals++;
        if (t.reply) replies++;
      }
    }
    return {
      originals, replies,
      followers: start === null || end === null ? null : { gain: end - start, since: beforeStart === null ? first!.at : null },
      medianViews: read.length ? median(read.map((p) => p.views)) : null,
      responded, known,
    };
  };

  const actions: string[] = [];
  if (tweets.length > 0 && !tweets.some((t) => t.original && now - t.at < 2 * DAY && t.at <= now)) {
    actions.push('近 48 小时没有原创。可以记录一件最近亲自经历或解决的事，给读者一个新的交流话题。');
  }
  const top = topOutliers[0];
  if (top) actions.push(`${quoteOf(top.text)}24 小时的浏览是之前帖子中位数的 ${times(top.ratio)} 倍：这个题目有人看，接着写一条，或展开成串文。`);
  const format = leader(foundPatterns.formats, 'views');
  if (format) actions.push(`「${format[0].key}」原创 24 小时浏览中位数是「${format[1].key}」的 ${times(format[0].medianViews / Math.max(1, format[1].medianViews))} 倍（各至少 ${MIN_GROUP} 条）：多发几条看是否稳定。`);
  const hour = leader(foundPatterns.hours, 'views');
  if (hour) actions.push(`${hour[0].key}发的原创 24 小时浏览中位数最高（${hour[0].posts} 条）：试着把想让更多人看到的放在这个时段。`);
  const target = leader(foundPatterns.targets, 'feedback');
  if (target) actions.push(`回复「${target[0].key}」账号的帖子，收到互动的比例最高（${target[0].responded}/${target[0].known}）：多参与这类讨论。`);
  const delay = leader(foundPatterns.delays, 'feedback');
  if (delay) actions.push(`对方发帖后「${delay[0].key}」回复的，收到互动的比例最高（${delay[0].responded}/${delay[0].known}）。`);
  return { thisWeek: week(now - 7 * DAY, now + 1), lastWeek: week(now - 14 * DAY, now - 7 * DAY), actions: actions.slice(0, 3) };
}

/** This week against the last (rolling 7 days), and what the last 30 days suggest trying next. */
export function review(rows: Rows, metrics: Metrics, followerRows: FollowerRows, now: number): Review {
  const tweets = myTweets(rows);
  const points24 = indexStages(rows, metrics, ['h24'], now, tweets).get('h24')!;
  const from = now - WINDOW_DAYS * DAY;
  return buildReview(tweets, points24, followerPoints(followerRows), patterns(points24, from), outliers(points24, from), now);
}

/** Single-pass bundle for the UI: shares tweets, stage maps, outliers, patterns, and followers with zero duplicate scans. */
export function computeAnalysis(rows: Rows, metrics: Metrics, followerRows: FollowerRows, today: string, now: number) {
  const tweets = myTweets(rows);
  const byStage = indexStages(rows, metrics, STAGES.map((s) => s.key), now, tweets);
  const points24 = byStage.get('h24')!;
  const from = now - WINDOW_DAYS * DAY;
  const followers = followerPoints(followerRows);
  const foundPatterns = patterns(points24, from);
  const topOutliers = outliers(points24, from);
  const days = Array.from({ length: 14 }, (_, i) => {
    const key = addDays(today, i - 13);
    const start = countAt(followers, parseDateKey(key).getTime());
    const end = countAt(followers, key === today ? now : parseDateKey(addDays(key, 1)).getTime());
    return { key, gain: start === null || end === null ? null : end - start };
  });
  return {
    points24,
    review: buildReview(tweets, points24, followers, foundPatterns, topOutliers, now),
    live: liveFromStages(tweets, byStage, now),
    outliers: topOutliers,
    patterns: foundPatterns,
    followerDays: days,
  };
}
