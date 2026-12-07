import { useSyncExternalStore } from 'react';
import { createMergeableStore } from 'tinybase';
import { extractKeyRecord, recordContent, splitContent, type SyncRecord, type SyncResponse } from '@/lib/sync';
import { deviceName, getToken, onTokenChange, signOut } from './auth';
import { store } from './store';

export type ConnectionState = 'connecting' | 'online' | 'offline';
interface Status { state: ConnectionState; syncedAt: number | null; error: string }

const BACKOFF_MS = [1000, 2000, 5000, 10_000, 30_000];
const IDLE_POLL_MS = [5000, 5000, 15_000, 30_000, 60_000];
const DELIVERY_POLL_MS = 2000;
const META_KEY = 'diary-sync-meta-v2';

const COMMAND_TABLES = ['xposts', 'substackposts', 'threadsposts'] as const;
const CLIENT_TABLES = ['posts', 'replies', 'goals', 'xlabels', 'xexperiments'] as const;
const COMMAND_TABLE_SET = new Set<string>(COMMAND_TABLES);
const ACTIVE_STATES = new Set(['queued', 'sending', 'publishing']);
const RECENT_WINDOW_MS = 72 * 3600_000;

let status: Status = { state: 'connecting', syncedAt: null, error: '' };
const listeners = new Set<() => void>();
const firstSync: Array<() => void> = [];

/** O(1) dirty-key outbox: tracks only local edits/commands not yet acknowledged by the server. */
const dirtyKeys = new Set<string>();
const keyVersion = new Map<string, number>();
/** O(1) set of active server delivery rows + recently created public posts awaiting a server row. */
const activeDeliveries = new Set<string>();
const awaitingServerRow = new Set<string>();

let cursor = 0;
let syncedOnce = false;
let failures = 0;
let idleStep = 0;
let started = false;
let applying = false;
let inflight = false;
let again = false;
let paused = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
let epoch = 0;

function setStatus(next: Partial<Status>): void {
  status = { ...status, ...next };
  listeners.forEach((listener) => listener());
}

function tokenTag(token: string | null): string {
  return token ? token.slice(0, 22) : '';
}

function loadPersistedMeta(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { tag?: string; cursor?: number; dirty?: string[] };
    if (parsed.tag !== tokenTag(getToken()) || !Number.isSafeInteger(parsed.cursor) || (parsed.cursor ?? 0) <= 0) return false;
    cursor = parsed.cursor!;
    syncedOnce = true;
    dirtyKeys.clear();
    if (Array.isArray(parsed.dirty)) {
      for (const k of parsed.dirty) if (typeof k === 'string') dirtyKeys.add(k);
    }
    return true;
  } catch {
    return false;
  }
}

function persistMeta(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const tag = tokenTag(getToken());
    if (!tag || cursor <= 0) { localStorage.removeItem(META_KEY); return; }
    localStorage.setItem(META_KEY, JSON.stringify({ tag, cursor, dirty: [...dirtyKeys] }));
  } catch { /* quota or SSR/test env */ }
}

function bumpDirty(key: string): void {
  dirtyKeys.add(key);
  keyVersion.set(key, (keyVersion.get(key) ?? 0) + 1);
  idleStep = 0;
  persistMeta();
}

function trackDeliveryRow(table: string, id: string): void {
  const key = `${table}:${id}`;
  const state = String(store.getCell(table as 'xposts', id, 'state') ?? '');
  if (ACTIVE_STATES.has(state)) activeDeliveries.add(key);
  else activeDeliveries.delete(key);
  if (state) awaitingServerRow.delete(key);
}

function trackPublicSource(table: 'posts' | 'replies', id: string): void {
  const row = store.getRow(table, id) as Record<string, unknown>;
  const createdAt = typeof row.createdAt === 'string' ? Date.parse(row.createdAt) : NaN;
  const isRecent = Number.isFinite(createdAt) && Date.now() - createdAt < RECENT_WINDOW_MS;
  const pairs: Array<['xSync' | 'substackSync' | 'threadsSync', 'xposts' | 'substackposts' | 'threadsposts']> = [
    ['xSync', 'xposts'], ['substackSync', 'substackposts'], ['threadsSync', 'threadsposts'],
  ];
  for (const [flag, deliveryTable] of pairs) {
    const key = `${deliveryTable}:${id}`;
    const eligible = isRecent && row[flag] === true
      && (table === 'posts' ? row.entryType === 'thought' : !(deliveryTable !== 'xposts' && row.thread === true))
      && !store.hasRow(deliveryTable, id);
    if (eligible) awaitingServerRow.add(key);
    else awaitingServerRow.delete(key);
  }
}

