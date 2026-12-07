import type { MergeableStore, Row } from 'tinybase';
import { SUBSTACK_MAX_LENGTH, THREADS_MAX_PARTS, substackNote, threadsParts } from '../../src/lib/channelText';
import { ROW_ID_PATTERN, type XState } from '../../src/lib/schema';
import {
  BufferApiError, bufferConfigured, createBufferPost, createChannelPost, fetchBufferPost,
  fetchChannelMetrics, fetchOrganizationId, findChannel, tweetIdOf,
  type BufferEnv, type ChannelRequest, type Network,
} from '../buffer';
import {
  execute, getClockRevision, getMeta, hydrateStore, loadRecordsByKeys,
  loadRecordsByPrefixes, loadRecordsSince, query, replyIdsForPosts, saveStoreKeys, setMeta,
} from '../d1';

/**
 * Unified multi-platform delivery engine for X, Substack Notes, and Threads.
 *
 * Each platform owns an isolated D1 ledger (`diary3_x`, `diary3_substack`,
 * `diary3_threads`), synced mirror table, cooldown key, and job lease so one
 * platform's outage or rate limit can never block another.
 *
 * Safety contract:
 *  - The D1 ledger is the sole source of truth and is committed BEFORE any
 *    outbound Buffer request (`state = 'sending'`).
 *  - Delivery is at-most-once: only definite, retryable refusals retry
 *    automatically. Ambiguous/interrupted outcomes transition to `'unknown'`
 *    so the user verifies on the platform before explicitly retrying.
 *  - Private-diary barrier: right before calling Buffer (initial send OR retry),
 *    we re-verify `entryType === 'thought'` and the platform sync flag is true.
 *  - Refresh polling is strictly bounded (`MAX_REFRESH_ATTEMPTS`) so stuck
 *    Buffer posts never burn API quota forever.
 */

export interface PlatformSpec {
  network: Network;
  service: 'twitter' | 'substack' | 'threads';
  job: 'x' | 'substack' | 'threads';
  ledger: 'diary3_x' | 'diary3_substack' | 'diary3_threads';
  table: 'xposts' | 'substackposts' | 'threadsposts';
  metricsTable?: 'substackmetrics' | 'threadsmetrics';
  flag: 'xSync' | 'substackSync' | 'threadsSync';
  retryMeta: string;
  /** X gives thread parts their own mirror rows; Substack/Threads bundle them into the root post. */
  separateThreadRows: boolean;
  /** X quote replies require a parent tweet id and guard against plain retweets. */
  requireParentLink: boolean;
  configured(env: BufferEnv): boolean;
  refuse(texts: string[]): string;
  send(env: BufferEnv, channelId: string, args: { text: string; parts: string[]; isReply: boolean; parentLink: string }): Promise<Awaited<ReturnType<typeof createBufferPost>>>;
}

const threadItems = (items: string[], link = '') => items.map((text, index) => ({
  text, assets: [], ...(index === 0 && link ? { metadata: { threads: { linkAttachment: { url: link } } } } : {}),
}));

export const X_PLATFORM: PlatformSpec = {
  network: 'X', service: 'twitter', job: 'x', ledger: 'diary3_x', table: 'xposts',
  flag: 'xSync', retryMeta: 'buffer_retry_at', separateThreadRows: true, requireParentLink: true,
  configured: (env) => bufferConfigured(env),
  refuse: () => '',
  send: (env, _channelId, { text, parts, isReply, parentLink }) =>
    createBufferPost(env, text, isReply ? tweetIdOf(parentLink) : undefined, isReply ? [] : parts),
};

export const SUBSTACK: PlatformSpec = {
  network: 'Substack', service: 'substack', job: 'substack', ledger: 'diary3_substack',
  table: 'substackposts', metricsTable: 'substackmetrics', flag: 'substackSync',
  retryMeta: 'substack_retry_at', separateThreadRows: false, requireParentLink: false,
  configured: (env) => Boolean(env.BUFFER_API_KEY),
  refuse: (texts) => (substackNote(texts).length > SUBSTACK_MAX_LENGTH
    ? '超过 Substack 一条 Note 最多 10,000 字的上限，没有发出；删减后点重试' : ''),
  send: (env, channelId, { text, parts, isReply, parentLink }) => {
    const req: ChannelRequest = isReply
      ? { text, metadata: parentLink ? { substack: { linkAttachment: { url: parentLink } } } : undefined }
      : { text: substackNote([text, ...parts]) };
    return createChannelPost(env, 'Substack', channelId, req);
  },
};

export const THREADS: PlatformSpec = {
  network: 'Threads', service: 'threads', job: 'threads', ledger: 'diary3_threads',
  table: 'threadsposts', metricsTable: 'threadsmetrics', flag: 'threadsSync',
  retryMeta: 'threads_retry_at', separateThreadRows: false, requireParentLink: false,
  configured: (env) => Boolean(env.BUFFER_API_KEY),
  refuse: (texts) => {
    const count = threadsParts(texts).length;
    return count > THREADS_MAX_PARTS ? `拆成 Threads 的串有 ${count} 条，超过一串最多 ${THREADS_MAX_PARTS} 条的上限，没有发出；删减后点重试` : '';
  },
  send: (env, channelId, { text, parts, isReply, parentLink }) => {
    let req: ChannelRequest;
    if (isReply) {
      const items = threadsParts([text]);
      req = items.length > 1
        ? { text: items[0], metadata: { threads: { thread: threadItems(items, parentLink) } } }
        : { text, metadata: parentLink ? { threads: { linkAttachment: { url: parentLink } } } : undefined };
    } else {
      const items = threadsParts([text, ...parts]);
      req = { text: items[0], metadata: items.length > 1 ? { threads: { thread: threadItems(items) } } : undefined };
    }
    return createChannelPost(env, 'Threads', channelId, req);
  },
};

