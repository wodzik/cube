/**
 * How a step's turns stand against the shortest way (Practice → Steps):
 * optimal, over, or far over — so many more that it wasn't that solution done
 * a little long, but another way altogether.
 */

export type StepVerdict = "optimal" | "over" | "far-over";

/**
 * Steps solved by a method (pairs put in one after another, a 2x2 by layer and
 * last layer): a right solution is many turns over the shortest there, so
 * "far" starts later.
 */
const BY_METHOD = new Set(["f2l", "2x2-solve"]);

/**
 * Far over: half as many turns again as the shortest, and never fewer than
 * four more (one detour on a short cross isn't "far"); for a step solved by a
 * method, three quarters as many again and never fewer than six.
 */
export function stepVerdict(overhead: number, optimalLength: number, type?: string): StepVerdict {
  if (overhead <= 0) return "optimal";
  const far = type !== undefined && BY_METHOD.has(type) ? Math.max(6, Math.ceil(optimalLength * 0.75)) : Math.max(4, Math.ceil(optimalLength / 2));
  return overhead >= far ? "far-over" : "over";
}

/** The verdict's colours: the text alone, and as a badge. */
export const VERDICT_TEXT: Record<StepVerdict, string> = { optimal: "text-emerald-400", over: "text-amber-300", "far-over": "text-red-300" };
export const VERDICT_BADGE: Record<StepVerdict, string> = {
  optimal: "bg-emerald-500/15 text-emerald-300",
  over: "bg-amber-500/15 text-amber-300",
  "far-over": "bg-red-500/15 text-red-300",
};
