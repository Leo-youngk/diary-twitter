import { describe, expect, it } from 'vitest';
import { median, myTweets } from '../growth';

describe('growth core helpers', () => {
  it('filters gone/invalid tweets, classifies originals vs replies, and subtracts self-replies', () => {
    const tweets = myTweets({
      '1': { text: 'root', createdAt: '2026-10-01T00:00:00Z', kind: 'post', views: 100, replies: 3, measuredAt: 1000, gone: false },
      '2': { text: 'self reply', createdAt: '2026-10-01T00:05:00Z', kind: 'post', inReplyTo: '1', views: 50, measuredAt: 1000, gone: false },
      '3': { text: 'external reply', createdAt: '2026-10-01T00:10:00Z', kind: 'reply', inReplyTo: '999', views: 20, measuredAt: 1000, gone: false },
      '4': { text: 'deleted', createdAt: '2026-10-01T00:15:00Z', kind: 'post', gone: true },
    });
    expect(tweets.map((t) => t.id)).toEqual(['1', '2', '3']);
    expect(tweets[0]).toMatchObject({ original: true, reply: false, replies: 2 });
    expect(tweets[1]).toMatchObject({ original: false, reply: false });
    expect(tweets[2]).toMatchObject({ original: false, reply: true });
  });

  it('computes exact medians for empty, odd, and even arrays without mutating input', () => {
    const input = [30, 10, 20, 40];
    expect(median([])).toBe(0);
    expect(median([9])).toBe(9);
    expect(median([30, 10, 20])).toBe(20);
    expect(median(input)).toBe(25);
    expect(input).toEqual([30, 10, 20, 40]);
  });
});