export const CHANNELS: readonly PlatformSpec[] = [SUBSTACK, THREADS];
export const ALL_PLATFORMS: readonly PlatformSpec[] = [X_PLATFORM, SUBSTACK, THREADS];
export type Channel = PlatformSpec;

export interface LedgerRow {
  id: string;
  kind: 'post' | 'reply';
  parent: string;
  state: XState;
  attempts: number;
  next_at: number;
  buffer_id: string;
  link: string;
  error: string;
  text: string;
  updated_at: number;
}

export interface DeliveryCandidate {
  id: string;
  kind: 'post' | 'reply';
  parent: string;
  text: string;
  createdAt: string;
}

const STALE_MS = 72 * 60 * 60 * 1000;
const SENDING_STALE_MS = 60_000;
const REFRESH_MS = 60_000;
const REFRESH_DELAYS_MS = [5000, 15_000, REFRESH_MS, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000];
const MAX_REFRESH_ATTEMPTS = 14; // ~48 hours max polling before resolving to 'unknown'
const PARENT_WAIT_MS = 30_000;
const MAX_SEND_PER_RUN = 1;
const MAX_REFRESH_PER_RUN = 2;
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000, 12 * 3600_000];
const NO_CHANNEL_RECHECK_MS = 3600_000;
const LOOKUP_RETRY_MS = 5 * 60_000;
const LOOKUP_RETRY_MAX_MS = 6 * 3600_000;
const METRICS_EVERY_MS = 6 * 3600_000;
const METRICS_WINDOW_MS = 30 * 24 * 3600_000;

const STALE_MSG = '这条已超过 3 天，为避免误发没有自动发布；确认要发请点重试';
const PLAIN_RETWEET_MSG = 'X 上只发出了纯转推，没有带上文字；请到 X 撤销这条转推，再决定是否重试';
const THREAD_PARENT_MSG = '这条和原帖作为串推一起发布；原帖没有发出，请重试原帖';
const METRIC_CELLS = ['views', 'impressions', 'reactions', 'comments', 'reposts', 'quotes', 'shares', 'freeSubscriptions', 'paidSubscriptions'] as const;

function messages(network: Network) {
  const replyWord = network === 'X' ? '回复' : '追加';
  return {
    notConfigured: `当前环境没有配置 Buffer，不会发到 ${network}`,
    noChannel: `Buffer 里还没有连接可用的 ${network} 频道；连接后点重试`,
    lookup: `暂时无法从 Buffer 读取 ${network} 频道，稍后自动再试`,
    deleted: '已在 App 里删除',
    privateBlocked: '已取消公开同步，不会发布',
    interrupted: `发送过程被中断，可能已经发出；请先到 ${network} 确认，没发出再点重试`,
    refreshTimeout: `长时间未收到 Buffer 最终状态，可能已发出；请先到 ${network} 确认`,
    parentMissing: `原帖没有同步到 ${network}，这条${replyWord}无法发出`,
    parentFailed: `原帖还没有发到 ${network}（见它的失败记录），处理好后再重试这条${replyWord}`,
    noLink: `Buffer 没有返回原帖在 ${network} 上的链接，这条${replyWord}无法发出`,
  };
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');
const inThread = (store: MergeableStore, row: LedgerRow) => row.kind === 'reply' && store.getCell('replies', row.id, 'thread') === true;
const needsFailureDetails = (p: PlatformSpec, row: LedgerRow) =>
  p.job === 'x' && row.state === 'failed' && !!row.buffer_id && row.error.startsWith('Buffer 没有立即发布（');

function postParts(store: MergeableStore, postId: string): { text: string; parts: string[] } {
  const parts = Object.values(store.getTable('replies'))
    .filter((reply) => reply.postId === postId && reply.thread === true && str(reply.content).trim())
    .sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt)))
    .map((reply) => str(reply.content).trim());
  return { text: str(store.getCell('posts', postId, 'content')).trim(), parts };
}

/** Confirmed X duplicate refusal reconciled against a uniquely matching published tweet. */
export function publishedDuplicate(error: string, post: Row, tweets: Record<string, Row>, now: number): string | null {
  if (!/already got this one scheduled|same thing twice/i.test(error)) return null;
  const created = Date.parse(str(post.createdAt));
  if (!Number.isFinite(created) || !str(post.content).trim()) return null;
  const matches = Object.entries(tweets).filter(([id, tweet]) => /^\d+$/.test(id)
    && tweet.gone !== true && Number(tweet.measuredAt) > 0 && now - Number(tweet.measuredAt) < 24 * 3600_000
    && str(tweet.text).trim() === str(post.content).trim()
    && Math.abs(Date.parse(str(tweet.createdAt)) - created) < 24 * 3600_000);
  return matches.length === 1 ? matches[0][0] : null;
}

export function findPlatformCandidates(
  p: PlatformSpec,
  posts: Record<string, Row>,
  replies: Record<string, Row>,
  known: ReadonlySet<string>,
): DeliveryCandidate[] {
  const candidates: DeliveryCandidate[] = [];
  for (const [id, post] of Object.entries(posts)) {
    if (known.has(id) || post[p.flag] !== true || post.entryType !== 'thought') continue;
    if (!ROW_ID_PATTERN.test(id) || !str(post.content).trim()) continue;
    candidates.push({ id, kind: 'post', parent: '', text: str(post.content).trim(), createdAt: str(post.createdAt) });
  }
  for (const [id, reply] of Object.entries(replies)) {
    if (known.has(id) || reply[p.flag] !== true) continue;
    if (!p.separateThreadRows && reply.thread === true) continue;
    const parent = str(reply.postId);
    const parentPost = posts[parent];
    if (!ROW_ID_PATTERN.test(id) || !str(reply.content).trim() || parentPost?.[p.flag] !== true || parentPost?.entryType !== 'thought') continue;
    candidates.push({ id, kind: 'reply', parent, text: str(reply.content).trim(), createdAt: str(reply.createdAt) });
  }
  return candidates.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.kind === 'post' ? -1 : 1));
}

