/**
 * A stats chart's value axis: round ticks covering the values (1 s, 5 s, 30 s, 1 min … for times;
 * 1, 2, 5 × 10ⁿ for counts) and short labels for them ("12", "12.5", "1:30") — the tooltip and
 * the stat cards carry the exact values.
 */

const TIME_STEPS_MS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000, 3_600_000];

export interface Axis {
  domain: [number, number];
  ticks: number[];
  label: (v: number) => string;
}

/** The candidate step nearest `raw` (on a log scale — 2 s for 2.1 s, not 5 s). */
function niceStep(raw: number, time: boolean): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const candidates = time ? [...TIME_STEPS_MS, Math.ceil(raw / 3_600_000) * 3_600_000] : [1, 2, 5, 10].map((m) => m * pow);
  return candidates.reduce((best, s) => (Math.abs(Math.log(s / raw)) < Math.abs(Math.log(best / raw)) ? s : best));
}

/** The decimals a multiple of `step` needs to print exactly (at most 3). */
function decimalsOf(step: number): number {
  for (let d = 0; d < 3; d++) if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) return d;
  return 3;
}

/** Ticks for values from `min` to `max` (ms when `time`), about `count` of them, never below 0. */
export function valueAxis(min: number, max: number, time: boolean, count = 4): Axis {
  if (!(max > min)) {
    // One value (or none): a band around it.
    const pad = time ? Math.max(500, Math.abs(max) * 0.1) : Math.max(1, Math.abs(max) * 0.1);
    min = Math.max(0, min - pad);
    max = max + pad;
  }
  const step = niceStep((max - min) / count, time);
  const lo = Math.max(0, Math.floor(min / step) * step);
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  const label = time ? timeLabel(step) : (v: number) => v.toFixed(decimalsOf(step));
  return { domain: [lo, hi], ticks, label };
}

/** A tick label for a time in ms, with as few decimals as the step needs: "12", "12.5", "1:30", "1:30.5". */
function timeLabel(stepMs: number): (ms: number) => string {
  const dec = decimalsOf(stepMs / 1000);
  return (ms) => {
    const s = ms / 1000;
    if (s < 60) return s.toFixed(dec);
    const m = Math.floor(s / 60);
    const rest = (s - m * 60).toFixed(dec);
    return `${m}:${rest.padStart(dec ? dec + 3 : 2, "0")}`;
  };
}
