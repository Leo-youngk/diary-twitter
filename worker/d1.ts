import { createMergeableStore, type MergeableStore } from 'tinybase';
import { extractKeyRecord, mergeRecord, recordContent, splitContent, type SyncRecord, type SyncResponse } from '../src/lib/sync';

export async function query<T>(db: D1Database, statement: string, ...bindings: unknown[]): Promise<T[]> {
  return (await db.prepare(statement).bind(...bindings).all<T>()).results;
}
export async function execute(db: D1Database, statement: string, ...bindings: unknown[]): Promise<void> {
  await db.prepare(statement).bind(...bindings).run();
}
export async function getMeta(db: D1Database, key: string): Promise<string | null> {
  return await db.prepare('SELECT value FROM diary3_meta WHERE key=?').bind(key).first<string>('value');
}
export async function setMeta(db: D1Database, key: string, value: string): Promise<void> {
  await execute(db, `INSERT INTO diary3_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE diary3_meta.value<>excluded.value`, key, value);
}

export async function getClockRevision(db: D1Database): Promise<number> {
  return Number(await db.prepare('SELECT revision FROM diary3_clock WHERE id=1').first<number>('revision') ?? 0);
}

/** A retired database stays frozen even if an older binding is redeployed. */
export async function databasePaused(db: D1Database): Promise<boolean> {
  return await getMeta(db, 'maintenance') === '1';
}

/** Extract (postId, isThread) from a reply SyncRecord without instantiating a TinyBase store. */
function replyIndexMeta(record: SyncRecord): { replyId: string; postId: string; isThread: number } | null {
  if (!record.key.startsWith('r:replies:')) return null;
  const replyId = record.key.slice('r:replies:'.length);
  try {
    const content = recordContent(record);
    const cells = content[0]?.[0]?.replies?.[0]?.[replyId]?.[0];
    const postId = typeof cells?.postId?.[0] === 'string' ? cells.postId[0] : '';
    const isThread = cells?.thread?.[0] === true ? 1 : 0;
    return { replyId, postId, isThread };
  } catch {
    return null;
  }
}

export async function replyIdsForPosts(db: D1Database, postIds: readonly string[], onlyThread = false): Promise<string[]> {
  const unique = [...new Set(postIds.filter(Boolean))];
  if (unique.length === 0) return [];
  const out: string[] = [];
  const filter = onlyThread ? ' AND is_thread=1' : '';
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const rows = await query<{ reply_id: string }>(
      db,
      `SELECT reply_id FROM diary3_reply_post WHERE post_id IN (${chunk.map(() => '?').join(',')})${filter}`,
      ...chunk,
    );
    for (const r of rows) out.push(r.reply_id);
  }
  return out;
}

/** Optimistic compare-and-swap: simultaneous devices cannot overwrite each other's cells. */
export async function saveRecord(db: D1Database, record: SyncRecord): Promise<boolean> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const current = await db.prepare('SELECT data FROM diary3_records WHERE key=?').bind(record.key).first<string>('data');
    const next = mergeRecord(current, record.data);
    if (next === current) return false;
    const result = await db.prepare(`INSERT INTO diary3_records(key,data,revision) VALUES(?,?,(SELECT revision+1 FROM diary3_clock WHERE id=1))
      ON CONFLICT(key) DO UPDATE SET data=excluded.data,revision=excluded.revision WHERE diary3_records.data=?`).bind(record.key, next, current).run();
    if (result.meta.changes > 0) {
      const meta = replyIndexMeta({ key: record.key, data: next });
      if (meta) {
        if (meta.postId) await execute(db, 'INSERT OR REPLACE INTO diary3_reply_post(reply_id,post_id,is_thread) VALUES(?,?,?)', meta.replyId, meta.postId, meta.isThread);
        else await execute(db, 'DELETE FROM diary3_reply_post WHERE reply_id=?', meta.replyId);
      }
      return true;
    }
  }
  throw new Error('同步繁忙，请稍后再试');
}

/** One read and one transactional batch per page, retaining per-row CAS.
 * Waking delivery jobs in the same transaction closes the crash window between
 * saving a post and enqueueing it. Replaying an acknowledged page writes nothing. */
