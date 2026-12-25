/**
 * How a step's turns stand against the shortest way (Practice → Steps):
 * optimal, over, or far over — so many more that it wasn't that solution done
 * a little long, but another way altogether.
 */

export type StepVerdict = "optimal" | "over" | "far-over";

/** Far over: half as many turns again as the shortest, and never fewer than four more (one detour on a short cross isn't "far"). */
export function stepVerdict(overhead: number, optimalLength: number): StepVerdict {
  if (overhead <= 0) return "optimal";
  return overhead >= Math.max(4, Math.ceil(optimalLength / 2)) ? "far-over" : "over";
}

/** The verdict's colours: the text alone, and as a badge. */
export const VERDICT_TEXT: Record<StepVerdict, string> = { optimal: "text-emerald-400", over: "text-amber-300", "far-over": "text-red-300" };
export const VERDICT_BADGE: Record<StepVerdict, string> = {
  optimal: "bg-emerald-500/15 text-emerald-300",
  over: "bg-amber-500/15 text-amber-300",
  "far-over": "bg-red-500/15 text-red-300",
};
