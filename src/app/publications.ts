import { CHANNEL_IDS } from '@/lib/channels';
import type { Channel } from '@/lib/schema';
import { createStore } from './storeFactory';

export interface Publication {
  id: string;
  table: 'posts' | 'replies';
  requestedX: boolean;
  skippedX: boolean;
  channels?: Channel[];
}

const KEY = 'diary-publishing';
function read(): Publication[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is Publication => item && typeof item.id === 'string'
      && ['posts', 'replies'].includes(item.table) && typeof item.requestedX === 'boolean' && typeof item.skippedX === 'boolean'
      && (item.channels === undefined || (Array.isArray(item.channels) && item.channels.every((channel: unknown) => CHANNEL_IDS.includes(channel as Channel))))).slice(-5) : [];
  } catch { return []; }
}

const pubStore = createStore<Publication[]>(read());

function update(next: Publication[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* in-memory only */ }
  pubStore.set(next);
}

export function trackPublication(publication: Publication): void {
  update([...pubStore.get().filter((item) => item.id !== publication.id), publication].slice(-5));
}

export function dismissPublication(id: string): void {
  update(pubStore.get().filter((item) => item.id !== id));
}

export const usePublications = pubStore.useValue;
