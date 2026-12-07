import { describe, expect, it } from 'vitest';
import { countContiguousDay } from '../feedGroups';

describe('countContiguousDay', () => {
  it('counts contiguous day slices in O(log N) on descending timelines', () => {
    const days = [
      '2026-12-07', '2026-12-07', '2026-12-07',
      '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06',
      '2026-12-04',
    ];
    const ids = days.map((_, i) => `p:${i}`);
    const getDay = (id: string) => days[Number(id.slice(2))];

    expect(countContiguousDay(ids, 0, getDay)).toBe(3);
    expect(countContiguousDay(ids, 2, getDay)).toBe(3);
    expect(countContiguousDay(ids, 3, getDay)).toBe(5);
    expect(countContiguousDay(ids, 8, getDay)).toBe(1);
    expect(countContiguousDay([], 0, getDay)).toBe(0);
  });

  it('scales cleanly on 100,000 items', () => {
    const ids = Array.from({ length: 100_000 }, (_, i) => String(i));
    // 10 items per day across 10,000 descending days
    const getDay = (id: string) => {
      const bucket = Math.floor(Number(id) / 10);
      return String(99999 - bucket).padStart(5, '0');
    };
    expect(countContiguousDay(ids, 0, getDay)).toBe(10);
    expect(countContiguousDay(ids, 50_000, getDay)).toBe(10);
    expect(countContiguousDay(ids, 99_999, getDay)).toBe(10);
  });
});
