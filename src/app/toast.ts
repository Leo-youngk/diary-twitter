import { createStore } from './storeFactory';

export type ToastType = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
  action?: { label: string; run: () => void };
}

let nextId = 1;
const toastStore = createStore<Toast[]>([]);

export function dismissToast(id: number): void {
  toastStore.set(toastStore.get().filter((t) => t.id !== id));
}

export function toast(message: string, type: ToastType = 'success', action?: Toast['action']): void {
  if (toastStore.get().some((t) => t.message === message && t.type === type)) return;
  const id = nextId++;
  toastStore.set([...toastStore.get(), { id, message, type, action }]);
  setTimeout(() => dismissToast(id), action ? 10_000 : type === 'error' ? 8000 : type === 'info' ? 6000 : 4000);
}

export const useToasts = toastStore.useValue;
