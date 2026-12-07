import { createStore } from './storeFactory';

/**
 * Display preferences belong to the device, not the account: they live in
 * localStorage and index.html applies them before the first paint.
 */

export type Theme = 'dark' | 'light' | 'zen';
export type FontSize = 'small' | 'medium' | 'large' | 'xlarge';
export type FontFamily = 'system' | 'noto' | 'song';
export type ScrollChrome = 'both' | 'header' | 'none';
export type ReadingMode = 'twitter' | 'focus';

interface Preferences {
  theme: Theme;
  fontSize: FontSize;
  font: FontFamily;
  chrome: ScrollChrome;
  readingMode: ReadingMode;
}

const SCALE: Record<FontSize, number> = { small: 0.9, medium: 1, large: 1.15, xlarge: 1.3 };
const THEME_COLOR: Record<Theme, string> = { dark: '#000000', light: '#ffffff', zen: '#f5f0e8' };

function read<T extends string>(key: string, allowed: readonly T[], fallback: T, json: boolean): T {
  try {
    const raw = localStorage.getItem(key);
    const value = raw === null ? fallback : json ? JSON.parse(raw) : raw;
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

const prefStore = createStore<Preferences>({
  theme: read('diary-theme', ['dark', 'light', 'zen'] as const, 'zen', true),
  fontSize: read('diary-font-size', ['small', 'medium', 'large', 'xlarge'] as const, 'medium', true),
  font: read('diary-font', ['system', 'noto', 'song'] as const, 'system', false),
  chrome: read('diary-scroll-chrome', ['both', 'header', 'none'] as const, 'header', false),
  readingMode: read('diary-reading-mode', ['twitter', 'focus'] as const, 'twitter', false),
});

function apply(prefs: Preferences): void {
  const html = document.documentElement;
  html.classList.remove('dark', 'light', 'zen', 'font-noto', 'font-song');
  html.classList.add(prefs.theme);
  if (prefs.font === 'noto') html.classList.add('font-noto');
  if (prefs.font === 'song') html.classList.add('font-song');
  html.style.setProperty('--font-scale', String(SCALE[prefs.fontSize]));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[prefs.theme]);
}

export function initPreferences(): void {
  apply(prefStore.get());
}

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]): void {
  const next = { ...prefStore.get(), [key]: value };
  try {
    if (key === 'theme') localStorage.setItem('diary-theme', JSON.stringify(value));
    if (key === 'fontSize') localStorage.setItem('diary-font-size', JSON.stringify(value));
    if (key === 'font') localStorage.setItem('diary-font', String(value));
    if (key === 'chrome') localStorage.setItem('diary-scroll-chrome', String(value));
    if (key === 'readingMode') localStorage.setItem('diary-reading-mode', String(value));
  } catch { /* applies for this session */ }
  apply(next);
  prefStore.set(next);
}

export const usePreferences = prefStore.useValue;
