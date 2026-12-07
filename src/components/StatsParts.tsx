import { useMemo, useState } from 'react';
import {
  buildAreaPath, buildLinePath, computeSignedBars, computeTrendGeometry, type ChartPoint,
} from '@/lib/chartMath';
import type { HeatmapCell } from '@/lib/diaryStats';
import { cn, formatDayCN } from '@/lib/utils';

export function Tile({
  label,
  value,
  note,
  delta,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  note?: string;
  delta?: string;
  tone?: 'positive' | 'negative' | 'neutral';
}) {
  return (
    <div className="rounded-xl border border-x-border/80 bg-x-darker/40 px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-[12.5px] text-x-gray">{label}</p>
        {delta && (
          <span
            className={cn(
              'shrink-0 text-[11.5px] font-medium tabular-nums',
              tone === 'positive' ? 'text-x-blue' : tone === 'negative' ? 'text-x-danger' : 'text-x-gray',
            )}
          >
            {delta}
          </span>
        )}
      </div>
      <p className="mt-1 text-[23px] font-semibold leading-tight tracking-tight tabular-nums text-x-fg">{value}</p>
      {note && <p className="mt-1 truncate text-[11.5px] text-x-gray">{note}</p>}
    </div>
  );
}

export function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="px-4 pt-6 md:px-6">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-[16px] font-semibold text-x-fg">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export interface Bar {
  key: string;
  label: string;
  /** null: nothing known for this bar (never plotted as zero). */
  count: number | null;
}

/**
 * Interactive single-series bar chart.
 * Supports authentic zero-baseline for signed deltas and distinguishes missing
 * values (null) from explicit zeros.
 */
