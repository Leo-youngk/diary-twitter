import { useMemo, useSyncExternalStore } from 'react';
import type { DayProgress } from '@/lib/goals';
import { CHANNELS, PLATFORMS } from '@/lib/channels';
import {
  parseImages, tweetIdOfLink, type Channel, type ChannelMetricsRow, type ChannelPostRow, type Platform,
  type PostRow, type ProfileValues, type XAccountRow, type XFollowersRow, type XMetricRow, type XPostRow, type XTweetRow,
} from '@/lib/schema';
import { toLocalDateKey } from '@/lib/utils';
import { indexes, store, ui } from './store';

export interface Post extends Omit<PostRow, 'images'> {
  id: string;
  images: string[];
}

export interface Reply {
  id: string;
  postId: string;
  content: string;
  createdAt: string;
  xSync: boolean;
  thread: boolean;
}

export interface Goal {
  id: string;
  day: string;
  text: string;
  done: boolean;
  createdAt: string;
}

type LoosePostRow = { [K in keyof PostRow]?: K extends 'entryType' ? string : PostRow[K] };
const ENTRY_TYPES = new Set(['thought', 'diary', 'article']);

export function toPost(id: string, row: LoosePostRow): Post | null {
  if (!row.createdAt) return null;
  return {
    id,
    entryType: (ENTRY_TYPES.has(row.entryType ?? '') ? row.entryType : 'thought') as PostRow['entryType'],
    category: row.category ?? '',
    title: row.title ?? '',
    content: row.content ?? '',
    images: parseImages(row.images ?? '[]'),
    createdAt: row.createdAt,
    isLiked: row.isLiked ?? false,
    xSync: row.xSync ?? false,
    substackSync: row.substackSync ?? false,
    threadsSync: row.threadsSync ?? false,
  };
}

/** One post, re-rendering only when that post changes. */
export function usePost(id: string): Post | null {
  const row = ui.useRow('posts', id, store);
  return useMemo(() => toPost(id, row), [id, row]);
}

/** Post ids, newest first. */
export function usePostIds(): string[] {
  return ui.useSortedRowIds('posts', 'createdAt', true, 0, undefined, store);
}

/** Bookmarked post ids, newest first. */
export function useLikedPostIds(): string[] {
  return ui.useSliceRowIds('likedPosts', 'liked', indexes);
}

