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
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (startMs === null) {
      setLeft(seconds);
      return;
    }
    let timer = 0;
    const tick = () => {
      const c = countdownAt(startMs, seconds, performance.now());
      setLeft(c.left);
      timer = window.setTimeout(tick, c.changesInMs + 1);
    };
    tick();
    return () => clearTimeout(timer);
  }, [startMs, seconds]);
  return startMs === null ? seconds : left;
}