export async function saveRecords(db: D1Database, records: SyncRecord[], jobs: readonly string[] = []): Promise<Set<string>> {
  const unique = new Map<string, SyncRecord>();
  for (const record of records) {
    const previous = unique.get(record.key);
    unique.set(record.key, previous ? { key: record.key, data: mergeRecord(previous.data, record.data) } : record);
  }
  const changed = new Set<string>();
  const all = [...unique.values()];
  for (let offset = 0; offset < all.length; offset += 50) {
    const pending = new Map(all.slice(offset, offset + 50).map(record => [record.key, record]));
    for (let attempt = 0; pending.size && attempt < 12; attempt++) {
      const keys = [...pending.keys()];
      const rows = await query<SyncRecord>(db, `SELECT key,data FROM diary3_records WHERE key IN (${keys.map(() => '?').join(',')})`, ...keys);
      const current = new Map(rows.map(row => [row.key, row.data]));
      const writes: D1PreparedStatement[] = [];
      const written: Array<{ key: string; next: string }> = [];
      for (const record of pending.values()) {
        const before = current.get(record.key) ?? null;
        const next = mergeRecord(before, record.data);
        if (next === before) { pending.delete(record.key); continue; }
        writes.push(db.prepare(`INSERT INTO diary3_records(key,data,revision) VALUES(?,?,(SELECT revision+1 FROM diary3_clock WHERE id=1))
          ON CONFLICT(key) DO UPDATE SET data=excluded.data,revision=excluded.revision WHERE diary3_records.data=?`).bind(record.key, next, before));
        written.push({ key: record.key, next });
      }
      if (!writes.length) break;
      const replyWrites: D1PreparedStatement[] = [];
      for (const item of written) {
        const meta = replyIndexMeta({ key: item.key, data: item.next });
        if (!meta) continue;
        if (meta.postId) {
          replyWrites.push(db.prepare('INSERT OR REPLACE INTO diary3_reply_post(reply_id,post_id,is_thread) VALUES(?,?,?)').bind(meta.replyId, meta.postId, meta.isThread));
        } else {
          replyWrites.push(db.prepare('DELETE FROM diary3_reply_post WHERE reply_id=?').bind(meta.replyId));
        }
      }
      if (replyWrites.length) writes.push(...replyWrites);
      if (jobs.length) writes.push(db.prepare(`UPDATE diary3_jobs SET next_at=0,generation=generation+1 WHERE name IN (${jobs.map(() => '?').join(',')})`).bind(...jobs));
      const results = await db.batch(writes);
      written.forEach((item, index) => {
        if (results[index].meta.changes > 0) { changed.add(item.key); pending.delete(item.key); }
      });
    }
    if (pending.size) throw new Error('同步繁忙，请稍后再试');
  }
  return changed;
}

export async function pull(db: D1Database, cursor: number): Promise<SyncResponse> {
  const records = await query<Required<SyncRecord>>(db, 'SELECT key,data,revision FROM diary3_records WHERE revision>? ORDER BY revision LIMIT 201', cursor);
  const more = records.length > 200;
  if (more) records.pop();
  return { records, cursor: records.at(-1)?.revision ?? cursor, more };
}

/** Load only the exact keys needed (chunked by 50), avoiding full-database scans. */
export async function loadRecordsByKeys(db: D1Database, keys: readonly string[]): Promise<SyncRecord[]> {
  const unique = [...new Set(keys)];
  const out: SyncRecord[] = [];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const rows = await query<SyncRecord>(db, `SELECT key,data FROM diary3_records WHERE key IN (${chunk.map(() => '?').join(',')})`, ...chunk);
    out.push(...rows);
  }
  return out;
}

/** Load only records whose key starts with one of the given prefixes (e.g. `r:xtweets:`). */
export async function loadRecordsByPrefixes(db: D1Database, prefixes: readonly string[]): Promise<SyncRecord[]> {
  if (prefixes.length === 0) return [];
  const clauses = prefixes.map(() => '(key >= ? AND key < ?)').join(' OR ');
  const bindings: string[] = [];
  for (const prefix of prefixes) {
    const end = prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
    bindings.push(prefix, end);
  }
  return query<SyncRecord>(db, `SELECT key,data FROM diary3_records WHERE ${clauses}`, ...bindings);
}

/** Load only records changed strictly after `sinceRev`, ordered by revision. */
export async function loadRecordsSince(db: D1Database, sinceRev: number, limit = 500): Promise<Array<Required<SyncRecord>>> {
  return query<Required<SyncRecord>>(db, 'SELECT key,data,revision FROM diary3_records WHERE revision>? ORDER BY revision LIMIT ?', sinceRev, limit);
}

