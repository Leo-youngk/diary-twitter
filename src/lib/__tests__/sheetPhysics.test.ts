import { describe, expect, it } from 'vitest';
import { backdropOpacityForDrag, dampedSheetOffset, shouldDismissSheet } from '../sheetPhysics';

describe('sheetPhysics', () => {
  it('tracks downward drags 1:1 and resists upward drags softly', () => {
    expect(dampedSheetOffset(0)).toBe(0);
    expect(dampedSheetOffset(45)).toBe(45);
    expect(dampedSheetOffset(120)).toBe(120);

    const smallUp = dampedSheetOffset(-10);
    const largeUp = dampedSheetOffset(-500);
    expect(smallUp).toBeLessThan(0);
    expect(smallUp).toBeGreaterThan(-10);
    expect(largeUp).toBeGreaterThanOrEqual(-28);
  });

  it('interpolates backdrop opacity smoothly on downward drag', () => {
    expect(backdropOpacityForDrag(0, 300)).toBe(1);
    expect(backdropOpacityForDrag(-20, 300)).toBe(1);
    expect(backdropOpacityForDrag(150, 300)).toBeCloseTo(0.575, 3);
    expect(backdropOpacityForDrag(600, 300)).toBe(0.15);
  });

  it('dismisses on sufficient travel or high downward flick velocity', () => {
    expect(shouldDismissSheet(0, 100)).toBe(false);
    expect(shouldDismissSheet(-40, 100)).toBe(false);
    expect(shouldDismissSheet(20, 400)).toBe(false);
    expect(shouldDismissSheet(90, 500)).toBe(true);
    expect(shouldDismissSheet(32, 40)).toBe(true);
  });
});
