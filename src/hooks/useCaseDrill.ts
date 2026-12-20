/**
 * A case drill on the session: arm a case, feed it the cube's moves (holding
 * the ones that arrive before the next case is armed — logic/caseDrill),
 * report each finished attempt once, and move on after a delay. Used by
 * Drill Algorithms, Time Attack and the Academy; each page says what a case
 * is, what to record and what comes next.
 */

import { useEffect, useRef } from "react";
import { useSession } from "../state/sessionContext";
import { createCaseDrill } from "../logic/caseDrill";
import type { Orientation } from "../types/cube";
import type { SessionState } from "../types/session";

export interface DrillCase {
  /** The algorithm the attempt is tracked against. */
  alg: string;
  /** Where the cube's frame is when the case starts (Roux centre tracking); default identity. */
  orientation?: Orientation;
  /** Shown on the cube before the attempt: the case's scrambled state. */
  setup: string;
}

export interface DrillView {
  reset: () => void;
  setSetupAlgorithm: (setup: string, alg?: string) => void;
  addMove: (move: string) => void;
}

export interface CaseDrillOptions {
  view: DrillView;
  /** Changes whenever a case must be armed (another case, or another round of the same one). */
  armKey: string;
  /** The case to arm now; null when there's none. Called on every armKey change. */
  arm: () => DrillCase | null;
  /** Mirror the cube's moves on the view (false when the page animates the view itself). Default true. */
  mirrorMoves?: boolean;
  /** Once per finished attempt. */
  onComplete: (attempt: { timeMs: number; state: SessionState }) => void;
  /** After a completion, this many ms later: `onAdvance` (cancelled by `clear`). Omit for no advance. */
  advanceAfterMs?: number;
  onAdvance?: () => void;
}

export interface CaseDrillHandle {
  /** The cube's moves: hand every one to this. */
  onMove: (move: string, timestamp: number) => void;
  /** A manual jump (another case, group or folder): drop held moves and a pending advance. */
  clear: () => void;
}

export function useCaseDrill(options: CaseDrillOptions): CaseDrillHandle {
  const { state, submitCubeMove, setTarget, targetProgress, reset } = useSession();
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const drill = useRef(createCaseDrill()).current;
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelAdvance = () => {
    if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };
  useEffect(() => cancelAdvance, []);

  // Arm the case, then replay what arrived early (stopping if it completes it).
  useEffect(() => {
    const { arm, view, mirrorMoves = true } = optionsRef.current;
    const c = arm();
    if (!c) return;
    reset();
    setTarget(c.alg, c.orientation);
    view.reset();
    if (c.setup) view.setSetupAlgorithm(c.setup, "");
    drill.replay(
      (move, timestamp) => {
        submitCubeMove(move, timestamp);
        if (mirrorMoves) view.addMove(move);
      },
      (delivered) => targetProgress(delivered)?.complete ?? false,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.armKey]);

  useEffect(() => {
    if (!drill.completed(state.phase, state.startTime, state.endTime)) return;
    const { onComplete, advanceAfterMs } = optionsRef.current;
    onComplete({ timeMs: state.endTime! - state.startTime!, state });
    if (advanceAfterMs === undefined) return;
    cancelAdvance();
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      optionsRef.current.onAdvance?.();
    }, advanceAfterMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.startTime, state.endTime]);

  const handle = useRef<CaseDrillHandle | null>(null);
  if (!handle.current) {
    handle.current = {
      onMove: (move, timestamp) => {
        if (drill.capture(move, timestamp, phaseRef.current)) return;
        submitCubeMove(move, timestamp);
        if (optionsRef.current.mirrorMoves ?? true) optionsRef.current.view.addMove(move);
      },
      clear: () => {
        drill.clear();
        cancelAdvance();
      },
    };
  }
  return handle.current;
}
