/** The goal splits you set by hand, per method; none: the automatic one (logic/insights). localStorage only. */

import { type GoalSplit, type InsightMethod, SPLIT_STAGES } from "../logic/insights";

const KEY = "nact_split_goals";

function read(): Partial<Record<InsightMethod, GoalSplit>> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function splitGoal(method: InsightMethod): GoalSplit | null {
  const goal = read()[method];
  return goal && SPLIT_STAGES[method].every((s) => Number.isFinite(goal[s.id]) && goal[s.id] > 0) ? goal : null;
}

/** Null: back to the automatic goal. */
export function saveSplitGoal(method: InsightMethod, goal: GoalSplit | null): void {
  const { [method]: _before, ...rest } = read();
  try {
    localStorage.setItem(KEY, JSON.stringify(goal ? { ...rest, [method]: goal } : rest));
  } catch (err) {
    console.error("Split goal not saved", err); // storage full
  }
}
