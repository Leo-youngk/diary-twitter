import type { XTweetRow } from './schema';

export interface MyTweet {
  id: string;
  text: string;
  at: number;
  original: boolean;
  reply: boolean;
  measured: boolean;
  measuredAt: number;
  metricMask: number;
  format: string;
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  bookmarks: number;
}

/** Cumulative public numbers; a total view is not a unique viewer or a Home impression. */
export function myTweets(rows: Record<string, Partial<XTweetRow>>): MyTweet[] {
  const ownAnswers = new Map<string, number>();
  for (const row of Object.values(rows)) {
    if (!row.gone && row.inReplyTo) ownAnswers.set(row.inReplyTo, (ownAnswers.get(row.inReplyTo) ?? 0) + 1);
  }
  const out: MyTweet[] = [];
  for (const [id, row] of Object.entries(rows)) {
    const at = Date.parse(row.createdAt ?? '');
    if (row.gone || !Number.isFinite(at)) continue;
    out.push({
      id, text: row.text ?? '', at, original: row.kind !== 'reply' && !row.inReplyTo,
      reply: row.kind === 'reply', measured: (row.measuredAt ?? 0) > 0,
      measuredAt: row.measuredAt ?? 0, metricMask: row.metricMask ?? -1, format: row.format ?? '',
      views: row.views ?? 0, likes: row.likes ?? 0,
      replies: Math.max(0, (row.replies ?? 0) - (ownAnswers.get(id) ?? 0)),
      reposts: row.reposts ?? 0, quotes: row.quotes ?? 0, bookmarks: row.bookmarks ?? 0,
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
