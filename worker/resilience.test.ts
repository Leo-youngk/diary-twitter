/// <reference types="node" />
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createMergeableStore } from 'tinybase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeJson, extractKeyRecord, splitContent } from '../src/lib/sync';
import { TABLES_SCHEMA, VALUES_SCHEMA } from '../src/lib/schema';
import { execute, getClockRevision, getMeta, pull, query, saveRecord, saveRecords, setMeta } from './d1';
import { dueJobNames, runJob, runJobs } from './jobs';
import {
  ALL_PLATFORMS,
  X_PLATFORM,
  SUBSTACK,
  THREADS,
  insertLedgerRow,
  runPlatformIncremental,
} from './delivery/publish';
import { runObsidianIncremental } from './delivery/obsidian';
import { runBackupIncremental } from './delivery/backup';
import type { Env } from './env';

interface Database {
  prepare(sql: string): { all(...bindings: unknown[]): Record<string, unknown>[]; run(...bindings: unknown[]): { changes: number } };
  exec(sql: string): void;
  close(): void;
}
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => Database };

let sqlite: Database;
let db: D1Database;
let sqlLog: Array<{ sql: string; rowsRead: number }>;

function changes(): number {
  return Number(sqlite.prepare('SELECT total_changes() AS n').all()[0].n);
}