export function Bars({ bars, label, unit = '条', signed = false }: { bars: Bar[]; label: string; unit?: string; signed?: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { zeroLinePct, items } = useMemo(() => computeSignedBars(bars, signed), [bars, signed]);
  if (bars.length === 0) return null;
  const shown = bars.find((bar) => bar.key === picked) ?? bars[bars.length - 1];
  const say = (count: number | null) => (count === null ? '无记录' : signed && count > 0 ? `+${count}` : String(count));

  return (
    <div>
      <p className="h-5 text-[12.5px] text-x-gray tabular-nums">
        {shown.label} · <span className="font-semibold text-x-fg">{say(shown.count)}</span>
        {shown.count !== null && ` ${unit}`}
      </p>
      <div className="relative mt-2 flex h-28 items-stretch gap-[3px]" role="img" aria-label={label}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 h-px bg-x-border"
          style={{ top: `${zeroLinePct}%` }}
        />
        {items.map((item) => {
          const isSelected = picked === null || item.key === shown.key;
          return (
            <button
              key={item.key}
              type="button"
              onPointerEnter={() => setPicked(item.key)}
              onClick={() => setPicked(item.key)}
              className="relative h-full min-w-0 flex-1 focus-visible:outline-none"
              aria-label={`${item.label} ${say(item.value)}${item.value === null ? '' : ` ${unit}`}`}
            >
              {item.direction === 'missing' ? (
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-x-border"
                  style={{ top: `${zeroLinePct}%` }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute left-1/2 w-full max-w-[24px] -translate-x-1/2 transition-opacity duration-150',
                    item.direction === 'negative' ? 'rounded-b-[3px]' : 'rounded-t-[3px]',
                  )}
                  style={{
                    top: `${item.topPct}%`,
                    height: `${Math.max(item.heightPct, item.direction === 'zero' ? 2 : 4)}%`,
                    background: item.direction === 'zero'
                      ? 'var(--color-x-border)'
                      : item.direction === 'negative'
                        ? '#f4212e'
                        : 'var(--chart-bar)',
                    opacity: isSelected ? 1 : 0.42,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-x-gray">
        <span>{bars[0].label}</span>
        <span>{bars[bars.length - 1].label}</span>
      </div>
    </div>
  );
}

const TREND_PADDING = { top: 12, right: 8, bottom: 12, left: 8 };

/**
 * Commercial-grade SVG line + soft area chart with interactive point inspection.
 * Never fabricates zero for null gaps.
 */
export function TrendLine({
  data,
  label,
  unit = '',
}: {
  data: readonly ChartPoint[];
  label: string;
  unit?: string;
}) {
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const width = 320;
  const height = 104;
  const padding = TREND_PADDING;
  const geom = useMemo(() => computeTrendGeometry(data, width, height, TREND_PADDING), [data]);

  if (data.length === 0 || geom.points.length === 0) return null;
  const latest = geom.points[geom.points.length - 1];
  const active = geom.points.find((pt) => pt.key === pickedKey) ?? latest;
  const baselineY = height - padding.bottom;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px] text-x-gray tabular-nums">
        <span>
          {active.label} · <strong className="font-semibold text-x-fg">{active.value}</strong>{unit && ` ${unit}`}
        </span>
        <span className="text-[11px]">最高 {geom.max}{unit}</span>
      </div>
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[104px] w-full overflow-visible" role="img" aria-label={label}>
          <line x1={padding.left} y1={baselineY} x2={width - padding.right} y2={baselineY} stroke="var(--color-x-border)" strokeWidth="1" />
          {geom.segments.map((segment, idx) => (
            <g key={idx}>
              {segment.length >= 2 && (
                <path d={buildAreaPath(segment, baselineY)} fill="var(--chart-soft)" />
              )}
              <path
                d={buildLinePath(segment)}
                fill="none"
                stroke="var(--chart-bar)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}
          <line
            x1={active.x}
            y1={padding.top}
            x2={active.x}
            y2={baselineY}
            stroke="var(--color-x-border)"
            strokeDasharray="2 2"
            strokeWidth="1"
          />
          <circle cx={active.x} cy={active.y} r="3.5" fill="var(--chart-bar)" stroke="var(--color-x-dark)" strokeWidth="2" />
        </svg>
        <div className="absolute inset-0 flex">
          {data.map((item) => (
            <button
              key={item.key}
              type="button"
              onPointerEnter={() => item.value !== null && setPickedKey(item.key)}
              onClick={() => item.value !== null && setPickedKey(item.key)}
              className="h-full min-w-0 flex-1 focus-visible:outline-none"
              aria-label={`${item.label} ${item.value === null ? '无记录' : `${item.value}${unit}`}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-x-gray">
        <span>{data[0].label}</span>
        <span>{data[data.length - 1].label}</span>
      </div>
    </div>
  );
}

const HEAT_OPACITY: Record<HeatmapCell['level'], string> = {
  0: 'bg-x-border/80',
  1: 'bg-x-blue/25',
  2: 'bg-x-blue/50',
  3: 'bg-x-blue/75',
  4: 'bg-x-blue',
};

/** 12-week personal writing cadence heatmap with tap/hover day inspection. */
export function ActivityHeatmap({ cells }: { cells: readonly HeatmapCell[] }) {
  const [picked, setPicked] = useState<HeatmapCell | null>(null);
  if (cells.length === 0) return null;
  const shown = picked ?? cells[cells.length - 1];

  return (
    <div className="rounded-xl border border-x-border/80 bg-x-darker/35 p-3.5">
      <div className="flex items-baseline justify-between gap-2 text-[12.5px] text-x-gray tabular-nums">
        <span>
          {formatDayCN(shown.day)} ·{' '}
          <strong className="font-semibold text-x-fg">{shown.count}</strong> 条
          {shown.chars > 0 && ` · ${shown.chars} 字`}
        </span>
        <span className="text-[11px]">近 12 周</span>
      </div>
      <div className="mt-3 overflow-x-auto pb-0.5">
        <div
          className="grid w-fit grid-flow-col grid-rows-7 gap-[4px]"
          role="img"
          aria-label="近 12 周写作热力图"
        >
          {cells.map((cell) => {
            const active = picked?.day === cell.day;
            return (
              <button
                key={cell.day}
                type="button"
                onPointerEnter={() => setPicked(cell)}
                onClick={() => setPicked(cell)}
                aria-label={`${formatDayCN(cell.day)}，${cell.count} 条随想`}
                className={cn(
                  'h-[14px] w-[14px] rounded-[3px] transition-transform duration-100 sm:h-[16px] sm:w-[16px]',
                  HEAT_OPACITY[cell.level],
                  active && 'scale-115 ring-1 ring-x-fg',
                )}
              />
            );
          })}
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-end gap-1.5 text-[11px] text-x-gray">
        <span>少</span>
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <span key={level} className={cn('h-2.5 w-2.5 rounded-[2px]', HEAT_OPACITY[level])} />
        ))}
        <span>多</span>
      </div>
    </div>
  );
}
