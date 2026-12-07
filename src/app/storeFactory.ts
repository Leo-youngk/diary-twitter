import { useSyncExternalStore } from 'react';

/**
 * Minimal external store with a stable `subscribe` reference so React never
 * unsubscribes and re-subscribes on every render.
 */
export function createStore<T>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const get = () => state;
  const set = (next: T) => {
    if (Object.is(next, state)) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const useValue = () => useSyncExternalStore(subscribe, get);
  return { get, set, subscribe, useValue };
}