/** All posts, newest first, for screens that aggregate (calendar, stats). */
export function usePosts(): Post[] {
  const table = ui.useTable('posts', store);
  return useMemo(() => {
    const out: Post[] = [];
    for (const [id, row] of Object.entries(table)) {
      const post = toPost(id, row);
      if (post) out.push(post);
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }, [table]);
}

/**
 * O(N) linear merge of two already-sorted newest-first slices (`postIds` + `quoteReplies`),
 * avoiding O(N log N) `localeCompare` sorting and temporary object allocation.
 */
export function useFeedIds(): string[] {
  const postIds = usePostIds();
  const replyIds = ui.useSliceRowIds('quoteReplies', 'quote', indexes);
  return useMemo(() => {
    const out: string[] = [];
    let i = 0;
    let j = 0;
    const pLen = postIds.length;
    const rLen = replyIds.length;
    let pAt = i < pLen ? String(store.getCell('posts', postIds[i], 'createdAt') ?? '') : '';
    let rAt = j < rLen ? String(store.getCell('replies', replyIds[j], 'createdAt') ?? '') : '';
    while (i < pLen && j < rLen) {
      if (!pAt) { i++; pAt = i < pLen ? String(store.getCell('posts', postIds[i], 'createdAt') ?? '') : ''; continue; }
      if (!rAt) { j++; rAt = j < rLen ? String(store.getCell('replies', replyIds[j], 'createdAt') ?? '') : ''; continue; }
      if (pAt >= rAt) {
        out.push(`p:${postIds[i++]}`);
        pAt = i < pLen ? String(store.getCell('posts', postIds[i], 'createdAt') ?? '') : '';
      } else {
        out.push(`r:${replyIds[j++]}`);
        rAt = j < rLen ? String(store.getCell('replies', replyIds[j], 'createdAt') ?? '') : '';
      }
    }
    while (i < pLen) {
      if (pAt) out.push(`p:${postIds[i]}`);
      i++;
      pAt = i < pLen ? String(store.getCell('posts', postIds[i], 'createdAt') ?? '') : '';
    }
    while (j < rLen) {
      if (rAt) out.push(`r:${replyIds[j]}`);
      j++;
      rAt = j < rLen ? String(store.getCell('replies', replyIds[j], 'createdAt') ?? '') : '';
    }
    return out;
  }, [postIds, replyIds]);
}

export function useReplyIds(postId: string): string[] {
  return ui.useSliceRowIds('repliesByPost', postId, indexes);
}

/** The parts written with a post (its +), oldest first. */
export function useThreadIds(postId: string): string[] {
  const ids = useReplyIds(postId);
  return useMemo(() => ids.filter((id) => store.getCell('replies', id, 'thread') === true), [ids]);
}

/** Every reply, newest first. */
export function useAllReplyIds(): string[] {
  return ui.useSortedRowIds('replies', 'createdAt', true, 0, undefined, store);
}

export function useReply(id: string): Reply | null {
  const row = ui.useRow('replies', id, store);
  return useMemo(() => (row.createdAt
    ? { id, postId: row.postId ?? '', content: row.content ?? '', createdAt: row.createdAt, xSync: row.xSync ?? false, thread: row.thread ?? false }
    : null), [id, row]);
}

/** Narrow identity hook for feed cards so toggling sync preferences never re-renders the timeline. */
export function useProfileIdentity(): { displayName: string; username: string; avatar: string } {
  const displayName = ui.useValue('displayName', store) ?? '我的日记本';
  const username = ui.useValue('username', store) ?? 'myjournal';
  const avatar = ui.useValue('avatar', store) ?? '';
  return useMemo(() => ({ displayName, username, avatar }), [displayName, username, avatar]);
}

export function useProfile(): ProfileValues {
  const values = ui.useValues(store);
  return useMemo(() => ({
    displayName: values.displayName ?? '我的日记本',
    username: values.username ?? 'myjournal',
    bio: values.bio ?? '',
    avatar: values.avatar ?? '',
    banner: values.banner ?? '',
    joinedDate: values.joinedDate ?? '',
    birthDate: values.birthDate ?? '',
    xSyncEnabled: values.xSyncEnabled ?? true,
    substackSyncEnabled: values.substackSyncEnabled ?? false,
    threadsSyncEnabled: values.threadsSyncEnabled ?? false,
  }), [values]);
}

export function usePlatformEnabled(platform: Platform): boolean {
  const value = ui.useValue(PLATFORMS[platform].setting, store);
  return value ?? (platform === 'x');
}
export function useXSyncEnabled(): boolean { return usePlatformEnabled('x'); }
export function useChannelEnabled(channel: Channel): boolean { return usePlatformEnabled(channel); }

export function usePlatformPost(platform: Platform, id: string): XPostRow | null {
  const row = ui.useRow(PLATFORMS[platform].table, id, store);
  return row.state ? (row as XPostRow) : null;
}
export function useXPost(id: string): XPostRow | null { return usePlatformPost('x', id); }
export function useXPosts(): Record<string, XPostRow> { return ui.useTable('xposts', store) as Record<string, XPostRow>; }
export function useChannelPost(channel: Channel, id: string): ChannelPostRow | null { return usePlatformPost(channel, id); }
export function useChannelPosts(channel: Channel): Record<string, ChannelPostRow> { return ui.useTable(CHANNELS[channel].table, store) as Record<string, ChannelPostRow>; }
export function useChannelMetrics(channel: Channel): Record<string, ChannelMetricsRow> { return ui.useTable(CHANNELS[channel].metrics, store) as Record<string, ChannelMetricsRow>; }

/** X's numbers for a sent post or reply (from its link), once they have been read. */
export function useTweetStats(link: string | undefined): XTweetRow | null {
  const row = ui.useRow('xtweets', tweetIdOfLink(link) ?? '', store);
  return row.measuredAt ? (row as XTweetRow) : null;
}

export function useXTweets(): Record<string, XTweetRow> { return ui.useTable('xtweets', store) as Record<string, XTweetRow>; }
export function useXAccount(): XAccountRow | null {
  const row = ui.useRow('xaccount', 'me', store);
  return row.handle || row.error ? (row as XAccountRow) : null;
}
export function useXFollowers(): Record<string, XFollowersRow> { return ui.useTable('xfollowers', store) as Record<string, XFollowersRow>; }
export function useXMetrics(): Record<string, XMetricRow> { return ui.useTable('xmetrics', store) as Record<string, XMetricRow>; }

export interface Device {
  id: string;
  name: string;
  build: string;
  seenAt: number;
}

export function useDevices(): Device[] {
  const table = ui.useTable('devices', store);
  return useMemo(() => Object.entries(table)
    .map(([id, row]) => ({ id, name: row.name ?? '', build: row.build ?? '', seenAt: row.seenAt ?? 0 }))
    .sort((a, b) => b.seenAt - a.seenAt), [table]);
}

// ── 每日目标 ────────────────────────────────────────────────────────────────

export function useGoalIds(day: string): string[] {
  return ui.useSliceRowIds('goalsByDay', day, indexes);
}

export function useGoal(id: string): Goal | null {
  const row = ui.useRow('goals', id, store);
  return useMemo(() => (row.createdAt && row.day
    ? { id, day: row.day, text: row.text ?? '', done: row.done ?? false, createdAt: row.createdAt }
    : null), [id, row]);
}

export function useGoalProgress(): Map<string, DayProgress> {
  const table = ui.useTable('goals', store);
  return useMemo(() => {
    const map = new Map<string, DayProgress>();
    for (const row of Object.values(table)) {
      if (!row.day || !row.createdAt) continue;
      const entry = map.get(row.day) ?? { total: 0, done: 0 };
      entry.total += 1;
      if (row.done) entry.done += 1;
      map.set(row.day, entry);
    }
    return map;
  }, [table]);
}

// A shared minute tick, so relative times ("3分钟前") stay current without
// every card running its own timer.
let minute = Math.floor(Date.now() / 60_000);
const minuteListeners = new Set<() => void>();
function tick(): void {
  const next = Math.floor(Date.now() / 60_000);
  if (next !== minute) { minute = next; minuteListeners.forEach((listener) => listener()); }
}
if (typeof window !== 'undefined') {
  setInterval(tick, 10_000);
  document.addEventListener('visibilitychange', tick);
}
function subscribeMinute(listener: () => void): () => void {
  minuteListeners.add(listener);
  return () => minuteListeners.delete(listener);
}
const noopSubscribe = () => () => {};

const DAY_MS = 24 * 3600_000;

/** Subscribe to minute ticks only when `active` is true (older posts skip ticking completely). */
export function useMinute(active = true): number {
  return useSyncExternalStore(active ? subscribeMinute : noopSubscribe, () => minute);
}

/** Pure React 19 hook: ticks every minute only while `date` is under 24h old. */
export function useRecentMinute(date: string): number {
  const ts = Date.parse(date);
  const needsTick = Number.isFinite(ts) && minute * 60_000 - ts < DAY_MS;
  return useSyncExternalStore(needsTick ? subscribeMinute : noopSubscribe, () => minute);
}

/** Today's local date key; re-renders only when the day changes. */
export function useToday(): string {
  return useSyncExternalStore(subscribeMinute, () => toLocalDateKey(new Date(minute * 60_000)));
}
