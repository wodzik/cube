/**
 * How a group's algorithms are costed (logic/algCost). Asked of the group
 * itself and not of its id: a copy of a 2x2 or blind set is still one, under
 * whatever name. Only the built-in last-layer sets leave an AUF out — nothing
 * says that a set of the user's is of the whole last layer.
 */

import type { CostRule } from "../logic/algCost";
import { listGroups } from "./algGroupRegistry";

const LAST_LAYER = new Set(["oll", "pll", "coll", "zbll", "cmll", "anti-pll", "edges-of-the-last-layer"]);

export function costRuleOf(groupId: string): CostRule {
  const group = listGroups().find((g) => g.id === groupId);
  if (!group || group.category === "2x2" || group.category === "Blind") return "none";
  return group.isBuiltIn && LAST_LAYER.has(group.id) ? "last-layer" : "whole";
}
