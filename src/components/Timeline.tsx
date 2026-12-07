import { startTransition, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { countContiguousDay } from '@/lib/feedGroups';
import PostRow from './PostRow';

interface TimelineProps {
  ids: string[];
  scrollRef: RefObject<HTMLElement | null>;
  empty?: React.ReactNode;
  /** Draws one row; posts by default. */
  renderRow?: (id: string) => React.ReactNode;
  /** Optional YYYY-MM-DD lookup to insert quiet day-group headers in O(log N). */
  getDay?: (id: string) => string;
  renderDayHeader?: (day: string, count: number, isFirst: boolean) => React.ReactNode;
}

const INITIAL_ROWS = 16;
const PAGE = 10;
const PRELOAD_PX = 2000;

const renderPost = (id: string) => <PostRow id={id} />;

/**
 * Native browser scrolling + concurrent bottom-appended batches + optional
 * O(log N) day-group anchor headers. Preserves iOS flick momentum and resets
 * batch limit cleanly when search/filter shrinks the list.
 */
export default function Timeline({
  ids,
  scrollRef,
  empty,
  renderRow = renderPost,
  getDay,
  renderDayHeader,
}: TimelineProps) {
  const [limit, setLimit] = useState(INITIAL_ROWS);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const prevLenRef = useRef(ids.length);

  // If a search/filter drastically shrinks the list, cap limit back down cleanly.
  useEffect(() => {
    if (ids.length < prevLenRef.current && limit > Math.max(INITIAL_ROWS, ids.length)) {
      startTransition(() => setLimit(INITIAL_ROWS));
    }
    prevLenRef.current = ids.length;
  }, [ids.length, limit]);

  const shown = ids.length > limit ? ids.slice(0, limit) : ids;
  const hasMore = ids.length > shown.length;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!hasMore || !sentinel || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        startTransition(() => setLimit((current) => current + PAGE));
      },
      { root, rootMargin: `0px 0px ${PRELOAD_PX}px 0px` },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [scrollRef, hasMore, limit]);

  const previousFirst = useRef(ids[0]);
  useLayoutEffect(() => {
    const before = previousFirst.current;
    previousFirst.current = ids[0];
    const scroller = scrollRef.current;
    const list = listRef.current;
    if (!before || before === ids[0] || !scroller || !list || scroller.scrollTop <= 0) return;
    if (CSS.supports('overflow-anchor', 'auto')) return;
    const inserted = ids.indexOf(before);
    if (inserted <= 0) return;
    const added = Array.from(list.children).slice(0, inserted) as HTMLElement[];
    const readHeight = () => added.reduce((total, row) => total + row.offsetHeight, 0);
    let height = readHeight();
    scroller.scrollTop += height;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const next = readHeight();
      if (scroller.scrollTop > 0 && next !== height) scroller.scrollTop += next - height;
      height = next;
    });
    added.forEach((row) => observer.observe(row));
    return () => observer.disconnect();
  }, [ids, scrollRef]);

  if (ids.length === 0) return <>{empty}</>;

  return (
    <>
      <div ref={listRef}>
        {shown.map((id, index) => {
          let header: React.ReactNode = null;
          if (getDay && renderDayHeader) {
            const day = getDay(id);
            const prevDay = index > 0 ? getDay(shown[index - 1]) : '';
            if (day && day !== prevDay) {
              const count = countContiguousDay(ids, index, getDay);
              header = renderDayHeader(day, count, index === 0);
            }
          }
          return (
            <div key={id}>
              {header}
              {renderRow(id)}
            </div>
          );
        })}
      </div>
      {hasMore && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
    </>
  );
}