/** Hydrate a MergeableStore from a targeted subset of records, returning a baseline map for delta persistence. */
export function hydrateStore(records: readonly SyncRecord[]): { store: MergeableStore; baseline: Map<string, string> } {
  const store = createMergeableStore();
  const baseline = new Map<string, string>();
  store.transaction(() => {
    for (const record of records) {
      store.applyMergeableChanges(recordContent(record));
      baseline.set(record.key, record.data);
    }
  });
  return { store, baseline };
}

/** Persist only the keys touched in `store` since `baseline`, using O(1) key extraction + batched CAS. */
export async function saveStoreKeys(db: D1Database, store: MergeableStore, baseline: Map<string, string>, keys: Iterable<string>): Promise<void> {
  const changed: SyncRecord[] = [];
  for (const key of new Set(keys)) {
    const record = extractKeyRecord(store, key);
    if (record && record.data !== baseline.get(key)) {
      changed.push(record);
    }
  }
  if (changed.length === 0) return;
  await saveRecords(db, changed);
  for (const record of changed) baseline.set(record.key, record.data);
}

export async function loadStore(db: D1Database): Promise<{ store: MergeableStore; baseline: Map<string, string> }> {
  const records = await query<SyncRecord>(db, 'SELECT key,data FROM diary3_records');
  return hydrateStore(records);
}
export async function saveStore(db: D1Database, store: MergeableStore, baseline: Map<string, string>): Promise<void> {
  const changed: SyncRecord[] = [];
  for (const record of splitContent(store.getMergeableContent())) {
    if (record.data !== baseline.get(record.key)) changed.push(record);
  }
  if (changed.length === 0) return;
  await saveRecords(db, changed);
  for (const record of changed) baseline.set(record.key, record.data);
}

/** Run these jobs now: an edit arriving during a run makes the run that follows look again. */
export async function dirtyJobs(db: D1Database, names: readonly string[]): Promise<void> {
  if (names.length === 0) return;
  await execute(db, `UPDATE diary3_jobs SET next_at=0,generation=generation+1 WHERE name IN (${names.map(() => '?').join(',')})`, ...names);
}

/** The ledger of a channel other than X, as in migrations/0001_diary.sql. */
export const ledgerSql = (table: string) => `CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, kind TEXT NOT NULL, parent TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, buffer_id TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0)`;

/** Each such channel's ledger and the D1 job that delivers it. */
export const CHANNEL_LEDGERS = [['diary3_substack', 'substack'], ['diary3_threads', 'threads']] as const;

/**
 * What was added to the schema after the migration: a running database need not
 * have had the schema file applied again. Idempotent; writes nothing once present.
 */
export async function ensureSchema(db: D1Database): Promise<void> {
  for (const [table, job] of CHANNEL_LEDGERS) {
    await execute(db, ledgerSql(table));
    await execute(db, 'INSERT OR IGNORE INTO diary3_jobs(name) VALUES(?)', job);
  }
  await execute(db, 'CREATE TABLE IF NOT EXISTS diary3_reply_post (reply_id TEXT PRIMARY KEY, post_id TEXT NOT NULL, is_thread INTEGER NOT NULL DEFAULT 0)');
  await execute(db, 'CREATE INDEX IF NOT EXISTS diary3_reply_post_idx ON diary3_reply_post(post_id)');
  if (await getMeta(db, 'reply_index_v1') !== '1') {
    const replies = await loadRecordsByPrefixes(db, ['r:replies:']);
    const writes: D1PreparedStatement[] = [];
    for (const record of replies) {
      const meta = replyIndexMeta(record);
      if (meta?.postId) {
        writes.push(db.prepare('INSERT OR REPLACE INTO diary3_reply_post(reply_id,post_id,is_thread) VALUES(?,?,?)').bind(meta.replyId, meta.postId, meta.isThread));
      }
    }
    for (let i = 0; i < writes.length; i += 50) await db.batch(writes.slice(i, i + 50));
    await setMeta(db, 'reply_index_v1', '1');
  }
  if (await getMeta(db, 'channels_rescanned') !== '1') {
    await dirtyJobs(db, CHANNEL_LEDGERS.map(([, job]) => job));
    await setMeta(db, 'channels_rescanned', '1');
  }
  if (await getMeta(db, 'x_provider_recovery') !== '1') {
    await dirtyJobs(db, ['x', 'xstats']);
    await setMeta(db, 'x_provider_recovery', '1');
  }
}