/** Seed dirtyKeys once when starting from cursor 0 (fresh device or post-restore). */
function seedAllLocalDirty(): void {
  for (const table of CLIENT_TABLES) {
    for (const id of store.getRowIds(table)) {
      dirtyKeys.add(`r:${table}:${id}`);
      if (table === 'posts' || table === 'replies') trackPublicSource(table, id);
    }
  }
  for (const table of COMMAND_TABLES) {
    for (const id of store.getRowIds(table)) {
      if (store.getCell(table, id, 'command')) dirtyKeys.add(`r:${table}:${id}`);
      trackDeliveryRow(table, id);
    }
  }
  for (const id of store.getValueIds()) dirtyKeys.add(`v:${id}`);
}

/** Build a command-only SyncRecord for delivery tables so devices never overwrite server state. */
function buildOutgoingRecord(key: string): SyncRecord | null {
  const record = extractKeyRecord(store, key);
  if (!record) return null;
  if (key.startsWith('v:')) return record;
  const [, table, id] = key.split(':');
  if (!COMMAND_TABLE_SET.has(table)) return record;
  const content = recordContent(record);
  const cells = content[0]?.[0]?.[table]?.[0]?.[id]?.[0];
  if (!cells?.command) return null;
  for (const cell of Object.keys(cells)) if (cell !== 'command') delete cells[cell];
  const onlyCommand = createMergeableStore().applyMergeableChanges(content);
  return splitContent(onlyCommand.getMergeableContent())[0] ?? null;
}

/** O(dirty) outgoing records: only serializes dirty keys, never scans all 100k rows. */
export function outgoingRecords(): SyncRecord[] {
  const out: SyncRecord[] = [];
  for (const key of dirtyKeys) {
    const record = buildOutgoingRecord(key);
    if (record) out.push(record);
    else dirtyKeys.delete(key);
  }
  if (out.length <= 1) return out;
  // The server may publish as soon as it sees a root. Send its thread parts
  // first, including when the durable outbox needs several HTTP batches.
  const priority = (record: SyncRecord) => {
    const [, table, id] = record.key.split(':');
    return table === 'replies' && store.getCell('replies', id, 'thread') === true ? 0
      : COMMAND_TABLE_SET.has(table) ? 2 : 1;
  };
  return out.sort((a, b) => priority(a) - priority(b));
}

function hasPendingDelivery(): boolean {
  if (activeDeliveries.size > 0) return true;
  if (awaitingServerRow.size === 0) return false;
  // Lazily prune expired/resolved entries without scanning the store.
  for (const key of awaitingServerRow) {
    const [table, id] = key.split(':');
    if (store.hasRow(table as 'xposts', id)) { awaitingServerRow.delete(key); continue; }
    const created = String(store.getCell('posts', id, 'createdAt') || store.getCell('replies', id, 'createdAt') || '');
    if (!created || Date.now() - Date.parse(created) >= RECENT_WINDOW_MS) { awaitingServerRow.delete(key); continue; }
    return true;
  }
  return false;
}

function schedule(delay: number): void {
  clearTimeout(timer);
  if (paused > 0 || !getToken() || !navigator.onLine || document.visibilityState === 'hidden') return;
  timer = setTimeout(() => { void sync(); }, delay);
}

