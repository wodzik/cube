/**
 * Stored solves' stage boundaries recomputed with the current stage
 * detection (STAGES_VERSION — cubecore's MethodTracker) — in the background
 * after start, a few at a time, so case stats (OLL / PLL counts and times)
 * and the solve lists agree with what a solve's analysis shows, without
 * opening each one.
 */

import { healedStages, isStale, type SolveStages } from "../logic/solveStages";
import { getSolves, patchSolves } from "./solveStore";

const pause = () => new Promise((r) => setTimeout(r, 0));

/** Recompute every solve with stale stages (logic/solveStages); returns how many were recomputed. */
export async function healStageBoundaries(): Promise<number> {
  const stale = getSolves().filter(isStale);
  if (stale.length === 0) return 0;
  const patches = new Map<string, Partial<SolveStages>>();
  let recomputed = 0;
  for (const [i, s] of stale.entries()) {
    patches.set(s.id, healedStages(s));
    if (s.moves.length === 0) continue;
    recomputed++;
    // Don't hold the page up: a breather after every solve.
    if (i % 2 === 1) await pause();
  }
  patchSolves(patches);
  return recomputed;
}
