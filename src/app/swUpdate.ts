import { Workbox } from 'workbox-window';
import { hasPendingSync } from '@/data/connection';
import { createStore } from './storeFactory';

/**
 * Service worker registration and safe updates.
 *
 * Never reloads while the user is composing/editing or has unuploaded edits;
 * tracks both pointer and keyboard interaction during the launch window.
 */

const MIN_AWAY_MS = 60_000;
const LAUNCH_WINDOW_MS = 5_000;
const CHECK_EVERY_MS = 15 * 60_000;

let wb: Workbox | null = null;
const readyStore = createStore(false);
let activeEditors = 0;

/** Mark an active editor (composer, post edit, reply box) so SW updates never reload mid-edit. */
export function setEditorActive(active: boolean): void {
  activeEditors = Math.max(0, activeEditors + (active ? 1 : -1));
}

export function canAutoReload(): boolean {
  return activeEditors === 0 && !hasPendingSync();
}

export const useUpdateReady = readyStore.useValue;

/** Switch to the waiting version; the page reloads when it takes over. */
export function applyUpdate(): void {
  wb?.messageSkipWaiting();
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const workbox = new Workbox('/sw.js');
  wb = workbox;
  let hiddenAt: number | null = null;
  const bootAt = Date.now();
  let interacted = false;
  const markInteracted = () => { interacted = true; };
  window.addEventListener('pointerdown', markInteracted, { once: true, capture: true });
  window.addEventListener('keydown', markInteracted, { once: true, capture: true });

  workbox.addEventListener('waiting', () => {
    if (!interacted && Date.now() - bootAt < LAUNCH_WINDOW_MS && canAutoReload()) {
      workbox.messageSkipWaiting();
    } else {
      readyStore.set(true);
    }
  });
  workbox.addEventListener('controlling', (event) => {
    if (event.isUpdate && canAutoReload()) window.location.reload();
    else if (event.isUpdate) readyStore.set(true);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (readyStore.get() && away >= MIN_AWAY_MS && canAutoReload()) {
      workbox.messageSkipWaiting();
      return;
    }
    void workbox.update();
  });
  setInterval(() => { if (document.visibilityState === 'visible' && !readyStore.get()) void workbox.update(); }, CHECK_EVERY_MS);

  void workbox.register();
}
