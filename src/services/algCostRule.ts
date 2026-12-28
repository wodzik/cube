/**
 * How a group's algorithms are costed (logic/algCost). Asked of the group
 * itself and not of its id: a copy of a blind set is still one, under
 * whatever name. Only the built-in last-layer sets — a 2x2's five among them
 * (the 3x3's model and weights: the turns and grips are the same, though
 * nothing was measured on a 2x2) — leave an AUF out: nothing says that a
 * set of the user's is of the whole last layer.
 */

import { POCKET_SETS } from "../logic/pocketSets";
import type { CostRule } from "../logic/algCost";
import { listGroups } from "./algGroupRegistry";

const LAST_LAYER = new Set(["oll", "pll", "coll", "zbll", "cmll", "anti-pll", "edges-of-the-last-layer"]);
/** The 2x2's sets: each is done after a turn of the top that the position asks for, and but for a last one. */
const POCKET_LAST = new Set<string>(POCKET_SETS.map((s) => s.id));

export function costRuleOf(groupId: string): CostRule {
  const group = listGroups().find((g) => g.id === groupId);
  if (!group || group.category === "Blind") return "none";
  return group.isBuiltIn && (LAST_LAYER.has(group.id) || POCKET_LAST.has(group.id)) ? "last-layer" : "whole";
}
