/**
 * How a step's turns stand against the shortest way (Practice → Steps):
 * optimal, over, or far over — so many more that it wasn't that solution done
 * a little long, but another way altogether.
 */

import type { TrainerType } from "../types/trainer";

export type StepVerdict = "optimal" | "over" | "far-over";

/**
 * Steps solved by a method, where a right solution is many turns over the
 * shortest and "far" starts later: [at least this many over, this share of the
 * shortest]. Pairs put in one after another; a 2x2 by layer and last layer
 * (some twenty turns against a shortest of six to eleven).
 */
const BY_METHOD: Partial<Record<TrainerType, readonly [atLeast: number, share: number]>> = { f2l: [6, 0.75], "2x2-solve": [12, 2] };

/**
 * Far over: half as many turns again as the shortest, and never fewer than
 * four more (one detour on a short cross isn't "far"); later for a step solved
 * by a method.
 */
export function stepVerdict(overhead: number, optimalLength: number, type?: TrainerType): StepVerdict {
  if (overhead <= 0) return "optimal";
  const [atLeast, share] = (type && BY_METHOD[type]) ?? [4, 0.5];
  return overhead >= Math.max(atLeast, Math.ceil(optimalLength * share)) ? "far-over" : "over";
}

/** The verdict's colours: the text alone, and as a badge. */
export const VERDICT_TEXT: Record<StepVerdict, string> = { optimal: "text-emerald-400", over: "text-amber-300", "far-over": "text-red-300" };
export const VERDICT_BADGE: Record<StepVerdict, string> = {
  optimal: "bg-emerald-500/15 text-emerald-300",
  over: "bg-amber-500/15 text-amber-300",
  "far-over": "bg-red-500/15 text-red-300",
};
