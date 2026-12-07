import { createMergeableStore } from 'tinybase';
import { describe, expect, it } from 'vitest';
import { TABLES_SCHEMA, VALUES_SCHEMA, type ChannelMetricsRow, type ChannelPostRow } from '@/lib/schema';
import { extractKeyRecord, splitContent } from '@/lib/sync';
import { channelStats } from '@/lib/channelStats';
import { THREADS_MAX_BYTES, threadsParts } from '@/lib/channelText';
import { parseBackup } from '../backup';
import { canAutoReload, setEditorActive } from '@/app/swUpdate';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

describe('Permanent Immunity: Client & Algorithm Invariants', () => {
  it('property test: O(1) extractKeyRecord matches full splitContent byte-for-byte across 100 random mutations', () => {
    const rand = mulberry32(1337);
    const store = createMergeableStore('client-prop').setSchema(TABLES_SCHEMA, VALUES_SCHEMA);
    const touchedKeys = new Set<string>();

    for (let i = 0; i < 100; i++) {
      const r = rand();
      if (r < 0.45) {
        const id = `p${Math.floor(rand() * 15)}`;
        store.setRow('posts', id, {
          entryType: rand() < 0.8 ? 'thought' : 'diary',
          content: `content-${i}-${'字'.repeat(Math.floor(rand() * 20))}`,
          createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
          isLiked: rand() < 0.5,
          xSync: rand() < 0.5,
        });
        touchedKeys.add(`r:posts:${id}`);
      } else if (r < 0.75) {
        const id = `r${Math.floor(rand() * 15)}`;
        store.setRow('replies', id, {
          postId: `p${Math.floor(rand() * 15)}`,
          content: `reply-${i}`,
          createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
          thread: rand() < 0.5,
        });
        touchedKeys.add(`r:replies:${id}`);
      } else if (r < 0.85) {
        const id = `p${Math.floor(rand() * 15)}`;
        store.delRow('posts', id);
        touchedKeys.add(`r:posts:${id}`);
      } else {
        store.setValue('displayName', `User-${i}`);
        touchedKeys.add('v:displayName');
      }
    }

    const fullMap = new Map(splitContent(store.getMergeableContent()).map((rec) => [rec.key, rec.data]));
    for (const key of touchedKeys) {
      const incremental = extractKeyRecord(store, key);
      const expected = fullMap.get(key);
      if (expected === undefined) {
        expect(incremental).toBeNull();
      } else {
        expect(incremental?.data).toBe(expected);
      }
    }
  });

  it('regression lock: channelStats handles 130,000 metrics without call-stack overflow and counts unknown', () => {
    const now = 1_800_000_000_000;
    const metrics: Record<string, ChannelMetricsRow> = {};
    for (let i = 0; i < 130_000; i++) {
      metrics[`m${i}`] = {
        views: 10,
        impressions: -1,
        reactions: 2,
        comments: 1,
        reposts: 0,
        quotes: 0,
        shares: 0,
        freeSubscriptions: -1,
        paidSubscriptions: -1,
        measuredAt: i === 129_999 ? now - 1000 : now - 100_000,
      };
    }
    const posts: Record<string, ChannelPostRow> = {
      m0: { kind: 'post', state: 'sent', at: now - 5000, link: 'https://threads.net/1', error: '', command: '' },
      b: { kind: 'post', state: 'failed', at: now - 5000, link: '', error: 'bad', command: '' },
      c: { kind: 'post', state: 'unknown', at: now - 5000, link: '', error: 'timeout', command: '' },
      d: { kind: 'post', state: 'queued', at: now - 5000, link: '', error: '', command: '' },
    };
    const stats = channelStats(posts, metrics, 30, now);
    expect(stats.posts).toHaveLength(1);
    expect(stats.failed).toBe(2); // failed + unknown
    expect(stats.pending).toBe(1);
    expect(stats.totals.views).toBe(10);
    expect(stats.measuredAt).toBe(now - 1000);
  });

  it('property test: threadsParts splits random Unicode/CJK/emoji strings within Threads byte limit without dropping text', () => {
    const rand = mulberry32(998877);
    const alphabet = ['a', 'b', ' ', '\n', '中', '文', '日', '记', '。', '！', '🚀', '👨‍👩‍👧‍👦', '✨'];
    for (let trial = 0; trial < 80; trial++) {
      const len = 50 + Math.floor(rand() * 900);
      let s = '';
      for (let i = 0; i < len; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
      const trimmed = s.trim();
      if (!trimmed) continue;
      const parts = threadsParts([trimmed]);
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) {
        expect(utf8Bytes(part)).toBeLessThanOrEqual(THREADS_MAX_BYTES);
        expect(part.length).toBeGreaterThan(0);
      }
      const stripWs = (x: string) => x.replace(/\s+/g, '');
      expect(stripWs(parts.join(''))).toBe(stripWs(trimmed));
    }
  });

  it('sanitizes malformed V2 backup row IDs while keeping valid rows intact', () => {
    const raw = JSON.stringify({
      version: 2,
      exportedAt: '2026-01-01T00:00:00.000Z',
      posts: {
        'valid-id_1': { content: '正常日记', entryType: 'thought', createdAt: '2026-01-01T00:00:00.000Z' },
        '../bad/id': { content: '恶意 ID', entryType: 'thought', createdAt: '2026-01-01T00:00:00.000Z' },
        '': { content: '空 ID', createdAt: '2026-01-01T00:00:00.000Z' },
      },
      replies: {
        'r-ok': { postId: 'valid-id_1', content: '有效追加', createdAt: '2026-01-01T00:01:00.000Z' },
        'bad space id': { postId: 'valid-id_1', content: '无效 ID', createdAt: '2026-01-01T00:01:00.000Z' },
      },
      profile: { displayName: 'Tester', unknownField: 'ignored' },
      images: {},
    });
    const parsed = parseBackup(JSON.parse(raw));
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.posts)).toEqual(['valid-id_1']);
    expect(Object.keys(parsed!.replies)).toEqual(['r-ok']);
    expect(parsed!.profile.displayName).toBe('Tester');
  });

  it('blocks Service Worker auto-reload whenever any editor is active (supports nesting)', () => {
    expect(canAutoReload()).toBe(true);
    setEditorActive(true);
    expect(canAutoReload()).toBe(false);
    setEditorActive(true);
    setEditorActive(false);
    expect(canAutoReload()).toBe(false);
    setEditorActive(false);
    expect(canAutoReload()).toBe(true);
    setEditorActive(false);
    expect(canAutoReload()).toBe(true);
  });
});
