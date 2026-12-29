/**
 * An algorithm's execution cost (GLOSSARY: Execution cost) as the app shows
 * it: for the turning hand, with an AUF left out where the set is of the whole
 * last layer, by the user's own weights where they set some. Worked out when
 * asked for and remembered — nothing is stored with the algorithms (ADR 16).
 */

import { EXECUTION_WEIGHTS, type ExecutionWeights, executionCost } from "@wodzik/cubecore/core";

export type TurningHand = "right" | "left";

/**
 * How a set's algorithms are costed: "last-layer" — a set of the whole last
 * layer, where a U at either end is an AUF and not the algorithm's;
 * "whole" — every turn counts (an F2L pair, a last slot, a set of the
 * user's); "none" — no cost to give (the blind ones).
 */
export type CostRule = "last-layer" | "whole" | "none";

export type CostWeights = ExecutionWeights;
/** The model's own weights (a flick is 1). */
export const DEFAULT_COST_WEIGHTS: Readonly<CostWeights> = EXECUTION_WEIGHTS;

const known = new Map<string, number | null>();
const REMEMBERED = 20_000;
/** The user's own weights, over the model's (Settings → Algorithms → Advanced; hooks/useCostWeights keeps them). */
let weights: Partial<CostWeights> = {};

/** Other weights from here on: every cost is worked out anew. */
export function setCostWeights(own: Partial<CostWeights>): void {
  weights = { ...own };
  known.clear();
}

/** The cost of an algorithm of a set costed this way, or null where there's none to give. */
export function algCost(alg: string, rule: CostRule, hand: TurningHand): number | null {
  if (rule === "none") return null;
  const key = `${hand}|${rule}|${alg}`;
  let cost = known.get(key);
  if (cost === undefined) {
    cost = executionCost(alg, { hand, weights, countAuf: rule === "whole" });
    // (The sets' algorithms are a few thousand; the solver's lines in a long session are without end.)
    if (known.size >= REMEMBERED) known.clear();
    known.set(key, cost);
  }
  return cost;
}

/**
 * A case's algorithms, easiest to turn first: the default stays on top (the
 * cost never chooses for the user), those without a cost go last, shortest
 * first. Ties keep the order they came in.
 */
export function byCost<T extends { alg: string; isDefault?: boolean }>(variants: readonly T[], rule: CostRule, hand: TurningHand): T[] {
  // (The default as the app has it: the one marked, else the first.)
  const chosen = variants.find((v) => v.isDefault) ?? variants[0];
  const rank = (v: T): [number, number, number] => {
    const cost = algCost(v.alg, rule, hand);
    return [v === chosen ? 0 : 1, cost === null ? 1 : 0, cost ?? v.alg.trim().split(/\s+/).length];
  };
  return variants
    .map((v, i) => ({ v, i, r: rank(v) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.i - b.i)
    .map((x) => x.v);
}

/** As shown: one decimal, "—" where there's none. */
/** An algorithm is easier than another from this much less cost — a tenth: under it, two ways turn as easily (the cost is one model's opinion). */
export const EASIER_BY = 0.1;
export const isEasier = (cost: number, than: number): boolean => cost <= than * (1 - EASIER_BY);

export const formatCost = (cost: number | null): string => (cost === null ? "—" : cost.toFixed(1));
