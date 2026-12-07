import { describe, expect, it } from 'vitest';
import { computePersonalDiaryStats } from '../diaryStats';

describe('computePersonalDiaryStats', () => {
  it('computes streaks, heatmap levels, period delta and private/public split', () => {
    const today = '2026-12-06';
    const posts = [
      { id: '1', content: '清晨写下十个字的想法', createdAt: '2026-12-06T08:15:00', xSync: false },
      { id: '2', content: '晚上复盘今天的工作节奏，很踏实', createdAt: '2026-12-06T21:10:00', xSync: true },
      { id: '3', content: '昨天的记录', createdAt: '2026-12-05T14:30:00', xSync: false },
      { id: '4', content: '前天的记录', createdAt: '2026-12-04T00:30:00', threadsSync: true },
      { id: '5', content: '十天前的记录', createdAt: '2026-11-26T10:00:00', xSync: false },
    ];

    const stats = computePersonalDiaryStats(posts, today, 7);
    expect(stats.totalPosts).toBe(5);
    expect(stats.periodPosts).toBe(4);
    expect(stats.prevPeriodPosts).toBe(1);
    expect(stats.activeDays).toBe(3);
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);
    expect(stats.privateCount).toBe(3);
    expect(stats.publicCount).toBe(2);
    expect(stats.heatmap).toHaveLength(84);
    expect(stats.heatmap[83].day).toBe('2026-12-06');
    expect(stats.heatmap[83].count).toBe(2);
    expect(stats.heatmap[83].level).toBe(4);
    expect(stats.dailySeries).toHaveLength(7);

    const morning = stats.timeBuckets.find((b) => b.key === 'morning');
    const evening = stats.timeBuckets.find((b) => b.key === 'evening');
    const dawn = stats.timeBuckets.find((b) => b.key === 'dawn');
    expect(morning?.count).toBe(1);
    expect(evening?.count).toBe(1);
    expect(dawn?.count).toBe(1);
  });

  it('handles empty diary gracefully without NaN', () => {
    const stats = computePersonalDiaryStats([], '2026-12-06', 7);
    expect(stats.totalPosts).toBe(0);
    expect(stats.avgCharsPerPost).toBe(0);
    expect(stats.currentStreak).toBe(0);
    expect(stats.heatmap.every((c) => c.level === 0)).toBe(true);
  });
});
