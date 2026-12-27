/**
 * The user's own weights for the execution cost (GLOSSARY: Execution cost) —
 * Settings → Algorithms → Advanced. Only the ones changed are kept; the rest
 * are the model's. Nothing else is stored: every cost is worked out anew
 * (ADR 16), so a change shows at once.
 */

import { useEffect, useState } from "react";
import { type CostWeights, DEFAULT_COST_WEIGHTS, setCostWeights } from "../logic/algCost";

const KEY = "nact_cost_weights";
const EVENT = "nact-cost-weights";

/** The weights the user can set: the model has two more (how a grip is unsettled, a turn in another's way) that say little to anyone and stay its own. */
export const OWN_COST_WEIGHTS = ["wrist", "offHand", "push", "ring", "double", "slice", "wide", "back", "overwork", "regrip", "rotation", "trigger", "twoGen"] as const satisfies readonly (keyof CostWeights)[];
/** No weight is worth more: a slip of the finger (150 for 1.5) would bury every other number. */
export const MAX_COST_WEIGHT = 20;

/** What is kept, with anything that isn't one of those weights left out. */
export function readCostWeights(): Partial<CostWeights> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Partial<CostWeights> = {};
    for (const k of OWN_COST_WEIGHTS) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= MAX_COST_WEIGHT && x !== DEFAULT_COST_WEIGHTS[k]) out[k] = x;
    }
    return out;
  } catch {
    return {};
  }
}

/** The weights in use: what the costing has, whether or not storage took them. */
let own: Partial<CostWeights> = {};

function use(next: Partial<CostWeights>): void {
  own = next;
  setCostWeights(next);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The kept weights into the costing (at start). */
export function loadCostWeights(): void {
  use(readCostWeights());
}

/** `next`: the weights that differ from the model's (none: back to the model's). */
export function saveCostWeights(next: Partial<CostWeights>): void {
  try {
    if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // not kept: they hold for this visit
  }
  use(next);
}

// Another tab changed them (or cleared everything): this one's costs follow, whatever page it is on.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === KEY) loadCostWeights();
  });

/** The user's own weights; whoever shows a cost reads this, to show it anew when they change. */
export function useCostWeights(): Partial<CostWeights> {
  const [mine, setMine] = useState(own);
  useEffect(() => {
    const sync = () => setMine(own);
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return mine;
}
