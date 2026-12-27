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

/** What is kept, with anything that isn't a weight left out. */
export function readCostWeights(): Partial<CostWeights> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Partial<CostWeights> = {};
    for (const k of Object.keys(DEFAULT_COST_WEIGHTS) as (keyof CostWeights)[]) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 20 && x !== DEFAULT_COST_WEIGHTS[k]) out[k] = x;
    }
    return out;
  } catch {
    return {};
  }
}

/** The kept weights into the costing (at start, and when another tab changed them). */
export function loadCostWeights(): void {
  setCostWeights(readCostWeights());
}

/** `own`: the weights that differ from the model's (none: back to the model's). */
export function saveCostWeights(own: Partial<CostWeights>): void {
  try {
    if (Object.keys(own).length) localStorage.setItem(KEY, JSON.stringify(own));
    else localStorage.removeItem(KEY);
  } catch {
    // not kept: they hold for this visit
  }
  setCostWeights(own);
  window.dispatchEvent(new Event(EVENT));
}

/** The user's own weights; whoever shows a cost reads this, to show it anew when they change. */
export function useCostWeights(): Partial<CostWeights> {
  const [own, setOwn] = useState(readCostWeights);
  useEffect(() => {
    const here = () => setOwn(readCostWeights());
    const elsewhere = () => {
      loadCostWeights();
      here();
    };
    window.addEventListener(EVENT, here);
    window.addEventListener("storage", elsewhere);
    return () => {
      window.removeEventListener(EVENT, here);
      window.removeEventListener("storage", elsewhere);
    };
  }, []);
  return own;
}
