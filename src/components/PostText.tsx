import { useLayoutEffect, useRef, useState } from 'react';
import { usePreferences } from '@/app/preferences';
import { observeClampedText } from '@/app/textMeasurement';
import { cn } from '@/lib/utils';

interface PostTextProps {
  text: string;
  lines: number;
  className?: string;
  /** Shown when the text is cut, e.g. 阅读全文; omit for an inline 显示更多 toggle. */
  moreLabel?: string;
}

/**
 * Short tweets that cannot mathematically exceed `lines` skip ResizeObserver
 * completely, avoiding layout thrash and CLS on the majority of timeline cards.
 */
export default function PostText({ text, lines, className, moreLabel }: PostTextProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { fontSize, font } = usePreferences();

  const mightOverflow = text.length >= lines * 18 || text.split('\n').length > Math.max(1, lines - 1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded || !mightOverflow) {
      setCut(false);
      return;
    }
    return observeClampedText(el, setCut);
  }, [text, lines, expanded, mightOverflow, fontSize, font]);

  return (
    <>
      <p
        ref={ref}
        className={cn('whitespace-pre-wrap break-words', className)}
        style={expanded ? undefined : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden' }}
      >
        {text}
      </p>
      {cut && moreLabel && <span className="block text-x-blue text-[14px] mt-1">{moreLabel}</span>}
      {cut && !moreLabel && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
          className="text-x-blue text-[14px] mt-1"
        >
          {expanded ? '收起' : '显示更多'}
        </button>
      )}
    </>
  );
}