function mockD1(): D1Database {
  return {
    prepare: (sql: string) => {
      let bindings: unknown[] = [];
      const runStmt = () => {
        const before = changes();
        const results = sqlite.prepare(sql).all(...bindings);
        sqlLog.push({ sql, rowsRead: results.length });
        return { results, success: true, meta: { changes: changes() - before } };
      };
      const statement = {
        bind: (...values: unknown[]) => { bindings = values; return statement; },
        all: async () => runStmt(),
        run: async () => runStmt(),
        first: async (column?: string) => {
          const row = runStmt().results[0];
          return column ? row?.[column] ?? null : row ?? null;
        },
      };
      return statement;
    },
    batch: async (statements: D1PreparedStatement[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const s of statements) results.push(await s.all());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

/** Deterministic PRNG (Mulberry32) so property tests are 100% reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newStore(id?: string) {
  return createMergeableStore(id).setSchema(TABLES_SCHEMA, VALUES_SCHEMA);
}

async function uploadStore(store: ReturnType<typeof newStore>) {
  await saveRecords(db, splitContent(store.getMergeableContent()));
}

function baseEnv(extra: Partial<Env> = {}): Env {
  return {
    DB: db,
    BUFFER_API_KEY: 'test-key',
    BUFFER_CHANNEL_ID: 'ch-x',
    SPACE_ID: 'space-test',
    SESSION_SECRET: 'secret',
    ...extra,
  } as Env;
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_diary.sql', import.meta.url), 'utf8'));
  sqlLog = [];
  db = mockD1();
});

afterEach(() => {
  sqlite.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Permanent Immunity: Private-Diary Safety Barrier', () => {
  it('never calls Buffer when a queued/failed post is flipped to private diary before delivery or retry', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const store = newStore('dev');
    const now = Date.now();
    store.setRow('posts', 'priv1', {
      entryType: 'thought',
      content: '原本打算公开',
      createdAt: new Date(now).toISOString(),
      xSync: true,
      substackSync: true,
      threadsSync: true,
    });
    await uploadStore(store);

    for (const p of ALL_PLATFORMS) {
      await insertLedgerRow(db, {
        id: 'priv1',
        kind: 'post',
        state: 'failed',
        attempts: 1,
        next_at: 0,
        error: 'previous failure',
        text: '原本打算公开',
        updated_at: now,
      }, p.ledger);
      store.setCell(p.table, 'priv1', 'command', 'retry');
    }
    store.setCell('posts', 'priv1', 'entryType', 'diary');
    await uploadStore(store);

    for (const p of ALL_PLATFORMS) {
      await runPlatformIncremental(p, db, baseEnv(), now + 1000);
      const ledger = await query<{ state: string }>(db, `SELECT state FROM ${p.ledger} WHERE id='priv1'`);
      expect(ledger[0]?.state).toBe('dismissed');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never calls Buffer when a platform sync flag is turned off before delivery', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const store = newStore('dev');
    const now = Date.now();
    store.setRow('posts', 'flag1', {
      entryType: 'thought',
      content: '取消同步测试',
      createdAt: new Date(now).toISOString(),
      xSync: false,
      substackSync: false,
      threadsSync: false,
    });
    await uploadStore(store);

    for (const p of ALL_PLATFORMS) {
      await insertLedgerRow(db, {
        id: 'flag1',
        kind: 'post',
        state: 'queued',
        attempts: 0,
        next_at: 0,
        text: '取消同步测试',
        updated_at: now,
      }, p.ledger);
      await runPlatformIncremental(p, db, baseEnv(), now + 1000);
      const ledger = await query<{ state: string }>(db, `SELECT state FROM ${p.ledger} WHERE id='flag1'`);
      expect(ledger[0]?.state).toBe('dismissed');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never auto-publishes historical posts imported from a backup', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const now = Date.now();
    const store = newStore('restore');
    store.setRow('posts', 'old-backup', {
      entryType: 'thought',
      content: '十年前的备份日记',
      createdAt: new Date(now - 30 * 86_400_000).toISOString(),
      xSync: true,
      substackSync: true,
      threadsSync: true,
    });
    await uploadStore(store);

    for (const p of ALL_PLATFORMS) {
      await runPlatformIncremental(p, db, baseEnv(), now);
      const rows = await query<{ id: string; state: string }>(db, `SELECT id, state FROM ${p.ledger}`);
      for (const r of rows) expect(['failed', 'skipped', 'dismissed']).toContain(r.state);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Permanent Immunity: Multi-Platform Fault Injection & Isolation', () => {
  it('property test: 30 seeded fault scenarios never auto-resend ambiguous failures and isolate channels', async () => {
    const rand = mulberry32(20261206);
    const faults = ['timeout', 'http502', 'http429', 'rejected', 'ok'] as const;

    for (let trial = 0; trial < 30; trial++) {
      sqlite.close();
      sqlite = new DatabaseSync(':memory:');
      sqlite.exec(readFileSync(new URL('../migrations/0001_diary.sql', import.meta.url), 'utf8'));
      sqlLog = [];
      db = mockD1();

      const now = 1_800_000_000_000 + trial * 100_000;
      const postId = `p${trial}`;
      const store = newStore(`d${trial}`);
      store.setRow('posts', postId, {
        entryType: 'thought',
        content: `Fault trial ${trial}`,
        createdAt: new Date(now).toISOString(),
        xSync: true,
        substackSync: true,
        threadsSync: false,
      });
      await uploadStore(store);

      const xFault = faults[Math.floor(rand() * faults.length)];
      let xCalls = 0;
      let substackCalls = 0;

      await setMeta(db, 'substack_channel', 'ch-sub');

      vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
        const body = String(init?.body ?? '');
        const isSubstack = body.includes('ch-sub');
        if (isSubstack) {
          substackCalls++;
          return new Response(JSON.stringify({
            data: { createPost: { __typename: 'PostActionSuccess', post: { id: `sub-${trial}`, status: 'sent', externalLink: `https://substack.com/note/${trial}` } } },
          }), { status: 200 });
        }

        xCalls++;
        if (xFault === 'timeout') {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          throw err;
        }
        if (xFault === 'http502') {
          return new Response('Bad Gateway', { status: 502 });
        }
        if (xFault === 'http429') {
          return new Response('Rate limited', { status: 429, headers: { 'Retry-After': '120' } });
        }
        if (xFault === 'rejected') {
          return new Response(JSON.stringify({
            data: { createPost: { __typename: 'InvalidInputError', message: 'bad input' } },
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          data: { createPost: { __typename: 'PostActionSuccess', post: { id: `x-${trial}`, status: 'sent', externalLink: `https://x.com/u/status/${trial}` } } },
        }), { status: 200 });
      }));

      await runPlatformIncremental(X_PLATFORM, db, baseEnv(), now);
      await runPlatformIncremental(SUBSTACK, db, baseEnv(), now);

      // Invariant 1: Substack MUST succeed regardless of X fault.
      expect(substackCalls).toBe(1);
      const subRow = await query<{ state: string }>(db, `SELECT state FROM diary3_substack WHERE id=?`, postId);
      expect(subRow[0]?.state).toBe('sent');

      // Run X a SECOND time 3 minutes later without user intervention.
      const callsAfterFirst = xCalls;
      await runPlatformIncremental(X_PLATFORM, db, baseEnv(), now + 180_000);
      const xRow = await query<{ state: string }>(db, `SELECT state FROM diary3_x WHERE id=?`, postId);

      // Invariant 2: Ambiguous faults (timeout, 502) MUST transition to 'unknown' and NEVER auto-resend.
      if (xFault === 'timeout' || xFault === 'http502') {
        expect(xRow[0]?.state).toBe('unknown');
        expect(xCalls).toBe(callsAfterFirst);
      } else if (xFault === 'rejected') {
        expect(xRow[0]?.state).toBe('failed');
        expect(xCalls).toBe(callsAfterFirst);
      } else if (xFault === 'ok') {
        expect(xRow[0]?.state).toBe('sent');
        expect(xCalls).toBe(1);
      } else if (xFault === 'http429') {
        expect(['queued', 'sent', 'failed', 'unknown']).toContain(xRow[0]?.state);
      }
    }
  });

  it('bounds refresh polling so a stuck Buffer post transitions to unknown instead of polling forever', async () => {
    const now = 1_800_000_000_000;
    const store = newStore('dev');
    store.setRow('posts', 'stuck1', {
      entryType: 'thought',
      content: '卡住的发布',
      createdAt: new Date(now).toISOString(),
      xSync: true,
    });
    await uploadStore(store);

    let pollCount = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const body = String(init?.body ?? '');
      if (body.includes('createPost')) {
        return new Response(JSON.stringify({
          data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'buf-stuck', status: 'sending', externalLink: null } } },
        }), { status: 200 });
      }
      pollCount++;
      return new Response(JSON.stringify({
        data: { post: { id: 'buf-stuck', status: 'sending', externalLink: null, error: null } },
      }), { status: 200 });
    }));

    let t = now;
    await runPlatformIncremental(X_PLATFORM, db, baseEnv(), t);
    let state = (await query<{ state: string }>(db, `SELECT state FROM diary3_x WHERE id='stuck1'`))[0]?.state;
    expect(state).toBe('publishing');

    for (let i = 0; i < 30; i++) {
      t += 60 * 60_000;
      await runPlatformIncremental(X_PLATFORM, db, baseEnv(), t);
    }

    state = (await query<{ state: string }>(db, `SELECT state FROM diary3_x WHERE id='stuck1'`))[0]?.state;
    expect(state).toBe('unknown');
    expect(pollCount).toBeLessThanOrEqual(15);
    expect(pollCount).toBeGreaterThan(0);

    const pollsBefore = pollCount;
    await runPlatformIncremental(X_PLATFORM, db, baseEnv(), t + 3600_000);
    expect(pollCount).toBe(pollsBefore);
  });

  it('recovers a mid-send worker crash (stale sending row) into unknown without auto-resending', async () => {
    const now = 1_800_000_000_000;
    const store = newStore('dev');
    store.setRow('posts', 'crash1', {
      entryType: 'thought',
      content: '发送中断',
      createdAt: new Date(now).toISOString(),
      xSync: true,
    });
    await uploadStore(store);

    await insertLedgerRow(db, {
      id: 'crash1',
      kind: 'post',
      state: 'sending',
      attempts: 1,
      next_at: 0,
      text: '发送中断',
      updated_at: now - 120_000,
    }, 'diary3_x');

    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await runPlatformIncremental(X_PLATFORM, db, baseEnv(), now);
    const row = (await query<{ state: string }>(db, `SELECT state FROM diary3_x WHERE id='crash1'`))[0];
    expect(row?.state).toBe('unknown');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Permanent Immunity: CRDT / CAS Convergence Property Tests', () => {
  it('converges across 3 devices under random concurrent edits, duplicates, and out-of-order sync packets', async () => {
    const rand = mulberry32(424242);
    const devices = [newStore('dev-a'), newStore('dev-b'), newStore('dev-c')];
    const cursors = [0, 0, 0];
    const postIds = ['p1', 'p2', 'p3', 'p4', 'p5'];

    for (const id of postIds) {
      devices[0].setRow('posts', id, {
        entryType: 'thought',
        content: `init-${id}`,
        createdAt: '2026-01-01T00:00:00.000Z',
        isLiked: false,
      });
    }
    await uploadStore(devices[0]);
    for (let d = 1; d < devices.length; d++) {
      const pulled = await pull(db, 0);
      for (const rec of pulled.records) devices[d].applyMergeableChanges(decodeJson(rec.data));
      cursors[d] = pulled.cursor;
    }

    const inflight: Array<{ key: string; data: string }> = [];

    for (let step = 0; step < 50; step++) {
      const devIdx = Math.floor(rand() * devices.length);
      const dev = devices[devIdx];
      const postId = postIds[Math.floor(rand() * postIds.length)];
      const op = rand();

      if (op < 0.45) {
        dev.setCell('posts', postId, 'content', `edit-${step}-d${devIdx}`);
      } else if (op < 0.8) {
        dev.setCell('posts', postId, 'isLiked', rand() < 0.5);
      } else {
        dev.setRow('replies', `r-${step}`, {
          postId,
          content: `reply-${step}`,
          createdAt: new Date(1_700_000_000_000 + step * 1000).toISOString(),
        });
      }

      const key = op < 0.8 ? `r:posts:${postId}` : `r:replies:r-${step}`;
      const rec = extractKeyRecord(dev, key);
      if (rec) {
        inflight.push(rec);
        if (rand() < 0.3) inflight.push(rec);
      }

      if (inflight.length >= 4 && rand() < 0.5) {
        for (let i = inflight.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [inflight[i], inflight[j]] = [inflight[j], inflight[i]];
        }
        const batch = inflight.splice(0, Math.min(3, inflight.length));
        await saveRecords(db, batch);
      }

      if (rand() < 0.4) {
        const pullDev = Math.floor(rand() * devices.length);
        const pulled = await pull(db, cursors[pullDev]);
        for (const rec of pulled.records) devices[pullDev].applyMergeableChanges(decodeJson(rec.data));
        cursors[pullDev] = pulled.cursor;
      }
    }

    inflight.reverse();
    for (const rec of inflight) await saveRecord(db, rec);

    // Replay all packets once more and verify 0 D1 writes occur.
    const allCurrent = (await pull(db, 0)).records.map(({ key, data }) => ({ key, data }));
    const changesBefore = changes();
    const replayed = await saveRecords(db, allCurrent);
    expect(replayed.size).toBe(0);
    expect(changes()).toBe(changesBefore);

    // Final pull on all 3 devices: every device MUST converge to identical tables.
    for (let d = 0; d < devices.length; d++) {
      const pulled = await pull(db, cursors[d]);
      for (const rec of pulled.records) devices[d].applyMergeableChanges(decodeJson(rec.data));
      cursors[d] = pulled.cursor;
    }

    const tables0 = devices[0].getTables();
    expect(devices[1].getTables()).toEqual(tables0);
    expect(devices[2].getTables()).toEqual(tables0);
  });
});

describe('Permanent Immunity: Incremental O(Δ) Cost & Zero-Idle Invariants', () => {
  it('never executes a full-table scan during incremental publish, obsidian, or backup on 500 posts', async () => {
    const now = Date.now();
    const store = newStore('bulk');
    for (let i = 0; i < 500; i++) {
      store.setRow('posts', `hist${i}`, {
        entryType: 'thought',
        content: `历史随想 ${i}`,
        createdAt: new Date(now - (10 + i) * 86_400_000).toISOString(),
        xSync: false,
      });
    }
    await uploadStore(store);

    const kvPut = vi.fn(async () => {});
    const kv = { put: kvPut } as unknown as KVNamespace;
    const mockEnv = baseEnv({
      DATA_KV: kv,
      OBSIDIAN_SYNC_URL: 'https://obsidian.example/sync',
      OBSIDIAN_SYNC_SECRET: 'obs-sec',
    });

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ content: { sha: 'abc' } }), { status: 200 })));

    const rev = await getClockRevision(db);
    await setMeta(db, 'publish_x_rev', String(rev));
    await setMeta(db, 'obsidian_rev', String(rev));
    await setMeta(db, 'backup_rev', String(rev));
    await setMeta(db, 'obsidian_hash_v1', 'done');

    store.setRow('posts', 'fresh1', {
      entryType: 'thought',
      content: '新的一条日记',
      createdAt: new Date(now).toISOString(),
      xSync: false,
    });
    const rec = extractKeyRecord(store, 'r:posts:fresh1')!;
    await saveRecords(db, [rec]);

    sqlLog = [];
    await runPlatformIncremental(X_PLATFORM, db, mockEnv, now);
    await runObsidianIncremental(db, mockEnv, 'space-test', now);

    const fullScans = sqlLog.filter((q) =>
      q.sql.includes('FROM diary3_records') && !q.sql.includes('WHERE'),
    );
    const totalRowsRead = sqlLog.reduce((sum, q) => sum + q.rowsRead, 0);
    expect(fullScans).toEqual([]);
    expect(totalRowsRead).toBeLessThan(30);

    // Backup when unchanged MUST skip KV put completely.
    const latestRev = await getClockRevision(db);
    await setMeta(db, 'backup_rev', String(latestRev));
    kvPut.mockClear();
    sqlLog = [];
    await runBackupIncremental(db, kv, 'space-test', now);
    expect(kvPut).not.toHaveBeenCalled();
    expect(sqlLog.reduce((sum, q) => sum + q.rowsRead, 0)).toBeLessThan(5);
  });

  it('executes a single query and zero job work when idle', async () => {
    const NEVER = 8_000_000_000_000_000;
    await execute(db, `INSERT INTO diary3_jobs(name,next_at,lease_until) VALUES('x',?,0),('substack',?,0),('threads',?,0),('obsidian',?,0),('xstats',?,0),('backup',?,0)`, NEVER, NEVER, NEVER, NEVER, NEVER, NEVER);

    sqlLog = [];
    const due = await dueJobNames(db, Date.now());
    expect(due).toEqual([]);
    expect(sqlLog.length).toBe(1);

    sqlLog = [];
    await runJobs(baseEnv(), false);
    expect(sqlLog.length).toBe(1);
    expect(await getMeta(db, 'publish_x_rev')).toBeNull();
  });
});

describe('Permanent Immunity: Thread Reply Index Consistency', () => {
  it('delivers thread parts via diary3_reply_post index without scanning all replies', async () => {
    const now = Date.now();
    const store = newStore('thread');
    for (let i = 0; i < 200; i++) {
      store.setRow('replies', `other-${i}`, {
        postId: `p-other-${i}`,
        content: `unrelated ${i}`,
        createdAt: new Date(now - 10_000_000 + i).toISOString(),
        thread: false,
      });
    }
    await uploadStore(store);
    const revBefore = await getClockRevision(db);
    await setMeta(db, 'publish_threads_rev', String(revBefore));
    await setMeta(db, 'threads_channel', 'ch-th');

    store.setRow('posts', 'tp1', {
      entryType: 'thought',
      content: '第一段',
      createdAt: new Date(now).toISOString(),
      threadsSync: true,
    });
    store.setRow('replies', 'tr1', {
      postId: 'tp1',
      content: '第二段',
      createdAt: new Date(now + 1).toISOString(),
      thread: true,
      threadsSync: true,
    });
    store.setRow('replies', 'tr2', {
      postId: 'tp1',
      content: '第三段',
      createdAt: new Date(now + 2).toISOString(),
      thread: true,
      threadsSync: true,
    });
    await saveRecords(db, [
      extractKeyRecord(store, 'r:posts:tp1')!,
      extractKeyRecord(store, 'r:replies:tr1')!,
      extractKeyRecord(store, 'r:replies:tr2')!,
    ]);

    const payloads: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const body = String(init?.body ?? '');
      payloads.push(body);
      return new Response(JSON.stringify({
        data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'th-1', status: 'sent', externalLink: 'https://threads.net/@u/post/1' } } },
      }), { status: 200 });
    }));

    sqlLog = [];
    await runPlatformIncremental(THREADS, db, baseEnv(), now);

    const createPayload = payloads.find((p) => p.includes('createPost')) ?? '';
    expect(createPayload).toContain('第一段');
    expect(createPayload).toContain('第二段');
    expect(createPayload).toContain('第三段');
    const totalRowsRead = sqlLog.reduce((sum, q) => sum + q.rowsRead, 0);
    expect(totalRowsRead).toBeLessThan(30);
  });

  it('allows runJob to preserve generation edits arriving mid-execution', async () => {
    await execute(db, `INSERT INTO diary3_jobs(name,next_at,lease_until,generation) VALUES('x',0,0,1)`);
    const now = Date.now();
    const store = newStore('gen');
    store.setRow('posts', 'g1', {
      entryType: 'thought',
      content: 'gen test',
      createdAt: new Date(now).toISOString(),
      xSync: true,
    });
    await uploadStore(store);

    vi.stubGlobal('fetch', vi.fn(async () => {
      await execute(db, `UPDATE diary3_jobs SET generation=generation+1, next_at=0 WHERE name='x'`);
      return new Response(JSON.stringify({
        data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'g-buf', status: 'sent', externalLink: 'https://x.com/u/status/9' } } },
      }), { status: 200 });
    }));

    await runJob(baseEnv(), 'x');
    const row = (await query<{ next_at: number; lease_until: number }>(db, `SELECT next_at, lease_until FROM diary3_jobs WHERE name='x'`))[0];
    expect(row?.next_at).toBe(0);
    expect(row?.lease_until).toBe(0);
  });
});