export function findCandidates(posts: Record<string, Row>, replies: Record<string, Row>, known: ReadonlySet<string>) {
  return findPlatformCandidates(X_PLATFORM, posts, replies, known);
}
export function channelCandidates(c: PlatformSpec, posts: Record<string, Row>, replies: Record<string, Row>, known: ReadonlySet<string>) {
  return findPlatformCandidates(c, posts, replies, known);
}

export function initialState(candidate: DeliveryCandidate, now: number, configured: boolean, manual = false, network: Network = 'X'): { state: XState; error: string } {
  if (!configured) return { state: 'failed', error: messages(network).notConfigured };
  const created = Date.parse(candidate.createdAt);
  if (!manual && (!Number.isFinite(created) || now - created > STALE_MS)) return { state: 'failed', error: STALE_MSG };
  return { state: 'queued', error: '' };
}

export async function insertLedgerRow(
  sql: D1Database,
  row: Partial<LedgerRow> & Pick<LedgerRow, 'id' | 'kind' | 'state'>,
  ledgerTable: string = X_PLATFORM.ledger,
): Promise<void> {
  const full: LedgerRow = { parent: '', attempts: 0, next_at: 0, buffer_id: '', link: '', error: '', text: '', updated_at: Date.now(), ...row };
  await execute(sql,
    `INSERT OR IGNORE INTO ${ledgerTable} (id, kind, parent, state, attempts, next_at, buffer_id, link, error, text, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    full.id, full.kind, full.parent, full.state, full.attempts, full.next_at,
    full.buffer_id, full.link, full.error, full.text, full.updated_at,
  );
}

/** In-memory cached ledger view during one job run — eliminates repeated full-table SELECTs. */
class LedgerCache {
  readonly rows = new Map<string, LedgerRow>();
  readonly dirty = new Set<string>();
  constructor(private readonly sql: D1Database, private readonly table: string, initial: LedgerRow[]) {
    for (const row of initial) this.rows.set(row.id, row);
  }
  get(id: string): LedgerRow | undefined { return this.rows.get(id); }
  values(): LedgerRow[] { return [...this.rows.values()]; }
  async insert(row: Pick<LedgerRow, 'id' | 'kind' | 'state'> & Partial<LedgerRow>): Promise<void> {
    if (this.rows.has(row.id)) return;
    const full: LedgerRow = { parent: '', attempts: 0, next_at: 0, buffer_id: '', link: '', error: '', text: '', updated_at: Date.now(), ...row };
    await insertLedgerRow(this.sql, full, this.table);
    this.rows.set(full.id, full);
    this.dirty.add(full.id);
  }
  async update(id: string, fields: Partial<Omit<LedgerRow, 'id'>>): Promise<void> {
    const entries = Object.entries(fields);
    if (entries.length === 0) return;
    await execute(this.sql,
      `UPDATE ${this.table} SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
      ...entries.map(([, value]) => value as SqlStorageValue),
      id,
    );
    const current = this.rows.get(id);
    if (current) this.rows.set(id, { ...current, ...fields });
    this.dirty.add(id);
  }
}

async function organization(sql: D1Database, env: BufferEnv): Promise<string | null> {
  let org = await getMeta(sql, 'buffer_org');
  if (!org) {
    org = await fetchOrganizationId(env);
    if (org) await setMeta(sql, 'buffer_org', org);
  }
  return org;
}

type ChannelLookup = { kind: 'found'; id: string } | { kind: 'none' } | { kind: 'later'; at: number };

async function resolveChannelId(sql: D1Database, p: PlatformSpec, env: BufferEnv, now: number, setCooldown: (at: number) => Promise<void>): Promise<ChannelLookup> {
  if (p.job === 'x') return { kind: 'found', id: env.BUFFER_CHANNEL_ID ?? '' };
  const known = await getMeta(sql, `${p.job}_channel`);
  if (known) return { kind: 'found', id: known };
  const metaNumber = async (key: string) => Number((await getMeta(sql, key)) ?? 0);
  if (now - await metaNumber(`${p.job}_channel_none_at`) < NO_CHANNEL_RECHECK_MS) return { kind: 'none' };
  const retryAt = await metaNumber(`${p.job}_lookup_at`);
  if (now < retryAt) return { kind: 'later', at: retryAt };

  const org = await organization(sql, env);
  const lookup = org ? await findChannel(env, org, p.service) : { kind: 'error' as const, retryAfterMs: undefined };
  if (lookup.kind === 'found') await setMeta(sql, `${p.job}_channel`, lookup.id);
  if (lookup.kind === 'none') await setMeta(sql, `${p.job}_channel_none_at`, String(now));
  if (lookup.kind !== 'error') {
    await setMeta(sql, `${p.job}_lookup_failures`, '0');
    return lookup;
  }
  const failures = await metaNumber(`${p.job}_lookup_failures`) + 1;
  const wait = Math.max(Math.min(LOOKUP_RETRY_MS * 2 ** (failures - 1), LOOKUP_RETRY_MAX_MS), lookup.retryAfterMs ?? 0);
  await setMeta(sql, `${p.job}_lookup_failures`, String(failures));
  await setMeta(sql, `${p.job}_lookup_at`, String(now + wait));
  if (lookup.retryAfterMs) await setCooldown(now + lookup.retryAfterMs);
  return { kind: 'later', at: now + wait };
}

