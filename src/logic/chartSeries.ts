/**
 * What a stats chart draws of a series of solves: the last ones asked for,
 * with the averages and the best as they stood at each. The averages look
 * back past the first solve drawn, and the best is of the whole series.
 */

import { ao12, ao100, ao5 } from "./statistics";

/** The last so many solves, or all. */
export type ChartRange = 25 | 50 | 100 | "all";
export const CHART_RANGES: readonly ChartRange[] = [25, 50, 100, "all"];

export interface ChartPoint {
  /** The solve's number, from 1. */
  index: number;
  /** undefined: none (a DNF, or too few solves for the average). */
  single?: number;
  ao5?: number;
  ao12?: number;
  ao100?: number;
  /** The best up to here. */
  best?: number;
  /** This one beat the best before it. */
  newBest: boolean;
}

export type ChartMetric = "single" | "ao5" | "ao12" | "ao100" | "best";

const plotted = (v: number | null) => (v !== null && Number.isFinite(v) ? v : undefined);

/** `values`: oldest first; Infinity for a DNF. */
export function chartPoints(values: readonly number[], range: ChartRange): ChartPoint[] {
  const from = range === "all" ? 0 : Math.max(0, values.length - range);
  const points: ChartPoint[] = [];
  let best = Infinity;
  values.forEach((value, i) => {
    const newBest = value < best && best !== Infinity;
    best = Math.min(best, value);
    if (i < from) return;
    // (100: all the longest average looks at.)
    const last = values.slice(Math.max(0, i - 99), i + 1);
    points.push({ index: i + 1, single: plotted(value), ao5: plotted(ao5(last)), ao12: plotted(ao12(last)), ao100: plotted(ao100(last)), best: plotted(best), newBest });
  });
  return points;
}

/** Fewer solves than this: none of them is called an exception. */
const ENOUGH = 8;

/**
 * The values the chart's height is for: everything drawn, but for singles far
 * slower than the rest (over three times the middle half's spread above it),
 * which would press all the others flat. And a best from before the solves
 * drawn doesn't stretch it when it's as far below. Null: nothing to draw.
 */
export function chartExtent(points: readonly ChartPoint[], visible: Record<ChartMetric, boolean>): { min: number; max: number } | null {
  const singles = points.flatMap((p) => p.single ?? []);
  const sorted = [...singles].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const reach = sorted.length < ENOUGH ? Infinity : 3 * (q3 - q1);
  const shown: number[] = [];
  if (visible.single) shown.push(...singles.filter((v) => v <= q3 + reach));
  for (const m of ["ao5", "ao12", "ao100"] as const) if (visible[m]) shown.push(...points.flatMap((p) => p[m] ?? []));
  if (visible.best) shown.push(...points.flatMap((p) => (p.best !== undefined && (p.newBest || p.best >= q1 - reach) ? p.best : [])));
  if (!shown.length) return null;
  return { min: shown.reduce((a, b) => Math.min(a, b)), max: shown.reduce((a, b) => Math.max(a, b)) };
}

/** Round solve numbers for the axis under it, about `count`. */
export function indexTicks(from: number, to: number, count = 5): number[] {
  const raw = Math.max(1, (to - from) / count);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) ticks.push(v);
  return ticks;
}
