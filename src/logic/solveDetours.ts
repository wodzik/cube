/**
 * A solve's cases as uses for To learn (logic/toLearn): each case of a CFOP
 * solve (or of a 2x2's) that has an algorithm in its set, where it's kept, and whether the
 * step was a detour (logic/stepTags). PURE FUNCTIONS.
 *
 * The same judgement as the solve's analysis shows on its rows (logic/shownSteps): the moves
 * counted as they were made — a slice is one (the grip a step started in is passed along as the
 * analysis has it; it changes how a reference is written, not the tag). Only the solver isn't asked: a step with no reference from its
 * case's set says nothing.
 */

import type { SolveRecord } from "../types/solve";
import { isPocketDetour, pocketSetLabel, pocketSolveSteps } from "./pocketSolveSteps";
import { type CaseKind, SLOT_SUBGROUP, caseLocation, isRealCase, solveCases } from "./solveCases";
import { solveStagesOf, upToDate } from "./solveStages";
import { stepVerdicts } from "./stepTags";
import { shownSteps } from "./shownSteps";
import { displayItems, gripAt, heldTokens, plainTokens, slicedTokens } from "./solveRotations";
import type { HeldOptions } from "@wodzik/cubecore/bluetooth";

export interface CaseUse {
  /** A 3x3's case; unset: a 2x2's, told by its `title`. */
  kind?: CaseKind;
  /** A 2x2's case as it's called ("CLL · Sune 6"). */
  title?: string;
  group: string;
  subgroup?: string;
  name: string;
  detour: boolean;
}

/** A 2x2 solve's cases: each step done from a case of the sets (one a step: the one its analysis shows). */
function pocketCaseUses(record: SolveRecord): CaseUse[] {
  if (record.isDNF) return [];
  try {
    const told = pocketSolveSteps(record);
    if (!told?.solved) return [];
    return told.steps.flatMap((step): CaseUse[] =>
      // (Nothing turned: the case wasn't done.)
      step.case && step.moves > 0 ? [{ group: step.case.set, name: step.case.name, title: `${pocketSetLabel(step.case.set)} · ${step.case.name}`, detour: isPocketDetour(step) }] : [],
    );
  } catch {
    return [];
  }
}

/** `reading`: which slices and wide moves the moves are read as (Settings → Smart cube), as the analysis reads them. */
export function caseUsesOf(record: SolveRecord, reading?: HeldOptions): CaseUse[] {
  if (record.puzzle === "2x2") return pocketCaseUses(record);
  if (record.isDNF || record.method !== "CFOP") return [];
  try {
    const { boundaries, timings } = solveStagesOf(upToDate(record), "CFOP");
    if (!boundaries.length) return [];
    const cases = solveCases(record, "CFOP", boundaries);
    const held = heldTokens(record, reading);
    const sliced = held ? null : slicedTokens(record, reading);
    const tokens = held ?? sliced ?? plainTokens(record);
    const grips = Object.fromEntries(timings.map((t) => [t.stage, held && t.startMoveIndex !== null ? gripAt(record.startRotation, held, t.startMoveIndex) : null]));
    const itemsOf = (t: (typeof timings)[number]) => (t.startMoveIndex !== null && t.endMoveIndex !== null ? displayItems(tokens, t.startMoveIndex, t.endMoveIndex) : []);
    const { steps } = shownSteps(record, timings, itemsOf, stepVerdicts(record, boundaries, timings, cases, {}, grips), cases, held !== null || sliced !== null);
    const verdicts = Object.fromEntries(steps.map((s) => [s.timing.stage, s.verdict]));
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
