import { createStore } from './storeFactory';

export type MainTab = 'home' | 'goals' | 'analysis' | 'stats';

const KEY = 'diary-main-tab';
const TABS: MainTab[] = ['home', 'goals', 'analysis', 'stats'];

function initial(): MainTab {
  try {
    const saved = sessionStorage.getItem(KEY) as MainTab | null;
    return saved && TABS.includes(saved) ? saved : 'home';
  } catch {
    return 'home';
  }
}

const initialTab = initial();
const tabStore = createStore<MainTab>(initialTab);
const visitedStore = createStore<readonly MainTab[]>([initialTab]);

export function setMainTab(next: MainTab): void {
  if (next === tabStore.get()) return;
  try { sessionStorage.setItem(KEY, next); } catch { /* per session only */ }
  const visited = visitedStore.get();
  if (!visited.includes(next)) visitedStore.set([...visited, next]);
  tabStore.set(next);
}

export function scrollPaneToTop(target: MainTab): void {
  document.querySelector(`[data-pane="${target}"] [data-scroll-root]`)?.scrollTo({ top: 0, behavior: 'smooth' });
}

export const useMainTab = tabStore.useValue;
export const useVisitedTabs = visitedStore.useValue;
