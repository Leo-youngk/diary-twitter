import { useLayoutEffect, type RefObject } from 'react';

const KEYBOARD_MIN_PX = 120;

/**
 * Keeps a full-screen page inside the visual viewport left free above the iOS
 * keyboard, subtracting any body top safe-area inset so bottom docks sit flush
 * on top of the keyboard instead of sliding partially underneath it.
 */
export function useKeyboardViewport(ref: RefObject<HTMLElement | null>, enabled = true): void {
  useLayoutEffect(() => {
    if (!enabled) return;
    const viewport = window.visualViewport;
    let wasOpen = false;
    const sync = () => {
      const host = ref.current;
      if (!host) return;
      const open = Boolean(viewport && window.innerHeight - viewport.height > KEYBOARD_MIN_PX);
      if (open && viewport) {
        const topInset = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
        const height = Math.max(200, viewport.height - topInset);
        host.style.height = `${height}px`;
        host.style.transform = `translateY(${viewport.offsetTop}px)`;
        // Animate only on open/close edge, never during continuous visualViewport scroll frames.
        host.style.transition = wasOpen ? 'none' : 'height 0.18s ease-out';
      } else {
        host.style.height = '';
        host.style.transform = '';
        host.style.transition = wasOpen ? 'height 0.18s ease-out' : '';
      }
      host.dataset.keyboard = open ? 'open' : 'closed';
      wasOpen = open;
    };
    sync();
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    return () => {
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
    };
  }, [ref, enabled]);
}