function mirrorRows(store: MergeableStore, p: PlatformSpec, rows: Iterable<LedgerRow>, dirtyKeys?: Set<string>): void {
  store.transaction(() => {
    for (const row of rows) {
      const current = store.getRow(p.table, row.id);
      const next = { state: row.state, kind: row.kind, link: row.link, error: row.error, at: row.updated_at };
      const changed = (Object.keys(next) as Array<keyof typeof next>).some((key) => current[key] !== next[key]);
      if (changed) {
        store.setPartialRow(p.table, row.id, next);
        dirtyKeys?.add(`r:${p.table}:${row.id}`);
      }
    }
  });
}

async function followThreads(p: PlatformSpec, ledger: LedgerCache, store: MergeableStore, now: number): Promise<void> {
  if (!p.separateThreadRows) return;
  for (const row of ledger.values()) {
    if (!['queued', 'failed', 'unknown'].includes(row.state) || !inThread(store, row)) continue;
    const parent = ledger.get(row.parent);
    if (parent?.state === 'sent') {
      await ledger.update(row.id, { state: 'sent', link: parent.link, error: '', updated_at: now });
    } else if (!parent || parent.state === 'failed' || parent.state === 'unknown' || parent.state === 'dismissed') {
      const targetState: XState = parent?.state === 'unknown' ? 'unknown' : 'failed';
      if (row.state !== targetState || row.error !== THREAD_PARENT_MSG) {
        await ledger.update(row.id, { state: targetState, error: THREAD_PARENT_MSG, updated_at: now });
      }
    } else if (row.state === 'failed' || row.state === 'unknown') {
      await ledger.update(row.id, { state: 'queued', error: '', updated_at: now });
    }
  }
}

function sourceAllowsPublish(p: PlatformSpec, store: MergeableStore, row: LedgerRow): { ok: true } | { ok: false; reason: 'deleted' | 'private' } {
  const source = row.kind === 'post' ? store.getRow('posts', row.id) : store.getRow('replies', row.id);
  const text = str(source.content).trim();
  if (!text) return { ok: false, reason: 'deleted' };
  if (row.kind === 'post') {
    if (source.entryType !== 'thought' || source[p.flag] !== true) return { ok: false, reason: 'private' };
    return { ok: true };
  }
  if (source[p.flag] !== true) return { ok: false, reason: 'private' };
  const parentPost = store.getRow('posts', row.parent);
  if (!str(parentPost.createdAt) || parentPost.entryType !== 'thought' || parentPost[p.flag] !== true) {
    return { ok: false, reason: 'private' };
  }
  return { ok: true };
}

