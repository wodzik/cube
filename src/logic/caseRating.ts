/**
 * How good each case of a list is against the user's own best ones: a goal
 * time per case, and a rating (goal / the case's recent time).
 *
 * A case's results come from solves and drills together, the latest 12.
 * The goal is made of the user's own pace: the time per turn and the
 * recognition of their best quarter of cases, for this case's algorithm
 * length, plus GOAL_SLACK. The slack is measured, not guessed: over 661 real
 * solves the bare best quarter was met by 3% of the results of the ten
 * weakest cases (three in a row: never), with 20% by 21% (OLL) – 38% (PLL).
 */

import { parseAlg } from "@wodzik/cubecore/core";
import type { AlgorithmCase } from "../types/algorithm";
import { getDefaultVariant } from "./algGroupConfig";
import { attemptsForSource } from "./statistics";

export interface CaseResult {
  /** When (epoch ms); 0: not known (drills before attempts were dated) — taken as oldest. */
  at: number;
  executionMs: number;
  /** Unset: not measured. */
  recognitionMs?: number;
}

export interface CaseGoal {
  executionMs: number;
  /** Null: too few cases with a measured recognition to tell. */
  recognitionMs: number | null;
}

export interface CaseRating {
  /** Goal / recent time: 1 = at the goal, lower = slower. Null: too few results, or no goal. */
  score: number | null;
  recognition: number | null;
  execution: number | null;
  results: number;
  /** Null: too few rated cases in the list to tell a best quarter. */
  goal: CaseGoal | null;
}

export const RECENT_RESULTS = 12;
export const MIN_RESULTS = 3;
/** Fewer rated cases than this have no best quarter to speak of. */
export const MIN_CASES = 4;
export const GOAL_SLACK = 1.2;

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
}
const bestQuarter = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * 0.25)];

/** An algorithm's turns (rotations and parentheses aside). */
export function turnsOf(alg: string): number {
  let n = turns.get(alg);
  if (n === undefined) turns.set(alg, (n = countTurns(alg)));
  return n;
}
const turns = new Map<string, number>();
function countTurns(alg: string): number {
  try {
    return parseAlg(alg).filter((m) => !/^[xyz]/.test(m.family)).length;
  } catch {
    // not readable: its words
  }
  return alg
    .replace(/[()]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t && !/^[xyz]/.test(t)).length;
}

/** A case's drill attempts as results (any of its algorithms, their times as over the default one's turns; ones done with the moves shown on request left out). */
export function drillResults(c: AlgorithmCase): CaseResult[] {
  const own = Math.max(1, turnsOf(getDefaultVariant(c)?.alg ?? ""));
  return c.algList.flatMap((v) => {
    if (!v.times.length) return [];
    const scale = own / Math.max(1, turnsOf(v.alg));
    return attemptsForSource(v.times, "training")
      .filter((a) => !a.hinted)
      .map((a) => ({ at: a.at ?? 0, executionMs: a.time * 1000 * scale, ...(a.recognitionMs !== undefined ? { recognitionMs: a.recognitionMs } : {}) }));
  });
}

/** Every case's rating, by name. `solved`: the case's results in solves. */
export function rateCases(cases: readonly AlgorithmCase[], solved: (caseName: string) => readonly CaseResult[]): Map<string, CaseRating> {
  const rows = cases.map((c) => {
    // A stable sort: undated attempts keep their order, before every dated one.
    const recent = [...drillResults(c), ...solved(c.name)].sort((a, b) => a.at - b.at).slice(-RECENT_RESULTS);
    const recognitions = recent.map((r) => r.recognitionMs).filter((x): x is number => x !== undefined);
    return {
      name: c.name,
      turns: Math.max(1, turnsOf(getDefaultVariant(c)?.alg ?? "")),
      results: recent.length,
      executionMs: recent.length >= MIN_RESULTS ? median(recent.map((r) => r.executionMs)) : null,
      recognitionMs: recognitions.length >= MIN_RESULTS ? median(recognitions) : null,
    };
  });
  const paces = rows.flatMap((r) => (r.executionMs === null ? [] : [r.executionMs / r.turns]));
  const recognitions = rows.flatMap((r) => (r.recognitionMs === null ? [] : [r.recognitionMs]));
  const pace = paces.length >= MIN_CASES ? bestQuarter(paces) * GOAL_SLACK : null;
  const recognitionGoal = recognitions.length >= MIN_CASES ? bestQuarter(recognitions) * GOAL_SLACK : null;

  return new Map(
    rows.map((r): [string, CaseRating] => {
      const goal = pace === null ? null : { executionMs: pace * r.turns, recognitionMs: recognitionGoal };
      if (!goal || r.executionMs === null) return [r.name, { score: null, recognition: null, execution: null, results: r.results, goal }];
      const both = r.recognitionMs !== null && goal.recognitionMs !== null;
      return [
        r.name,
        {
          score: (goal.executionMs + (both ? goal.recognitionMs! : 0)) / (r.executionMs + (both ? r.recognitionMs! : 0)),
          recognition: both ? goal.recognitionMs! / r.recognitionMs! : null,
          execution: goal.executionMs / r.executionMs,
          results: r.results,
          goal,
        },
      ];
    }),
  );
}

/** The goal for a case done with another of its algorithms: the same pace over that one's turns. */
export function goalFor(goal: CaseGoal, drilledAlg: string, usedAlg: string): CaseGoal {
  return { ...goal, executionMs: (goal.executionMs * Math.max(1, turnsOf(usedAlg))) / Math.max(1, turnsOf(drilledAlg)) };
}

/** The time an attempt has to beat: the goal, without recognition when the attempt's wasn't measured. */
export function goalMs(goal: CaseGoal, recognitionMeasured: boolean): number {
  return goal.executionMs + (recognitionMeasured ? (goal.recognitionMs ?? 0) : 0);
}
