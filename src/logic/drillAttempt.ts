/**
 * How a drilled attempt on a case went (Practice → Algorithms): which of the case's algorithms
 * gets the time, the time itself, the recognition where it was measured, and what is kept with
 * it. One answer for an attempt followed on the screen and one made on the cube ("Set up on
 * cube"); the page records it.
 */
import type { AlgorithmAttempt } from "../types/algorithm";
import { type CaseSetup, doneAfter, matchCase, pocketAttempt } from "./caseSetup";
import { PAUSE_MS } from "./caseReview";

export interface DrillOutcome {
  /** The algorithm that gets the time (index in the case's list); null: none of them — your own way, not recorded, neither a pass nor a miss. */
  used: number | null;
  /** From the algorithm's first move to the end. */
  executionMs: number;
  /** From the case shown to that first move — where it is measured: drilling weak cases, the case not known beforehand. */
  recognitionMs: number | null;
  /** The same, measured or not (an attempt on the cube shows it); null: turned before the case was shown. */
  lookedMs: number | null;
  hadErrors: boolean;
  /** What is kept with the algorithm's time; the page adds where and when. A recognition longer than a pause isn't one, and isn't kept. */
  kept: Pick<AlgorithmAttempt, "time" | "hadErrors" | "recognitionMs" | "hinted">;
}

interface Drill {
  /** Weak cases are drilled: recognition is measured, a hint is noted. */
  weakOn: boolean;
  /** When the case was shown; null: it was known before (moves held from the case before, the same case again). */
  shownAt: number | null;
  /** The moves were shown on request. */
  hinted: boolean;
}

function outcome(used: number | null, executionMs: number, recognitionMs: number | null, lookedMs: number | null, hadErrors: boolean, { weakOn, hinted }: Drill): DrillOutcome {
  const kept = {
    time: executionMs / 1000,
    hadErrors,
    ...(recognitionMs !== null && recognitionMs <= PAUSE_MS ? { recognitionMs } : {}),
    ...(weakOn && hinted ? { hinted: true } : {}),
  };
  return { used, executionMs, recognitionMs, lookedMs, hadErrors, kept };
}

/** An attempt followed on the screen: the drilled algorithm's, from its first turn. */
export function attemptOnScreen(drilled: number, hadErrors: boolean, startTime: number, endTime: number, drill: Drill): DrillOutcome {
  // Turned before it was shown (moves held from the case before): known, not recognised.
  const looked = drill.shownAt === null ? null : startTime - drill.shownAt;
  const recognitionMs = drill.weakOn && looked !== null && looked >= 0 ? Math.round(looked) : null;
  return outcome(drilled, endTime - startTime, recognitionMs, looked, hadErrors, drill);
}

export interface CubeAttempt {
  setup: CaseSetup;
  /** The case's algorithms, and which of them is drilled. */
  algs: readonly string[];
  drilled: number;
  /** A 2x2 case (an attempt that is none of its algorithms by the turns the cube reports is still taken for the drilled one, by its length). */
  pocket: boolean;
  /** The turns made, with their times. */
  moveLog: readonly { move: string; timestamp: number }[];
  endTime: number;
  /** When the case was on the cube, ready to be solved. */
  readyTime: number | null | undefined;
}

/** An attempt on the cube: whichever of the case's algorithms it was gets the time. */
export function attemptOnCube({ setup, algs, drilled, pocket, moveLog, endTime, readyTime }: CubeAttempt, drill: Drill): DrillOutcome {
  const log = moveLog.map((m) => m.move);
  const moves = log.slice(0, doneAfter(setup, log) ?? log.length);
  const match = matchCase(setup, algs, moves, drilled);
  // A 2x2's attempt that is none of the case's algorithms by the turns its cube reports: the drilled one's all the same — slipped where there were far more of them, another way where far fewer.
  const assumed = match.variantIndex === null && pocket ? pocketAttempt(algs[drilled], moves) : null;
  const used = assumed ? (assumed === "other" ? null : drilled) : match.variantIndex;
  const hadErrors = assumed ? assumed === "slipped" : match.hadErrors;
  // Up to the algorithm's first move: the AUF is part of recognising the case.
  const startedAt = moveLog[Math.min(match.auf, moves.length - 1)].timestamp;
  const looked = Math.max(0, Math.round(startedAt - (readyTime ?? startedAt)));
  return outcome(used, endTime - startedAt, drill.weakOn && drill.shownAt !== null ? looked : null, looked, hadErrors, drill);
}
