/**
 * An algorithm's execution cost (GLOSSARY: Execution cost) as the app shows
 * it: for the turning hand, with an AUF left out where the set is of the whole
 * last layer. Worked out when asked for and remembered — nothing is stored
 * with the algorithms (ADR 16).
 */

import { executionCost } from "@wodzik/cubecore/core";

export type TurningHand = "right" | "left";

/** Sets of the whole last layer: a U at either end of their algorithms is an AUF, not the algorithm's. */
const LAST_LAYER = new Set(["oll", "pll", "coll", "zbll", "cmll", "anti-pll", "edges-of-the-last-layer"]);

/** Sets the model can't turn: another puzzle's, and the blind ones (turned slowly, to be sure). */
const costed = (group: string): boolean => !group.startsWith("2x2-") && !group.startsWith("blind-");

const known = new Map<string, number | null>();

/** The cost of an algorithm of this set, or null where there's none to give. */
export function algCost(alg: string, group: string, hand: TurningHand): number | null {
  if (!costed(group)) return null;
  const countAuf = !LAST_LAYER.has(group);
  const key = `${hand}${countAuf ? "+" : "-"}${alg}`;
  let cost = known.get(key);
  if (cost === undefined) {
    cost = executionCost(alg, { hand, countAuf });
    known.set(key, cost);
  }
  return cost;
}

/**
 * A case's algorithms, easiest to turn first: the default stays on top (the
 * cost never chooses for the user), those without a cost go last, shortest
 * first. Ties keep the order they came in.
 */
export function byCost<T extends { alg: string; isDefault?: boolean }>(variants: readonly T[], group: string, hand: TurningHand): T[] {
  const rank = (v: T): [number, number, number] => {
    const cost = algCost(v.alg, group, hand);
    return [v.isDefault ? 0 : 1, cost === null ? 1 : 0, cost ?? v.alg.trim().split(/\s+/).length];
  };
  return variants
    .map((v, i) => ({ v, i, r: rank(v) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.i - b.i)
    .map((x) => x.v);
}

/** As shown: one decimal, "—" where there's none. */
export const formatCost = (cost: number | null): string => (cost === null ? "—" : cost.toFixed(1));
