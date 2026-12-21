/**
 * Whether a cube-timed solve's move times can be trusted. A page in the background (phone
 * screen locked, app switched) may be suspended: the browser holds the cube's notifications and
 * delivers them in one burst on return. A cube without its own clock then gives the burst's
 * arrival times — a 90 s solve timed as 0.15 s — and so did a cube with a clock when the burst
 * outran cubecore's ClockSync window (fixed in cubecore 0.1.14). A page that isn't suspended
 * (desktop tabs) keeps delivering them as they come, and its times are right.
 *
 * So the evidence is in the times themselves: a burst — `BURST_MOVES` moves within `BURST_SPAN_MS`
 * (faster than any hand: 4 in 30 ms is over 100 TPS) — arriving within `BURST_MS` of the page
 * becoming visible again.
 */

/** A stretch the page was hidden, on the page clock (performance.now()); `to` null: still hidden. */
export interface HiddenInterval {
  from: number;
  to: number | null;
}

/** How long after the page is visible again its held notifications are still arriving. */
export const BURST_MS = 1500;
const BURST_MOVES = 4;
const BURST_SPAN_MS = 30;

/** False when the solve's move times (page clock, in order) show a held-back burst after a hidden stretch. */
export function cubeTimesTrusted(moveTimes: readonly number[], hidden: readonly HiddenInterval[]): boolean {
  for (const h of hidden) {
    if (h.to === null) continue;
    for (let i = 0; i + BURST_MOVES - 1 < moveTimes.length; i++) {
      const t = moveTimes[i];
      if (t >= h.to && t <= h.to + BURST_MS && moveTimes[i + BURST_MOVES - 1] - t < BURST_SPAN_MS) return false;
    }
  }
  return true;
}
