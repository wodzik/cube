/** The goals you typed in, per method and stage; the other stages go by the automatic goal (logic/insights). localStorage only. */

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

export function typedGoals(method: InsightMethod): GoalSplit {
  const goal = read()[method] ?? {};
  return Object.fromEntries(SPLIT_STAGES[method].filter((s) => Number.isFinite(goal[s.id]) && goal[s.id] > 0).map((s) => [s.id, goal[s.id]]));
}

/** Empty: all automatic again. */
export function saveTypedGoals(method: InsightMethod, goal: GoalSplit): void {
  const { [method]: _before, ...rest } = read();
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.keys(goal).length ? { ...rest, [method]: goal } : rest));
  } catch (err) {
    console.error("Split goal not saved", err); // storage full
  }
}