async function sync(): Promise<void> {
  if (paused > 0) return;
  if (inflight) { again = true; return; }
  const token = getToken();
  if (!token) return;
  if (!navigator.onLine) { setStatus({ state: 'offline' }); return; }
  inflight = true;
  again = false;
  const ownEpoch = epoch;
  clearTimeout(timer);
  let sawActivity = false;
  try {
    let more = true;
    while (more && ownEpoch === epoch && paused === 0) {
      const pending = outgoingRecords();
      const records: SyncRecord[] = [];
      const sentSeq = new Map<string, number>();
      let size = 0;
      for (const record of pending) {
        if (records.length && (size + record.data.length > 500_000 || records.length >= 50)) break;
        records.push(record);
        sentSeq.set(record.key, keyVersion.get(record.key) ?? 0);
        size += record.data.length;
      }
      if (records.length > 0) sawActivity = true;

      const requestController = new AbortController();
      controller = requestController;
      const timeout = setTimeout(() => requestController.abort(), 20_000);
      let body: SyncResponse;
      try {
        const payload = JSON.stringify({ records, cursor, name: deviceName(), build: __BUILD_ID__ });
        const response = await fetch('/api/sync', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: payload,
          signal: requestController.signal,
          // Small edits can finish uploading when iOS backgrounds the page.
          keepalive: new TextEncoder().encode(payload).byteLength <= 60_000,
          cache: 'no-store',
        });
        if (ownEpoch !== epoch) return;
        if (response.status === 401) { signOut(); setStatus({ state: 'offline' }); return; }
        if (!response.ok) {
          const detail = await response.json().catch(() => null) as { error?: string } | null;
          throw new Error(detail?.error || `同步请求失败 (${response.status})`);
        }
        body = await response.json() as SyncResponse;
      } finally { clearTimeout(timeout); }
      if (ownEpoch !== epoch) return;
      if (!Array.isArray(body.records) || !Number.isSafeInteger(body.cursor) || body.cursor < cursor) throw new Error('无效同步响应');

      // Acknowledge ONLY records whose local version did not change while in flight.
      for (const record of records) {
        if ((keyVersion.get(record.key) ?? 0) === sentSeq.get(record.key)) {
          dirtyKeys.delete(record.key);
        }
      }

      if (body.records.length > 0) {
        sawActivity = true;
        applying = true;
        try {
          store.transaction(() => {
            for (const record of body.records) store.applyMergeableChanges(recordContent(record));
          });
        } finally { applying = false; }
        for (const record of body.records) {
          const [, table, id] = record.key.split(':');
          if (table && id && COMMAND_TABLE_SET.has(table)) trackDeliveryRow(table, id);
          if (table === 'posts' || table === 'replies') trackPublicSource(table, id);
        }
      }

      cursor = body.cursor;
      syncedOnce = true;
      persistMeta();
      setStatus({ state: 'online', error: '' });
      more = body.more || dirtyKeys.size > 0;
    }
    if (ownEpoch !== epoch) return;
    failures = 0;
    idleStep = sawActivity ? 0 : Math.min(idleStep + 1, IDLE_POLL_MS.length - 1);
    setStatus({ state: 'online', syncedAt: Date.now(), error: '' });
    firstSync.splice(0).forEach((resolve) => resolve());
  } catch (error) {
    if (ownEpoch !== epoch || paused > 0) return;
    console.warn('[sync] HTTP sync failed', error instanceof Error ? error.message : '连接异常');
    setStatus({ state: 'offline', error: error instanceof Error ? error.message : '连接异常' });
    schedule(BACKOFF_MS[Math.min(failures++, BACKOFF_MS.length - 1)]);
    return;
  } finally {
    inflight = false;
    controller = undefined;
    if (ownEpoch !== epoch && getToken() && paused === 0) schedule(0);
  }
  const delay = again ? 0 : hasPendingDelivery() ? DELIVERY_POLL_MS : IDLE_POLL_MS[idleStep];
  schedule(delay);
}

const X_CHECK_EVERY_MS = 30_000;
let xCheckedAt = 0;

/** Ask the server to look at X now, then bring back what it found. */
export function checkX(): void {
  const token = getToken();
  if (!token || !navigator.onLine || Date.now() - xCheckedAt < X_CHECK_EVERY_MS) return;
  xCheckedAt = Date.now();
  void fetch('/api/x/check', { method: 'POST', headers: { authorization: `Bearer ${token}` }, cache: 'no-store' })
    .then((response) => { if (response.ok) reconnect(); })
    .catch(() => undefined);
}

