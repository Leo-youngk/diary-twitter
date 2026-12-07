import { describe, expect, it } from 'vitest';
import { resolveShortcut } from './shortcuts';

describe('resolveShortcut', () => {
  it('maps navigation and action keys when outside editable fields', () => {
    expect(resolveShortcut({ key: '1' })).toEqual({ type: 'tab', tab: 'home' });
    expect(resolveShortcut({ key: '2' })).toEqual({ type: 'tab', tab: 'goals' });
    expect(resolveShortcut({ key: '3' })).toEqual({ type: 'tab', tab: 'analysis' });
    expect(resolveShortcut({ key: '4' })).toEqual({ type: 'tab', tab: 'stats' });
    expect(resolveShortcut({ key: 'n' })).toEqual({ type: 'compose' });
    expect(resolveShortcut({ key: '/' })).toEqual({ type: 'search' });
    expect(resolveShortcut({ key: 'c' })).toEqual({ type: 'calendar' });
    expect(resolveShortcut({ key: ',' })).toEqual({ type: 'settings' });
    expect(resolveShortcut({ key: 'Escape' })).toEqual({ type: 'escape' });
  });

  it('ignores shortcuts inside text inputs, contenteditable, IME, or with modifiers', () => {
    expect(resolveShortcut({ key: 'n', targetTag: 'TEXTAREA' })).toBeNull();
    expect(resolveShortcut({ key: '/', targetTag: 'INPUT' })).toBeNull();
    expect(resolveShortcut({ key: '1', targetEditable: true })).toBeNull();
    expect(resolveShortcut({ key: 'n', isComposing: true })).toBeNull();
    expect(resolveShortcut({ key: 'n', metaKey: true })).toBeNull();
    expect(resolveShortcut({ key: 'c', ctrlKey: true })).toBeNull();
    expect(resolveShortcut({ key: 'N', shiftKey: true })).toBeNull();
  });
});
