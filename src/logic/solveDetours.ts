/**
 * A solve's cases as uses for To learn (logic/toLearn): each case of a CFOP
 * solve that has an algorithm in its set, where it's kept, and whether the
 * step was a detour (logic/stepTags). PURE FUNCTIONS.
 *
 * The same judgement as the solve's analysis, with the cube taken as held
 * cross down: a gyroscope's grip isn't read here.
 */

import type { SolveRecord } from "../types/solve";
import { stageTimingsOf } from "./handTimes";
import { type CaseKind, SLOT_SUBGROUP, caseLocation, isRealCase, solveCases } from "./solveCases";
import { healedStages, isStale } from "./solveStages";
import { METHOD_DETECTORS } from "./stageDetection/methodRegistry";
import { stepVerdicts } from "./stepTags";

export interface CaseUse {
  kind: CaseKind;
  group: string;
  subgroup?: string;
  name: string;
  detour: boolean;
}

export function caseUsesOf(record: SolveRecord): CaseUse[] {
  if (record.isDNF || record.method !== "CFOP" || record.puzzle === "2x2") return [];
  try {
    const boundaries = (isStale(record) ? healedStages(record).cfop : record.cfop) ?? [];
    if (!boundaries.length) return [];
    const timings = stageTimingsOf(record, METHOD_DETECTORS.CFOP.stages, boundaries);
    const cases = solveCases(record, "CFOP", boundaries);
    const verdicts = stepVerdicts(record, boundaries, timings, cases);
    return Object.entries(cases).flatMap(([stage, c]): CaseUse[] => {
      const v = verdicts[stage];
      // No reference from the case's set: nothing to call a detour (or not) by.
      if (!isRealCase(c) || !v?.reference) return [];
      // A pair: the set of the slot it was seen in, as its algorithms are kept (ADR 11). The hold not known:
      // the front-right one, where the solve's analysis opens it too — not the pair's place on the cube,
      // which would spread one case over four lists.
      const seen = c.kind === "f2l" && c.pair?.held ? c.pair.seen[0]?.slot : undefined;
      const { group, subgroup } = caseLocation(c.kind, c.kind === "f2l" ? SLOT_SUBGROUP[seen ?? "FR"] : c.subgroup);
      return [{ kind: c.kind, group, ...(subgroup ? { subgroup } : {}), name: c.name, detour: v.moveTag === "detour" }];
    });
  } catch {
    return []; // a record that can't be read says nothing
  }
}
