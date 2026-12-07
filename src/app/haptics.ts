/**
 * Restrained tactile feedback for physical-feeling micro-interactions.
 * Silently no-ops on unsupported browsers or when reduced motion is enabled.
 */

export type HapticStyle = 'light' | 'medium' | 'success';

const PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 8,
  medium: 14,
  success: [10, 40, 14],
};

export function haptic(style: HapticStyle = 'light'): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(PATTERNS[style]);
  } catch {
    /* ignore unsupported environments */
  }
}
