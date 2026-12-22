/**
 * Hand times (GLOSSARY): what a solve's time has besides turning and
 * recognising — the **pickup** (timer started → first turn) and the
 * **put-down** (last turn → timer stopped). Only where the timer is worked by
 * hand (Space, a Bluetooth timer) next to a connected cube; a solve timed by
 * the cube starts with its first turn and ends with its last. The
 * **inspection** before it isn't part of the time: recorded on the solve.
 *
 * Read off the record, so solves of any age have them. PURE FUNCTIONS.
 */

import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "./stageDetection/types";
import { type StageTiming, computeStageTimings } from "./stageDetection/stageTiming";

/** Longer between the scramble and the start: a break, not an inspection — not recorded. */
export const MAX_INSPECTION_MS = 60_000;

/** The inspection to record: from the cube scrambled to the timer started. Undefined: unknown, or a break. */
export function inspectionMsOf(readyTime: number | null, startTime: number | null): number | undefined {
  if (readyTime === null || startTime === null) return undefined;
  const ms = Math.round(startTime - readyTime);
  return ms >= 0 && ms <= MAX_INSPECTION_MS ? ms : undefined;
}

export interface HandTimes {
  /** Null: the solve has none (timed by the cube, or no turns recorded). */
  pickupMs: number | null;
  putDownMs: number | null;
}

type Timed = Pick<SolveRecord, "startMethod" | "stopMethod" | "moves" | "timeMs" | "isDNF">;

const byHand = (method: string) => method === "spacebar" || method === "timer-device";

export function handTimes(record: Timed): HandTimes {
  const first = record.moves[0];
  const last = record.moves[record.moves.length - 1];
  return {
    pickupMs: first && byHand(record.startMethod) ? Math.max(0, first.relativeMs) : null,
    // A solve given up wasn't put down: its time ran until it was saved.
    putDownMs: last && byHand(record.stopMethod) && !record.isDNF ? Math.max(0, record.timeMs - last.relativeMs) : null,
  };
}

/** The solve's time from the first turn to the last: without the hand times, and without the wait before a solve was given up. */
export function turningMs(record: Timed): number {
  const last = record.moves[record.moves.length - 1];
  return last ? Math.max(0, last.relativeMs - (handTimes(record).pickupMs ?? 0)) : record.timeMs;
}

/** A solve's stages timed, the pickup left out of the first one. */
export const stageTimingsOf = (record: Timed, stages: readonly string[], boundaries: readonly StageBoundary[]): StageTiming[] =>
  computeStageTimings(stages, boundaries, record.moves, handTimes(record).pickupMs ?? 0);
