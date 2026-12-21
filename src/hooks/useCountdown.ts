/**
 * A countdown in whole seconds (rounded up: 14.2 s left reads 15), changing once a second — not
 * per frame, so the page holding it re-renders 15 times over a 15 s inspection, not ~900.
 * Everything shown from it (the number, the WCA colour zones at 8/3/0, the beeps at 7 and 3)
 * changes only at whole seconds: for a whole k, `left ≤ k` exactly when `ceil(left) ≤ k`.
 */

import { useEffect, useState } from "react";

/** Whole seconds left (rounded up; ≤ 0 overtime) at `now`, and the ms until that changes. */
export function countdownAt(startMs: number, seconds: number, now: number): { left: number; changesInMs: number } {
  const leftMs = seconds * 1000 - (now - startMs);
  const left = Math.ceil(leftMs / 1000);
  return { left, changesInMs: leftMs - (left - 1) * 1000 };
}

/** Whole seconds left of a countdown of `seconds` from `startMs` (performance.now()); `seconds` while not started. */
export function useCountdown(startMs: number | null, seconds: number): number {
  // Kept with the countdown it belongs to: a new one's first render shows its own value, not the last one's.
  const [tick, setTick] = useState<{ startMs: number | null; left: number }>({ startMs: null, left: seconds });
  useEffect(() => {
    if (startMs === null) return;
    let timer = 0;
    const update = () => {
      const c = countdownAt(startMs, seconds, performance.now());
      setTick({ startMs, left: c.left });
      timer = window.setTimeout(update, c.changesInMs + 1);
    };
    update();
    return () => clearTimeout(timer);
  }, [startMs, seconds]);
  if (startMs === null) return seconds;
  return tick.startMs === startMs ? tick.left : countdownAt(startMs, seconds, performance.now()).left;
}