function reconnect(): void {
  failures = 0;
  idleStep = 0;
  if (paused > 0) return;
  if (inflight) { again = true; return; }
  schedule(0);
}

/** Pause live sync atomically during backup restore so sync never races with restore. */
export async function withSyncPaused<T>(fn: () => Promise<T>, markDirtyAfter = false): Promise<T> {
  paused++;
  epoch++;
  controller?.abort();
  clearTimeout(timer);
  try {
    return await fn();
  } finally {
    if (markDirtyAfter) {
      seedAllLocalDirty();
      persistMeta();
    }
    paused--;
    if (paused === 0 && getToken()) reconnect();
  }
}

export function startConnection(): void {
  if (started) return;
  started = true;

  const restored = loadPersistedMeta();
  if (!restored) {
    seedAllLocalDirty();
  } else {
    // Track any active deliveries already in the local store.
    for (const table of COMMAND_TABLES) {
      for (const id of store.getRowIds(table)) trackDeliveryRow(table, id);
    }
  }

  for (const table of CLIENT_TABLES) {
    store.addRowListener(table, null, (_store, _t, rowId) => {
      if (applying) return;
      bumpDirty(`r:${table}:${rowId}`);
      if (table === 'posts' || table === 'replies') trackPublicSource(table, rowId);
      listeners.forEach((fn) => fn());
      schedule(150);
    });
  }
  for (const table of COMMAND_TABLES) {
    store.addRowListener(table, null, (_store, _t, rowId) => {
      trackDeliveryRow(table, rowId);
      if (applying) return;
      if (store.getCell(table, rowId, 'command')) {
        bumpDirty(`r:${table}:${rowId}`);
        schedule(150);
      }
    });
  }
  store.addValueListener(null, (_store, valueId) => {
    if (applying) return;
    bumpDirty(`v:${valueId}`);
    schedule(150);
  });

  onTokenChange(() => {
    epoch++;
    controller?.abort();
    clearTimeout(timer);
    cursor = 0;
    syncedOnce = false;
    idleStep = 0;
    dirtyKeys.clear();
    keyVersion.clear();
    seedAllLocalDirty();
    persistMeta();
    setStatus({ state: getToken() ? 'connecting' : 'offline', syncedAt: null, error: '' });
    if (getToken()) reconnect();
  });

  window.addEventListener('online', reconnect);
  window.addEventListener('offline', () => { controller?.abort(); clearTimeout(timer); setStatus({ state: 'offline' }); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      clearTimeout(timer);
      // Do not discard the 150ms upload when the user sends then switches apps.
      if (getToken() && dirtyKeys.size > 0) void sync();
    } else {
      reconnect();
      checkX();
    }
  });
  window.addEventListener('focus', reconnect);
  void sync();
  checkX();
}

export function whenSynced(): Promise<void> {
  return status.syncedAt !== null ? Promise.resolve() : new Promise((resolve) => firstSync.push(resolve));
}
function subscribe(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function useConnection(): Status { return useSyncExternalStore(subscribe, () => status); }
export function useConnectionState(): ConnectionState { return useSyncExternalStore(subscribe, () => status.state); }
export function getConnectionState(): ConnectionState { return status.state; }
export function hasPendingSync(): boolean { return dirtyKeys.size > 0; }

/** O(1) per-row sync check: zero store cloning, safe at 100k+ posts. */
export function rowIsSynced(table: 'posts' | 'replies', id: string): boolean {
  if (!syncedOnce || !store.hasRow(table, id)) return false;
  return !dirtyKeys.has(`r:${table}:${id}`);
}
export function useRowIsSynced(table: 'posts' | 'replies', id: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const stop = subscribe(listener);
      const rowListener = store.addRowListener(table, id, listener);
      return () => { stop(); store.delListener(rowListener); };
    },
    () => rowIsSynced(table, id),
  );
}
export function retrySync(): void { reconnect(); }
export function useAwaitingFirstSync(): boolean { return useSyncExternalStore(subscribe, () => status.syncedAt === null && status.state !== 'offline'); }
