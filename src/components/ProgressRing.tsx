import { cn } from '@/lib/utils';

/**
 * Clean Apple Health–inspired progress ring filled to done/total in the accent colour.
 * Pass `showEmpty` to render a quiet unfilled track when total === 0 (e.g. in a 7-day rhythm strip).
 */
export default function ProgressRing({
  total,
  done,
  size,
  stroke = 3,
  showEmpty = false,
  color = 'rgb(var(--color-x-blue))',
  className,
}: {
  total: number;
  done: number;
  size: number;
  stroke?: number;
  showEmpty?: boolean;
  color?: string;
  className?: string;
}) {
  if (total <= 0 && !showEmpty) return null;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn('-rotate-90', className)} aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--color-x-border)"
        strokeWidth={stroke}
        opacity={total > 0 ? 0.85 : 0.6}
      />
      {ratio > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          style={{ transition: 'stroke-dashoffset 0.42s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      )}
    </svg>
  );
}
