import { describe, expect, it } from 'vitest';
import { buildAreaPath, buildLinePath, computeSignedBars, computeTrendGeometry } from '../chartMath';

describe('chartMath', () => {
  it('breaks SVG line segments across null missing values instead of plotting zero', () => {
    const geom = computeTrendGeometry(
      [
        { key: 'd1', label: '1日', value: 10 },
        { key: 'd2', label: '2日', value: 20 },
        { key: 'd3', label: '3日', value: null },
        { key: 'd4', label: '4日', value: 15 },
      ],
      200,
      100,
    );
    expect(geom.points).toHaveLength(3);
    expect(geom.segments).toHaveLength(2);
    expect(geom.segments[0]).toHaveLength(2);
    expect(geom.segments[1]).toHaveLength(1);
    expect(buildLinePath(geom.segments[0])).toMatch(/^M .+ L .+$/);
    expect(buildAreaPath(geom.segments[0], 90)).toContain('Z');
    expect(buildAreaPath(geom.segments[1], 90)).toBe('');
  });

  it('computes authentic zero baseline for signed bars and preserves missing slots', () => {
    const { zeroLinePct, items } = computeSignedBars(
      [
        { key: 'a', label: 'A', count: 10 },
        { key: 'b', label: 'B', count: -5 },
        { key: 'c', label: 'C', count: 0 },
        { key: 'd', label: 'D', count: null },
      ],
      true,
    );
    expect(zeroLinePct).toBeCloseTo((10 / 15) * 100, 2);
    expect(items[0].direction).toBe('positive');
    expect(items[0].topPct + items[0].heightPct).toBeCloseTo(zeroLinePct, 2);
    expect(items[1].direction).toBe('negative');
    expect(items[1].topPct).toBeCloseTo(zeroLinePct, 2);
    expect(items[2].direction).toBe('zero');
    expect(items[3].direction).toBe('missing');
    expect(items[3].heightPct).toBe(0);
  });
});