/** Core platform execution pass on an already-hydrated store (full or incremental). */
export async function runPlatform(
  p: PlatformSpec,
  sql: D1Database,
  store: MergeableStore,
  env: BufferEnv,
  now: number,
  persist: () => Promise<void>,
  preloadedLedger?: LedgerRow[],
  dirtyKeys?: Set<string>,
): Promise<number> {
  const configured = p.configured(env);
  const msg = messages(p.network);
  const ledgerRows = preloadedLedger ?? await query<LedgerRow>(sql, `SELECT * FROM ${p.ledger} ORDER BY rowid`);
  const ledger = new LedgerCache(sql, p.ledger, ledgerRows);

  let cooldownAt = Number(await getMeta(sql, p.retryMeta) ?? 0);
  const setCooldown = async (at: number) => {
    if (at > cooldownAt) {
      cooldownAt = at;
      await setMeta(sql, p.retryMeta, String(at));
    }
  };

  // 1. Apply user commands (`send`, `retry`, `dismiss`)
  let requeued = false;
  for (const [id, row] of Object.entries(store.getTable(p.table))) {
    const command = str(row.command);
    if (!command) continue;
    const requested = ledger.get(id);
    const entry = p.separateThreadRows && command === 'retry' && requested && inThread(store, requested)
      ? ledger.get(requested.parent) : requested;

    if (command === 'send' && (!entry || (entry.state === 'failed' && entry.attempts === 0 && !entry.buffer_id && entry.error === STALE_MSG))) {
      const candidate = findPlatformCandidates(p, { [id]: store.getRow('posts', id) }, {}, new Set())[0];
      if (candidate) {
        const { state, error } = initialState(candidate, now, configured, true, p.network);
        if (entry) await ledger.update(id, { state, error, text: candidate.text, updated_at: now });
        else await ledger.insert({ id, kind: 'post', state, error, text: candidate.text, updated_at: now });
        requeued ||= state === 'queued';
      }
    } else if (command === 'retry' && entry && (entry.state === 'failed' || entry.state === 'unknown' || entry.state === 'dismissed')) {
      if (!configured) {
        await ledger.update(entry.id, { state: 'failed', error: msg.notConfigured, updated_at: now });
      } else {
        await ledger.update(entry.id, {
          state: 'queued', attempts: 0, next_at: 0, error: '', updated_at: now,
          ...(p.job === 'x' && entry.error === PLAIN_RETWEET_MSG ? { buffer_id: '' } : {}),
        });
        requeued = true;
      }
    } else if (command === 'dismiss' && entry && (entry.state === 'failed' || entry.state === 'unknown' || entry.state === 'queued')) {
      await ledger.update(id, { state: 'dismissed', updated_at: now });
    }
    store.setCell(p.table, id, 'command', '');
    dirtyKeys?.add(`r:${p.table}:${id}`);
  }
  if (requeued && p.job !== 'x') {
    await setMeta(sql, `${p.job}_channel_none_at`, '0');
    await setMeta(sql, `${p.job}_lookup_at`, '0');
  }

  // 2. Discover new candidates (uses live ledger keys including commands just inserted)
  for (const candidate of findPlatformCandidates(p, store.getTable('posts'), store.getTable('replies'), new Set(ledger.rows.keys()))) {
    const { state, error } = initialState(candidate, now, configured, false, p.network);
    await ledger.insert({
      id: candidate.id, kind: candidate.kind, parent: candidate.parent, state, error, text: candidate.text, updated_at: now,
    });
  }

  // 3. Reconcile duplicates (X) and stale 'sending' rows (worker crash -> 'unknown')
  for (const row of ledger.values()) {
    if (p.job === 'x' && row.state === 'failed' && row.kind === 'post') {
      const tweetId = publishedDuplicate(row.error, store.getRow('posts', row.id), store.getTable('xtweets'), now);
      if (tweetId) {
        await ledger.update(row.id, { state: 'sent', link: `https://x.com/i/status/${tweetId}`, error: '', updated_at: now });
        console.info('[x] reconciled published duplicate', { id: row.id, tweetId });
      }
    }
    if (row.state === 'sending' && now - row.updated_at >= SENDING_STALE_MS) {
      await ledger.update(row.id, { state: 'unknown', error: msg.interrupted, updated_at: now });
    }
  }

  await followThreads(p, ledger, store, now);
  mirrorRows(store, p, ledger.values(), dirtyKeys);
  await persist();

  const refreshRow = async (row: LedgerRow, at: number) => {
    const attempts = row.attempts + 1;
    const delay = REFRESH_DELAYS_MS[Math.min(row.attempts, REFRESH_DELAYS_MS.length - 1)];
    await ledger.update(row.id, { attempts, next_at: at + delay });
    let state;
    try {
      state = await fetchBufferPost(env, row.buffer_id, p.network);
    } catch (error) {
      if (!(error instanceof BufferApiError)) throw error;
      if (error.terminal) {
        await ledger.update(row.id, { state: 'failed', error: error.message, updated_at: at });
      } else {
        const next = at + (error.retryAfterMs ?? delay);
        await setCooldown(next);
        await ledger.update(row.id, { state: 'publishing', next_at: next, error: error.message, updated_at: at });
      }
      return;
    }
    if (!state) {
      if (attempts >= MAX_REFRESH_ATTEMPTS) {
        await ledger.update(row.id, { state: 'unknown', error: msg.refreshTimeout, updated_at: at });
      } else {
        await ledger.update(row.id, { state: 'publishing', error: '暂时无法查询 Buffer，稍后继续核对；不会重复发布', updated_at: at });
      }
      return;
    }
    if (state.status === 'sent') {
      const parentTweetId = p.requireParentLink && row.kind === 'reply' ? tweetIdOf(ledger.get(row.parent)?.link) : undefined;
      if (parentTweetId && tweetIdOf(state.link) === parentTweetId) {
        await ledger.update(row.id, { state: 'failed', error: PLAIN_RETWEET_MSG, link: state.link ?? '', updated_at: at });
      } else {
        await ledger.update(row.id, { state: 'sent', link: state.link ?? row.link, error: '', updated_at: at });
      }
    } else if (state.status === 'error' || state.status === 'draft' || state.status === 'needs_approval') {
      await ledger.update(row.id, { state: 'failed', error: `${p.network} 没有发布成功：${state.error ?? state.status}`, updated_at: at });
      console.warn(`[${p.job}] publication rejected`, { id: row.id, bufferId: row.buffer_id, message: state.error ?? state.status });
    } else if (attempts >= MAX_REFRESH_ATTEMPTS) {
      await ledger.update(row.id, { state: 'unknown', error: msg.refreshTimeout, updated_at: at });
    } else if (row.state === 'failed') {
      await ledger.update(row.id, { state: 'publishing', error: '', updated_at: at });
    } else if (row.error) {
      await ledger.update(row.id, { error: '', updated_at: at });
    }
  };

  const deliverRow = async (channelId: string, row: LedgerRow, at: number) => {
    // Private-diary & deletion safety barrier BEFORE any network request
    const allowed = sourceAllowsPublish(p, store, row);
    if (!allowed.ok) {
      await ledger.update(row.id, {
        state: 'dismissed',
        error: allowed.reason === 'deleted' ? msg.deleted : msg.privateBlocked,
        updated_at: at,
      });
      return;
    }

    const post = row.kind === 'post' ? postParts(store, row.id) : null;
    const text = post ? post.text : str(store.getCell('replies', row.id, 'content')).trim();
    const parts = post ? post.parts : [];

    let parentLink = '';
    if (row.kind === 'reply') {
      const parent = ledger.get(row.parent);
      if (!parent) {
        await ledger.update(row.id, { state: 'failed', error: msg.parentMissing, updated_at: at });
        return;
      }
      if (parent.state === 'publishing' && parent.next_at <= at) {
        await refreshRow(parent, at);
      }
      const current = ledger.get(row.parent)!;
      if (current.state === 'queued' || current.state === 'sending' || current.state === 'publishing') {
        await ledger.update(row.id, { next_at: at + PARENT_WAIT_MS });
        return;
      }
      if (current.state !== 'sent') {
        await ledger.update(row.id, { state: 'failed', error: msg.parentFailed, updated_at: at });
        return;
      }
      parentLink = current.link;
      if (p.requireParentLink && !tweetIdOf(parentLink)) {
        await ledger.update(row.id, { state: 'failed', error: msg.noLink, updated_at: at });
        return;
      }
    }

    // Retry of a known Buffer post MUST check its existing outcome first.
    if (row.buffer_id) {
      let existing;
      try {
        existing = await fetchBufferPost(env, row.buffer_id, p.network);
      } catch (error) {
        if (!(error instanceof BufferApiError)) throw error;
        if (error.terminal) {
          await ledger.update(row.id, { state: 'failed', error: error.message, updated_at: at });
        } else {
          const next = at + (error.retryAfterMs ?? REFRESH_MS);
          await setCooldown(next);
          await ledger.update(row.id, { state: 'publishing', next_at: next, error: error.message, updated_at: at });
        }
        return;
      }
      if (!existing || existing.status === 'scheduled' || existing.status === 'sending') {
        await ledger.update(row.id, { state: 'publishing', next_at: at + REFRESH_DELAYS_MS[0], updated_at: at });
        return;
      }
      if (existing.status === 'sent') {
        const quoteId = p.requireParentLink && row.kind === 'reply' ? tweetIdOf(parentLink) : undefined;
        await ledger.update(row.id, {
          state: quoteId && tweetIdOf(existing.link) === quoteId ? 'failed' : 'sent',
          link: existing.link ?? row.link,
          error: quoteId && tweetIdOf(existing.link) === quoteId ? PLAIN_RETWEET_MSG : '',
          updated_at: at,
        });
        return;
      }
    }

    const refusal = p.refuse(post ? [text, ...parts] : [text]);
    if (refusal) {
      await ledger.update(row.id, { state: 'failed', error: refusal, updated_at: at });
      return;
    }

    // Commit 'sending' to D1 + mirror BEFORE calling Buffer (at-most-once guarantee).
    await ledger.update(row.id, { state: 'sending', text: post && !p.separateThreadRows ? [text, ...parts].join('\n\n') : text, updated_at: at });
    mirrorRows(store, p, [ledger.get(row.id)!], dirtyKeys);
    await persist();

    const result = await p.send(env, channelId, { text, parts, isReply: row.kind === 'reply', parentLink });
    const done = Date.now();

    if (result.kind === 'ok') {
      const link = result.link ?? '';
      const quoteId = p.requireParentLink && row.kind === 'reply' ? tweetIdOf(parentLink) : undefined;
      if (result.status === 'sent') {
        if (quoteId && tweetIdOf(link) === quoteId) {
          await ledger.update(row.id, { state: 'failed', error: PLAIN_RETWEET_MSG, buffer_id: result.bufferPostId, link, updated_at: done });
        } else {
          await ledger.update(row.id, { state: 'sent', buffer_id: result.bufferPostId, link, error: '', updated_at: done });
        }
      } else if (result.status === 'sending' || result.status === 'scheduled') {
        await ledger.update(row.id, { state: 'publishing', buffer_id: result.bufferPostId, link, error: '', attempts: 0, next_at: done + REFRESH_DELAYS_MS[0], updated_at: done });
      } else {
        await ledger.update(row.id, {
          state: 'failed', buffer_id: result.bufferPostId,
          error: result.error ? `${p.network} 没有发布成功：${result.error}` : `Buffer 没有立即发布（${result.status}），请到 Buffer 查看`,
          updated_at: done,
        });
        console.warn(`[${p.job}] publication rejected`, { id: row.id, bufferId: result.bufferPostId, message: result.error ?? result.status });
      }
      return;
    }
    if (result.kind === 'rejected' && result.retryable) {
      const attempts = row.attempts + 1;
      const delay = attempts <= RETRY_DELAYS_MS.length ? RETRY_DELAYS_MS[attempts - 1] : null;
      const next = done + Math.max(delay ?? 0, result.retryAfterMs ?? 0);
      if (result.retryAfterMs) await setCooldown(next);
      await ledger.update(row.id, delay === null
        ? { state: 'failed', attempts, error: result.message, updated_at: done }
        : { state: 'queued', attempts, next_at: next, error: result.message, updated_at: done });
      return;
    }
    if (result.kind === 'rejected' && p.job !== 'x') await setMeta(sql, `${p.job}_channel`, '');
    const terminalState: XState = result.kind === 'unknown' ? 'unknown' : 'failed';
    console.warn(`[${p.job}] delivery ${terminalState}`, { id: row.id, kind: result.kind, message: result.message });
    await ledger.update(row.id, { state: terminalState, error: result.message, updated_at: done });
  };

  // 4. Execute outbound operations if configured and not cooling down
  let metricsAt = p.metricsTable ? Number(await getMeta(sql, `${p.job}_metrics_at`) ?? 0) : 0;
  if (configured && cooldownAt <= now) {
    // 4a. Repair legacy generic X failure details without resending
    for (const row of ledger.values().filter((r) => needsFailureDetails(p, r) && r.next_at <= now).slice(0, MAX_REFRESH_PER_RUN)) {
      if (cooldownAt > Date.now()) break;
      await refreshRow(row, Date.now());
    }

    // 4b. Send due queued rows — dismiss private/deleted/disabled rows BEFORE any Buffer API call
    const allDue = ledger.values().filter((r) => r.state === 'queued' && r.next_at <= now && !(p.separateThreadRows && inThread(store, r)));
    const due: LedgerRow[] = [];
    for (const row of allDue) {
      const allowed = sourceAllowsPublish(p, store, row);
      if (!allowed.ok) {
        await ledger.update(row.id, {
          state: 'dismissed',
          error: allowed.reason === 'deleted' ? msg.deleted : msg.privateBlocked,
          updated_at: now,
        });
      } else {
        due.push(row);
      }
    }
    if (due.length > 0) {
      const channel = await resolveChannelId(sql, p, env, now, setCooldown);
      if (channel.kind === 'none') {
        for (const row of due) await ledger.update(row.id, { state: 'failed', error: msg.noChannel, updated_at: now });
      } else if (channel.kind === 'later') {
        for (const row of due) await ledger.update(row.id, { next_at: channel.at, error: msg.lookup, updated_at: now });
      } else {
        for (const row of due.slice(0, MAX_SEND_PER_RUN)) {
          if (cooldownAt > Date.now()) break;
          try {
            await deliverRow(channel.id, row, Date.now());
          } finally {
            mirrorRows(store, p, ledger.values(), dirtyKeys);
            await persist();
          }
        }
      }
    }

    // 4c. Refresh active 'publishing' rows
    const publishing = ledger.values().filter((r) => r.state === 'publishing' && r.next_at <= now).slice(0, MAX_REFRESH_PER_RUN);
    for (const row of publishing) {
      if (cooldownAt > Date.now()) break;
      try {
        await refreshRow(row, Date.now());
      } finally {
        mirrorRows(store, p, ledger.values(), dirtyKeys);
        await persist();
      }
    }

    // 4d. Refresh Buffer channel metrics (Substack / Threads, every 6h for recent 30-day posts)
    if (p.metricsTable && now - metricsAt >= METRICS_EVERY_MS && cooldownAt <= Date.now()) {
      const recent = await query<LedgerRow>(sql,
        `SELECT * FROM ${p.ledger} WHERE state='sent' AND buffer_id<>'' AND updated_at>?`,
        now - METRICS_WINDOW_MS);
      if (recent.length > 0) {
        metricsAt = now;
        await setMeta(sql, `${p.job}_metrics_at`, String(now));
        const channel = await resolveChannelId(sql, p, env, now, setCooldown);
        const org = channel.kind === 'found' ? await organization(sql, env) : null;
        if (channel.kind === 'found' && org) {
          const result = await fetchChannelMetrics(env, org, channel.id);
          if (result.kind === 'error') {
            if (result.retryAfterMs) await setCooldown(now + result.retryAfterMs);
          } else {
            const ours = new Map(recent.map((row) => [row.buffer_id, row.id]));
            store.transaction(() => {
              for (const post of result.posts) {
                const id = ours.get(post.bufferPostId);
                if (!id) continue;
                const next: Record<string, number> = { measuredAt: post.updatedAt };
                for (const cell of METRIC_CELLS) next[cell] = post.metrics[cell] ?? -1;
                const current = store.getRow(p.metricsTable!, id);
                if (Object.entries(next).some(([cell, value]) => current[cell] !== value)) {
                  store.setPartialRow(p.metricsTable!, id, next);
                  dirtyKeys?.add(`r:${p.metricsTable!}:${id}`);
                }
              }
            });
          }
        }
      }
    }
  }

  await followThreads(p, ledger, store, Date.now());
  mirrorRows(store, p, ledger.values(), dirtyKeys);
  await persist();

  if (!configured) return Infinity;
  let next = cooldownAt > now ? cooldownAt : Infinity;
  for (const row of ledger.values()) {
    if (p.separateThreadRows && inThread(store, row)) continue;
    if (row.state === 'queued' || row.state === 'publishing') next = Math.min(next, Math.max(row.next_at, cooldownAt, now + 1000));
    if (row.state === 'sending') next = Math.min(next, Math.max(now + 1000, row.updated_at + SENDING_STALE_MS));
    if (needsFailureDetails(p, row)) next = Math.min(next, Math.max(now + 1000, row.next_at, cooldownAt));
  }
  if (p.metricsTable) {
    const hasRecent = await query<{ n: number }>(sql,
      `SELECT 1 AS n FROM ${p.ledger} WHERE state='sent' AND buffer_id<>'' AND updated_at>? LIMIT 1`,
      now - METRICS_WINDOW_MS);
    if (hasRecent.length > 0) next = Math.min(next, Math.max(metricsAt + METRICS_EVERY_MS, cooldownAt, now + 1000));
  }
  return next;
}

