/**
 * The bookkeeping of a case drill (Drill Algorithms, Time Attack, the
 * Academy), outside React — hooks/useCaseDrill wires it to the session.
 *
 * The gap it closes: the reducer ignores moves while the phase is done or
 * idle, but a fast solver chains executions back to back, so the first moves
 * of the next case arrive before it's armed. They're held and replayed, with
 * their own timestamps, once it is — stopping at a completion, so a second
 * whole execution inside the gap waits for the case after.
 *
 * After a completion the drill moves on after a delay; arming another case
 * meanwhile (the selection changed) or a manual jump calls that off.
 *
 * And each attempt completes exactly once, told apart by its endTime: a
 * buffered replay can finish an attempt inside one batched render, so a flag
 * re-armed by a non-done phase would miss the second one.
 */

import type { Phase } from "../types/session";

export interface CaseDrill {
  /** True when the move was held (the session would drop it): don't submit it. */
  capture(move: string, timestamp: number, phase: Phase): boolean;
  /** Deliver held moves in order until `completes(deliveredSoFar)`; the rest stay held. */
  replay(deliver: (move: string, timestamp: number) => void, completes: (delivered: readonly string[]) => boolean): void;
  /** Drop held moves and a pending advance (a manual jump: they were aimed at another case). */
  clear(): void;
  /** A case was just armed: a pending advance is called off (it was meant for the case before). */
  armed(): void;
  /** Move on `ms` from now (replacing a pending advance). */
  advanceAfter(ms: number, advance: () => void): void;
  /** True the first time it's called for a done, timed attempt. */
  completed(phase: Phase, startTime: number | null, endTime: number | null): boolean;
}

export interface Clock {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

const realClock: Clock = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createCaseDrill(clock: Clock = realClock): CaseDrill {
  let held: Array<{ move: string; timestamp: number }> = [];
  let lastEnd: number | null = null;
  let pending: unknown = null;
  const cancelAdvance = () => {
    if (pending !== null) clock.clearTimeout(pending);
    pending = null;
  };
  return {
    capture(move, timestamp, phase) {
      if (phase !== "done" && phase !== "idle") return false;
      held.push({ move, timestamp });
      return true;
    },
    replay(deliver, completes) {
      const queue = held;
      held = [];
      const delivered: string[] = [];
      for (let i = 0; i < queue.length; i++) {
        deliver(queue[i].move, queue[i].timestamp);
        delivered.push(queue[i].move);
        if (completes(delivered)) {
          // Moves captured during delivery went to the fresh `held`: after the tail.
          held = [...queue.slice(i + 1), ...held];
          return;
        }
      }
    },
    clear() {
      held = [];
      cancelAdvance();
    },
    armed() {
      cancelAdvance();
    },
    advanceAfter(ms, advance) {
      cancelAdvance();
      pending = clock.setTimeout(() => {
        pending = null;
        advance();
      }, ms);
    },
    completed(phase, startTime, endTime) {
      if (phase !== "done" || startTime === null || endTime === null || endTime === lastEnd) return false;
      lastEnd = endTime;
      return true;
    },
  };
}
