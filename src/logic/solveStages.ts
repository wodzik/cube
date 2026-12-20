/**
 * A solve's stages: the stage boundaries of every method (CFOP, LBL, Roux)
 * from its scramble and moves, the detection versions they were computed
 * with, and the one rule for when a stored solve's stages are stale.
 *
 * Saving a solve (SolvePage), showing one (SolveAnalysis) and healing stored
 * ones in the background (services/stageHeal) all go through here, so a saved
 * record and its analysis can't disagree. The detection itself is cubecore's
 * MethodTracker (ADR 1).
 */

import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "./stageDetection/types";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";
import { computeStageBoundaries, startStateOf, type TimedMove } from "./stageDetection/methodTracker";
import { cfopStageDetector } from "./stageDetection/cfopStages";
import { lblStageDetector } from "./stageDetection/lblStages";
import { ROUX_DETAIL_VERSION, rouxStageDetector } from "./stageDetection/rouxStages";

export type SolveStages = Required<Pick<SolveRecord, "cfop" | "lbl" | "roux" | "rouxDetailVersion" | "stagesVersion">>;

/** Every method's boundaries for `moves` turned from `scramble`'s state, stamped with the current versions. */
export function stagesOf(scramble: string, moves: readonly TimedMove[]): SolveStages {
  const start = startStateOf(scramble);
  const timed = moves.map((m) => ({ move: m.move, relativeMs: m.relativeMs }));
  return {
    cfop: computeStageBoundaries(cfopStageDetector, timed, start),
    lbl: computeStageBoundaries(lblStageDetector, timed, start),
    roux: computeStageBoundaries(rouxStageDetector, timed, start),
    rouxDetailVersion: ROUX_DETAIL_VERSION,
    stagesVersion: STAGES_VERSION,
  };
}

/**
 * Whether a stored solve's stages were computed by an older detection.
 *
 * Besides the version stamp: records from before a field existed (no `lbl`,
 * a cross without its colour) and an older Roux detail encoding — that one is
 * versioned because older details look real and can't be told apart by shape.
 * A solve without moves has nothing to recompute: current once stamped.
 */
export function isStale(record: SolveRecord): boolean {
  if (record.stagesVersion !== STAGES_VERSION) return true;
  if (record.moves.length === 0) return false;
  // Typed as always present, but missing on records saved before LBL was tracked.
  const lbl = record.lbl as StageBoundary[] | undefined;
  return lbl === undefined || crossLacksColour(record.cfop) || crossLacksColour(lbl) || record.rouxDetailVersion !== ROUX_DETAIL_VERSION;
}

/** What to patch onto a stored solve to bring its stages up to date. Without moves: only the stamp. */
export function healedStages(record: SolveRecord): Partial<SolveStages> & Pick<SolveStages, "stagesVersion"> {
  if (record.moves.length === 0) return { stagesVersion: STAGES_VERSION };
  return stagesOf(record.scramble, record.moves);
}

function crossLacksColour(boundaries: readonly StageBoundary[] | undefined): boolean {
  const cross = boundaries?.find((b) => b.stage === "cross");
  return cross !== undefined && cross.detail === undefined;
}
