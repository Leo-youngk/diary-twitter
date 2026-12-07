import type { Channel, Platform } from './schema';

/**
 * Single source of truth for every publishing platform (X, Substack, Threads):
 * its switch, per-post flag, delivery table, and display copy.
 */
export const PLATFORMS = {
  x: {
    name: 'X',
    item: '推文',
    flag: 'xSync',
    setting: 'xSyncEnabled',
    table: 'xposts',
  },
  substack: {
    name: 'Substack',
    item: 'Note',
    flag: 'substackSync',
    setting: 'substackSyncEnabled',
    table: 'substackposts',
    metrics: 'substackmetrics',
  },
  threads: {
    name: 'Threads',
    item: '帖子',
    flag: 'threadsSync',
    setting: 'threadsSyncEnabled',
    table: 'threadsposts',
    metrics: 'threadsmetrics',
  },
} as const;

export const PLATFORM_IDS: readonly Platform[] = ['x', 'substack', 'threads'];

export const CHANNELS = {
  substack: PLATFORMS.substack,
  threads: PLATFORMS.threads,
} as const;

export const CHANNEL_IDS: readonly Channel[] = ['substack', 'threads'];