/**
 * O(delta) incremental job runner: reads ONLY records changed since the job's
 * last revision plus active ledger entries, never the full 100k-post database.
 */
export async function runPlatformIncremental(p: PlatformSpec, db: D1Database, env: BufferEnv, now: number): Promise<number> {
  const revKey = `publish_${p.job}_rev`;
  const lastRevStr = await getMeta(db, revKey);
  const clockRev = await getClockRevision(db);

  // First run after upgrade: scan once if no checkpoint exists yet; thereafter strictly incremental.
  const isFirstScan = lastRevStr === null;
  const lastRev = isFirstScan ? 0 : Number(lastRevStr);

  const changed = isFirstScan ? [] : await loadRecordsSince(db, lastRev, 500);
  const reachedRev = isFirstScan ? clockRev : (changed.at(-1)?.revision ?? lastRev);
  const hasMoreChanges = !isFirstScan && changed.length === 500;

  // Load ONLY active ledger rows + rows corresponding to changed posts/replies/commands
  const touchedIds = new Set<string>();
  const changedPostIds = new Set<string>();
  for (const rec of changed) {
    const [, table, id] = rec.key.split(':');
    if (table === 'posts' || table === 'replies' || table === p.table) touchedIds.add(id);
    if (table === 'posts') changedPostIds.add(id);
  }

  let ledgerRows: LedgerRow[];
  if (isFirstScan) {
    ledgerRows = await query<LedgerRow>(db, `SELECT * FROM ${p.ledger} ORDER BY rowid`);
  } else {
    const active = await query<LedgerRow>(db,
      `SELECT * FROM ${p.ledger} WHERE state IN ('queued','sending','publishing') OR (state='failed' AND buffer_id<>'' AND error LIKE 'Buffer 没有立即发布（%') ORDER BY rowid`);
    const activeMap = new Map(active.map((r) => [r.id, r]));
    const extraIds = [...touchedIds].filter((id) => !activeMap.has(id));
    if (extraIds.length > 0) {
      for (let i = 0; i < extraIds.length; i += 50) {
        const chunk = extraIds.slice(i, i + 50);
        const extra = await query<LedgerRow>(db, `SELECT * FROM ${p.ledger} WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
        for (const row of extra) activeMap.set(row.id, row);
      }
    }
    // Also fetch parent ledger rows for active/touched replies so quote/thread checks see parent state
    const missingParents = [...activeMap.values()].map((r) => r.parent).filter((pid) => pid && !activeMap.has(pid));
    if (missingParents.length > 0) {
      const uniqueParents = [...new Set(missingParents)];
      for (let i = 0; i < uniqueParents.length; i += 50) {
        const chunk = uniqueParents.slice(i, i + 50);
        const parents = await query<LedgerRow>(db, `SELECT * FROM ${p.ledger} WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
        for (const row of parents) activeMap.set(row.id, row);
      }
    }
    // Also fetch thread-part ledger rows for active X root posts so followThreads updates them
    if (p.separateThreadRows) {
      const rootIds = [...activeMap.values()].filter((r) => r.kind === 'post').map((r) => r.id);
      if (rootIds.length > 0) {
        for (let i = 0; i < rootIds.length; i += 50) {
          const chunk = rootIds.slice(i, i + 50);
          const children = await query<LedgerRow>(db, `SELECT * FROM ${p.ledger} WHERE parent IN (${chunk.map(() => '?').join(',')})`, ...chunk);
          for (const row of children) activeMap.set(row.id, row);
        }
      }
    }
    ledgerRows = [...activeMap.values()];
  }

  // Hydrate ONLY the records this pass needs
  const recordKeys = new Set<string>();
  const postIdsNeedingThreads = new Set<string>(changedPostIds);
  for (const row of ledgerRows) {
    recordKeys.add(`r:${p.table}:${row.id}`);
    recordKeys.add(row.kind === 'post' ? `r:posts:${row.id}` : `r:replies:${row.id}`);
    if (row.kind === 'post') postIdsNeedingThreads.add(row.id);
    if (row.parent) recordKeys.add(`r:posts:${row.parent}`);
  }
  for (const rec of changed) {
    const [, table, id] = rec.key.split(':');
    if (table === p.table) {
      recordKeys.add(`r:posts:${id}`);
      recordKeys.add(`r:replies:${id}`);
      postIdsNeedingThreads.add(id);
    }
    if (table === 'replies') {
      // Load parent post of any changed reply
      try {
        const c = JSON.parse(rec.data) as [[Record<string, [Record<string, [Record<string, [unknown]>]>]>]];
        const postId = c?.[0]?.[0]?.replies?.[0]?.[id]?.[0]?.postId?.[0];
        if (typeof postId === 'string' && postId) recordKeys.add(`r:posts:${postId}`);
      } catch { /* ignore */ }
    }
  }

  // O(1) indexed lookup for thread parts of any post we might deliver
  if (postIdsNeedingThreads.size > 0) {
    const threadReplyIds = await replyIdsForPosts(db, [...postIdsNeedingThreads], true);
    for (const replyId of threadReplyIds) recordKeys.add(`r:replies:${replyId}`);
  }

  // Load xtweets ONLY if an X row has a duplicate-refusal error to reconcile
  const needTweets = p.job === 'x' && ledgerRows.some((r) => r.state === 'failed' && r.kind === 'post' && /already got this one scheduled|same thing twice/i.test(r.error));

  const records = isFirstScan
    ? await loadRecordsByPrefixes(db, ['r:posts:', 'r:replies:', `r:${p.table}:`, ...(p.metricsTable ? [`r:${p.metricsTable}:`] : []), ...(needTweets ? ['r:xtweets:'] : [])])
    : [
      ...changed.filter((rec) => {
        const [, t] = rec.key.split(':');
        return t === 'posts' || t === 'replies' || t === p.table;
      }),
      ...(await loadRecordsByKeys(db, [...recordKeys].filter((k) => !changed.some((c) => c.key === k)))),
      ...(needTweets ? await loadRecordsByPrefixes(db, ['r:xtweets:']) : []),
    ];

  const { store, baseline } = hydrateStore(records);
  const dirtyKeys = new Set<string>();
  const persist = () => saveStoreKeys(db, store, baseline, dirtyKeys);

  const next = await runPlatform(p, db, store, env, now, persist, ledgerRows, dirtyKeys);
  if (isFirstScan || reachedRev > lastRev) await setMeta(db, revKey, String(reachedRev));
  return hasMoreChanges ? Math.min(next, Date.now() + 250) : next;
}

/** Backwards-compatible adapters for tests calling runX / runChannel directly on an in-memory store. */
export function runX(sql: D1Database, store: MergeableStore, env: BufferEnv, now: number, persist: () => Promise<void>): Promise<number> {
  return runPlatform(X_PLATFORM, sql, store, env, now, persist);
}
export function runChannel(c: PlatformSpec, sql: D1Database, store: MergeableStore, env: BufferEnv, now: number, persist: () => Promise<void>): Promise<number> {
  return runPlatform(c, sql, store, env, now, persist);
}
