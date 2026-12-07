import { useEffect } from 'react';
import { isWideDesktop, returnToDesktopMain, showDesktopPanel, useDesktopPanel, writeOnDesktop } from '@/app/desktopPanel';
import { openComposer } from '@/app/keyboard';
import { setMainTab, type MainTab } from '@/app/mainTab';
import { acquireNavigation } from '@/app/nav';
import { actions } from '@/app/stack';

export type ShortcutAction =
  | { type: 'tab'; tab: MainTab }
  | { type: 'compose' }
  | { type: 'search' }
  | { type: 'calendar' }
  | { type: 'settings' }
  | { type: 'escape' }
  | null;

export interface KeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  targetTag?: string;
  targetEditable?: boolean;
}

/**
 * Pure shortcut classifier so keyboard behavior stays deterministic and unit-tested.
 * Never intercepts while typing inside an input/textarea/select/contenteditable or IME composition.
 */
export function resolveShortcut(event: KeyEventLike): ShortcutAction {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return null;

  const tag = (event.targetTag ?? '').toUpperCase();
  if (event.targetEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return null;
  }

  switch (event.key) {
    case '1': return { type: 'tab', tab: 'home' };
    case '2': return { type: 'tab', tab: 'goals' };
    case '3': return { type: 'tab', tab: 'analysis' };
    case '4': return { type: 'tab', tab: 'stats' };
    case 'n':
    case 'N':
      return event.shiftKey ? null : { type: 'compose' };
    case '/':
      return { type: 'search' };
    case 'c':
    case 'C':
      return event.shiftKey ? null : { type: 'calendar' };
    case ',':
      return { type: 'settings' };
    case 'Escape':
      return { type: 'escape' };
    default:
      return null;
  }
}

/**
 * Global desktop-grade keyboard navigation (Linear-style):
 * 1–4 switch main tabs, N writes, / searches Home, C opens Calendar, , opens Settings, Esc returns right panel.
 */
export function useDesktopShortcuts(): void {
  const panel = useDesktopPanel();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const action = resolveShortcut({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        isComposing: e.isComposing,
        targetTag: target?.tagName,
        targetEditable: Boolean(target?.isContentEditable),
      });
      if (!action) return;

      const ensureMain = () => {
        if (location.pathname !== '/' && !returnToDesktopMain()) {
          actions.replace('Main', {}, { animate: false });
        }
      };

      switch (action.type) {
        case 'tab':
          e.preventDefault();
          setMainTab(action.tab);
          ensureMain();
          break;
        case 'compose':
          e.preventDefault();
          if (isWideDesktop()) {
            if (writeOnDesktop(true)) ensureMain();
          } else if (acquireNavigation(150)) {
            openComposer(() => actions.push('Compose', {}, { animate: false }));
          }
          break;
        case 'search':
          e.preventDefault();
          setMainTab('home');
          ensureMain();
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('diary:open-search'));
          }, 0);
          break;
        case 'calendar':
          e.preventDefault();
          if (location.pathname !== '/calendar' && acquireNavigation(150)) {
            actions.push('Calendar', {});
          }
          break;
        case 'settings':
          e.preventDefault();
          if (location.pathname !== '/settings' && acquireNavigation(150)) {
            actions.push('Settings', {});
          }
          break;
        case 'escape':
          if (isWideDesktop() && panel.kind === 'post') {
            showDesktopPanel({ kind: 'compose', params: {}, focus: 0 }, true);
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panel.kind]);
}
