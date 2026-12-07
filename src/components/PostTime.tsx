import { useRecentMinute } from '@/data/hooks';
import { formatCompactTime } from '@/lib/utils';

/**
 * Only posts under 24 hours old subscribe to minute ticks. Older posts render
 * static calendar dates and never re-render every 60 seconds.
 */
export default function PostTime({ date }: { date: string }) {
  const minute = useRecentMinute(date);
  return <>{formatCompactTime(date, new Date(minute * 60_000))}</>;
}
