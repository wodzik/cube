/**
 * Whether a solve's cube-timed start/end (the first move's time, the solving move's time) can be
 * trusted. A cube without its own clock gives only the time each notification ARRIVED; while the
 * tab is in the background (screen locked, app switched) the browser holds them and delivers them
 * in one burst on return, so a solve made then is timed as the burst: a 90 s solve as 0.15 s. A
 * cube with a clock maps its own move times onto the page's (cubecore ClockSync).
 */

/** A stretch the page was hidden, on the page clock (performance.now()); `to` null: still hidden. */
export interface HiddenInterval {
  from: number;
  to: number | null;
}

/** How long after the page is visible again its held notifications are still arriving. */
export const BURST_MS = 1500;

/**
 * False when the page was hidden during the solve, or came back just before its first move
 * arrived (that move is then part of the burst, made while hidden). Times in ms, page clock.
 */
export function cubeTimesTrusted({ start, end, hidden, cubeClock }: { start: number; end: number; hidden: readonly HiddenInterval[]; cubeClock: boolean }): boolean {
  if (cubeClock) return true;
  return !hidden.some((h) => h.from < end && (h.to === null || h.to + BURST_MS > start));
}
