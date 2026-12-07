import { useSyncExternalStore } from 'react';
import type { InferActivityParams } from '@stackflow/config';
import { createStore } from './storeFactory';

export type DesktopPanel =
  | { kind: 'compose'; params: InferActivityParams<'Compose'>; focus: number }
  | { kind: 'post'; params: InferActivityParams<'Post'> };

const panelStore = createStore<DesktopPanel>({ kind: 'compose', params: {}, focus: 0 });
let leaveGuard: (() => boolean) | undefined;
let returnToMain: (() => void) | undefined;

export function isWideDesktop(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches;
}

export function getDesktopPanel(): DesktopPanel {
  return panelStore.get();
}

export function showDesktopPanel(next: DesktopPanel, confirmed = false): boolean {
  if (!confirmed && leaveGuard && !leaveGuard()) return false;
  panelStore.set(next);
  return true;
}

export function writeOnDesktop(focus = true): boolean {
  return showDesktopPanel({ kind: 'compose', params: {}, focus: focus ? Date.now() : 0 });
}

export function registerDesktopMainReturn(callback: () => void): () => void {
  returnToMain = callback;
  return () => { if (returnToMain === callback) returnToMain = undefined; };
}

export function returnToDesktopMain(): boolean {
  if (!returnToMain) return false;
  returnToMain();
  return true;
}

export function guardDesktopPanel(guard: () => boolean): () => void {
  leaveGuard = guard;
  return () => { if (leaveGuard === guard) leaveGuard = undefined; };
}

export const useDesktopPanel = panelStore.useValue;

const noopSubscribe = () => () => {};
/** Mobile cards never subscribe to desktop panel state (eliminates N idle listeners). */
export function useDesktopSelection(id: string): boolean {
  const wide = useWideDesktop();
  return useSyncExternalStore(
    wide ? panelStore.subscribe : noopSubscribe,
    () => {
      if (!wide) return false;
      const p = panelStore.get();
      return p.kind === 'post' && p.params.postId === id;
    },
  );
}

function subscribeWidth(listener: () => void): () => void {
  const media = window.matchMedia('(min-width: 1280px)');
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

export function useWideDesktop(): boolean {
  return useSyncExternalStore(subscribeWidth, isWideDesktop);
}
