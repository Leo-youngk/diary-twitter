/**
 * Vaul-inspired bottom-sheet drag physics (emilkowalski/vaul src/index.tsx).
 * Keeps 1:1 finger tracking downward, applies logarithmic-like damping when
 * pulling upward past rest, and decides dismissal by velocity or travel.
 */

export const DISMISS_DISTANCE_PX = 84;
export const DISMISS_VELOCITY_PX_MS = 0.42;

/** Downward drag is 1:1; upward over-drag resists gently instead of detaching. */
export function dampedSheetOffset(dy: number): number {
  if (dy >= 0) return dy;
  // Soft rubber-band resistance capped around -28px.
  const abs = Math.abs(dy);
  return -Math.min(28, Math.round(abs / (1 + abs * 0.04)));
}

/** Backdrop fades proportionally as the user drags the sheet down. */
export function backdropOpacityForDrag(dy: number, sheetHeight: number): number {
  if (dy <= 0) return 1;
  const denom = Math.max(180, sheetHeight);
  return Math.max(0.15, 1 - (dy / denom) * 0.85);
}

/** Decide whether releasing a drag should dismiss the sheet or snap it back. */
export function shouldDismissSheet(dy: number, elapsedMs: number, sheetHeight = 320): boolean {
  if (dy <= 12) return false;
  const dt = Math.max(1, elapsedMs);
  const velocity = dy / dt;
  const threshold = Math.min(DISMISS_DISTANCE_PX, Math.max(56, sheetHeight * 0.28));
  return dy >= threshold || velocity >= DISMISS_VELOCITY_PX_MS;
}
