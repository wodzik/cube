/**
 * Whether a cube-timed solve's move times can be trusted. A page in the background (phone
 * screen locked, app switched) may be suspended: the browser holds the cube's notifications and
 * delivers them in one burst on return. A cube without its own clock then gives the burst's
 * arrival times — a 90 s solve timed as 0.15 s — and so did a cube with a clock when the burst
 * outran cubecore's ClockSync window (fixed in cubecore 0.1.14). A page that isn't suspended
 * (desktop tabs) keeps delivering them as they come, and its times are right.
 *
 * So the evidence is in the times themselves: a burst — moves faster than any hand — among the
 * moves timed from the page going hidden until `BURST_MS` after it's visible again. The interval
 * may still be open (the held moves can be handled before `visibilitychange` is), and burst moves
 * can be timed a little before its end. Faster than any hand, either of:
 * - 4 moves within 30 ms (100 TPS): a burst handled as fast as it comes;
 * - 10 moves within 200 ms (45 TPS): a slow phone rendering each move (~10–20 ms a move).
 * A fast trigger (4 moves at 15–20 TPS, ~150–200 ms) is neither.
 */

/** A stretch the page was hidden, on the page clock (performance.now()); `to` null: still hidden. */
export interface HiddenInterval {
  from: number;
  to: number | null;
}

/** How long after the page is visible again its held notifications are still arriving. */
export const BURST_MS = 1500;
/** [moves, within ms]: each one faster than a hand can turn. */
const BURSTS: readonly (readonly [number, number])[] = [
  [4, 30],
  [10, 200],
];

/** False when the solve's move times (page clock, in order) show a held-back burst after a hidden stretch. */
export function cubeTimesTrusted(moveTimes: readonly number[], hidden: readonly HiddenInterval[]): boolean {
  for (const h of hidden) {
    const until = h.to === null ? Infinity : h.to + BURST_MS;
    for (const [moves, withinMs] of BURSTS) {
      for (let i = 0; i + moves - 1 < moveTimes.length; i++) {
        const t = moveTimes[i];
        if (t >= h.from && t <= until && moveTimes[i + moves - 1] - t < withinMs) return false;
      }
    }
  }
  return true;
}
