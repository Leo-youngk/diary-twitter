/**
 * Gap-safe SVG chart math for line/area trends and signed delta bars.
 * Missing values (null) break paths instead of being fabricated as zero.
 */

export interface ChartPoint {
  key: string;
  label: string;
  value: number | null;
}

export interface PlottedPoint {
  index: number;
  key: string;
  label: string;
  value: number;
  x: number;
  y: number;
}

export interface TrendGeometry {
  points: PlottedPoint[];
  segments: PlottedPoint[][];
  min: number;
  max: number;
  zeroY: number | null;
}

export function computeTrendGeometry(
  data: readonly ChartPoint[],
  width: number,
  height: number,
  padding = { top: 10, right: 8, bottom: 10, left: 8 },
): TrendGeometry {
  const valid = data.filter((d): d is ChartPoint & { value: number } => d.value !== null && Number.isFinite(d.value));
  if (valid.length === 0) {
    return { points: [], segments: [], min: 0, max: 0, zeroY: null };
  }

  let min = Math.min(...valid.map((d) => d.value));
  let max = Math.max(...valid.map((d) => d.value));
  if (min === max) {
    min = min === 0 ? 0 : min - 1;
    max = max === 0 ? 1 : max + 1;
  }

  const plotW = Math.max(1, width - padding.left - padding.right);
  const plotH = Math.max(1, height - padding.top - padding.bottom);
  const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;

  const yFor = (val: number) => padding.top + (1 - (val - min) / (max - min)) * plotH;

  const points: PlottedPoint[] = [];
  const segments: PlottedPoint[][] = [];
  let current: PlottedPoint[] = [];

  data.forEach((item, index) => {
    if (item.value === null || !Number.isFinite(item.value)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      return;
    }
    const x = data.length === 1 ? padding.left + plotW / 2 : padding.left + index * stepX;
    const pt: PlottedPoint = {
      index,
      key: item.key,
      label: item.label,
      value: item.value,
      x: Math.round(x * 100) / 100,
      y: Math.round(yFor(item.value) * 100) / 100,
    };
    points.push(pt);
    current.push(pt);
  });
  if (current.length > 0) segments.push(current);

  const zeroY = min <= 0 && max >= 0 ? Math.round(yFor(0) * 100) / 100 : null;
  return { points, segments, min, max, zeroY };
}

export function buildLinePath(segment: readonly PlottedPoint[]): string {
  if (segment.length === 0) return '';
  if (segment.length === 1) return `M ${segment[0].x} ${segment[0].y}`;
  return segment.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
}

export function buildAreaPath(segment: readonly PlottedPoint[], baselineY: number): string {
  if (segment.length < 2) return '';
  const line = buildLinePath(segment);
  const first = segment[0];
  const last = segment[segment.length - 1];
  return `${line} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}

export interface SignedBarLayout {
  key: string;
  label: string;
  value: number | null;
  /** Top offset % (0..100) in the plot container. */
  topPct: number;
  /** Height % (0..100) of the bar. */
  heightPct: number;
  direction: 'positive' | 'negative' | 'zero' | 'missing';
}

/**
 * Computes percentage geometry for a bar chart with an authentic zero baseline
 * when signed values exist, keeping null values visually distinct from zero.
 */
export function computeSignedBars(
  bars: ReadonlyArray<{ key: string; label: string; count: number | null }>,
  signed: boolean,
): { zeroLinePct: number; items: SignedBarLayout[] } {
  const numeric = bars.map((b) => b.count).filter((v): v is number => v !== null && Number.isFinite(v));
  const maxPos = Math.max(0, ...numeric);
  const maxNeg = signed ? Math.max(0, ...numeric.map((v) => (v < 0 ? -v : 0))) : 0;

  if (!signed || maxNeg === 0) {
    const scale = Math.max(1, maxPos);
    return {
      zeroLinePct: 100,
      items: bars.map((bar) => {
        if (bar.count === null) {
          return { key: bar.key, label: bar.label, value: null, topPct: 100, heightPct: 0, direction: 'missing' };
        }
        if (bar.count === 0) {
          return { key: bar.key, label: bar.label, value: 0, topPct: 98, heightPct: 2, direction: 'zero' };
        }
        const h = Math.max(6, (Math.abs(bar.count) / scale) * 100);
        return { key: bar.key, label: bar.label, value: bar.count, topPct: 100 - h, heightPct: h, direction: 'positive' };
      }),
    };
  }

  const totalSpan = Math.max(1, maxPos + maxNeg);
  const zeroLinePct = (maxPos / totalSpan) * 100;
  return {
    zeroLinePct,
    items: bars.map((bar) => {
      if (bar.count === null) {
        return { key: bar.key, label: bar.label, value: null, topPct: zeroLinePct, heightPct: 0, direction: 'missing' };
      }
      if (bar.count === 0) {
        return { key: bar.key, label: bar.label, value: 0, topPct: Math.max(0, zeroLinePct - 1), heightPct: 2, direction: 'zero' };
      }
      if (bar.count > 0) {
        const h = Math.max(4, (bar.count / totalSpan) * 100);
        return { key: bar.key, label: bar.label, value: bar.count, topPct: zeroLinePct - h, heightPct: h, direction: 'positive' };
      }
      const h = Math.max(4, (Math.abs(bar.count) / totalSpan) * 100);
      return { key: bar.key, label: bar.label, value: bar.count, topPct: zeroLinePct, heightPct: h, direction: 'negative' };
    }),
  };
}
