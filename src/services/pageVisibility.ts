/**
 * When the page was hidden (screen locked, app or tab switched), on the page clock — for telling
 * whether a Bluetooth cube's move times can be trusted (logic/cubeTimesTrusted). Recorded from
 * the first import on; the last few stretches are kept.
 */

import type { HiddenInterval } from "../logic/cubeTimesTrusted";

const KEEP = 20;
const intervals: HiddenInterval[] = [];

if (typeof document !== "undefined") {
  if (document.visibilityState === "hidden") intervals.push({ from: performance.now(), to: null });
  document.addEventListener("visibilitychange", () => {
    const now = performance.now();
    const open = intervals[intervals.length - 1];
    if (document.visibilityState === "hidden") {
      if (!open || open.to !== null) intervals.push({ from: now, to: null });
      if (intervals.length > KEEP) intervals.shift();
    } else if (open && open.to === null) open.to = now;
  });
}

/** The stretches the page was hidden (the last one open while it still is). */
export function hiddenIntervals(): readonly HiddenInterval[] {
  return intervals;
}
