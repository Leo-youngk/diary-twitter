import { recordContent, type SyncRecord } from '../src/lib/sync';
import type { Env } from './env';
import { execute, query } from './d1';
import { ALL_PLATFORMS, CHANNELS, runPlatformIncremental } from './delivery/publish';
import { runObsidianIncremental } from './delivery/obsidian';
import { runXStatsIncremental } from './delivery/xstats';
import { runBackupIncremental } from './delivery/backup';

const NEVER = 8_000_000_000_000_000;
interface Job { name: string; generation: number }
const DELIVERY_JOBS: string[] = [...ALL_PLATFORMS.map((p) => p.job), 'obsidian'];
const ALL_JOBS = [...DELIVERY_JOBS, 'xstats', 'backup'];

/** A leased task is retried after its owner expires, never in a busy loop. */
export async function nextDeliveryAt(db: D1Database): Promise<number | null> {
  const rows = await query<{ at: number | null }>(db,
    `SELECT MIN(MAX(next_at,lease_until)) AS at FROM diary3_jobs WHERE name IN (${DELIVERY_JOBS.map(() => '?').join(',')}) AND next_at<?`,
    ...DELIVERY_JOBS, NEVER);
  return rows[0]?.at ?? null;
}

/** Single indexed D1 query returning only jobs that are currently due and unleased. */
export async function dueJobNames(db: D1Database, now = Date.now(), immediate = false): Promise<string[]> {
  const pool = immediate ? DELIVERY_JOBS : ALL_JOBS;
  const rows = await query<{ name: string }>(
    db,
    `SELECT name FROM diary3_jobs WHERE name IN (${pool.map(() => '?').join(',')}) AND next_at<=? AND lease_until<=?`,
    ...pool, now, now,
  );
  return rows.map((r) => r.name);
}

/**
 * The jobs a device's changed row concerns. X and Obsidian look at every post;
 * a channel's job wakes on posts/replies touching it (including turning off a
 * flag so queued deliveries can be dismissed) and on its commands.
 */
export function concernedJobs(record: SyncRecord, table: string, id: string): string[] {
  const jobs = ['posts', 'replies', 'xposts'].includes(table) ? ['x', 'obsidian'] : [];
  const cells = table === 'posts' || table === 'replies' ? recordContent(record)[0][0][table]?.[0][id]?.[0] : undefined;
  for (const c of CHANNELS) {
    if (table === c.table || cells?.[c.flag]?.[0] === true) jobs.push(c.job);
  }
  return jobs;
}

export async function runJob(env: Env, name: string): Promise<void> {
  const now = Date.now();
  const lease = now + 5 * 60_000;
  // One owner per task, across Cron, devices and Worker instances. Lease expiry
  // recovers an interrupted invocation; the publishing ledger prevents resend.
  const claimed = await query<Job>(env.DB, `UPDATE diary3_jobs SET lease_until=? WHERE name=? AND next_at<=? AND lease_until<=? RETURNING name,generation`, lease, name, now, now);
  if (!claimed.length) return;
  let next = now + 60_000;
  const platform = ALL_PLATFORMS.find((p) => p.job === name);
  try {
    if (platform) next = await runPlatformIncremental(platform, env.DB, env, now);
    else if (name === 'obsidian') next = await runObsidianIncremental(env.DB, env, env.SPACE_ID!, now);
    else if (name === 'xstats') next = await runXStatsIncremental(env.DB, env, now);
    else next = await runBackupIncremental(env.DB, env.DATA_KV, env.SPACE_ID!, now);
    console.info('[d1] task complete', { name, nextAt: Number.isFinite(next) ? next : null });
  } catch (error) {
    console.error('[d1] task failed', { name, error: String(error) });
  } finally {
    // An edit arriving during execution must survive the old job's completion.
    await execute(env.DB, 'UPDATE diary3_jobs SET next_at=CASE WHEN generation=? THEN ? ELSE 0 END,lease_until=0 WHERE name=? AND lease_until=?', claimed[0].generation, Number.isFinite(next) ? next : NEVER, name, lease);
  }
}

export async function runJobs(env: Env, immediate = false): Promise<void> {
  // Single indexed query first: 1 read when idle instead of 6 blind UPDATEs.
  const due = await dueJobNames(env.DB, Date.now(), immediate);
  if (due.length === 0) return;
  await Promise.allSettled(due.map((name) => runJob(env, name)));
}
