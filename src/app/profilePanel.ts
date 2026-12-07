import { createStore } from './storeFactory';

const openStore = createStore(false);
const everOpenedStore = createStore(false);

export function setProfileOpen(next: boolean): void {
  if (next) everOpenedStore.set(true);
  openStore.set(next);
}

export const useProfileOpen = openStore.useValue;
export const useProfileMounted = everOpenedStore.useValue;
