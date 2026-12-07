import type { MergeableStore } from 'tinybase';
import { getClockRevision, getMeta, loadStore, setMeta } from '../d1';

const RETENTION_SECONDS = 35 * 24 * 60 * 60;

function utcDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Once a day, copy the whole store to KV (kept 35 days), outside D1, so a bad
 * write or lost state never takes every copy with it. Skips both D1 load and KV
 * write when today is already backed up OR nothing changed since the last backup.
 */
export async function runBackup(
  sql: D1Database,
  store: MergeableStore,
  kv: KVNamespace,
  code: string,
  now: number,
): Promise<number> {
  const today = utcDay(now);
  const tomorrow = Date.parse(`${today}T00:00:00Z`) + 24 * 3600_000 + 5 * 60_000;
  if (await getMeta(sql, 'backup_day') === today) return tomorrow;
  if (Object.keys(store.getTable('posts')).length === 0) return tomorrow;

  await kv.put(
    `diary-backup:${code}:${today}`,
    JSON.stringify({ exportedAt: new Date(now).toISOString(), tables: store.getTables(), values: store.getValues() }),
    { expirationTtl: RETENTION_SECONDS },
  );
  await setMeta(sql, 'backup_day', today);
  return tomorrow;
}

export async function runBackupIncremental(
  db: D1Database,
  kv: KVNamespace,
  code: string,
  now: number,
): Promise<number> {
  const today = utcDay(now);
  const tomorrow = Date.parse(`${today}T00:00:00Z`) + 24 * 3600_000 + 5 * 60_000;
  if (await getMeta(db, 'backup_day') === today) return tomorrow;
  const rev = await getClockRevision(db);
  if (rev === 0 || await getMeta(db, 'backup_rev') === String(rev)) {
    await setMeta(db, 'backup_day', today);
    return tomorrow;
  }
  const { store } = await loadStore(db);
  const next = await runBackup(db, store, kv, code, now);
  await setMeta(db, 'backup_rev', String(rev));
  return next;
}
