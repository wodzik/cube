/**
 * A case list: a group's cases, or a subgroup's (a ZBLL pattern, an F2L
 * slot) — the same operations either way. Which storage key and which
 * bundled base are in play stays in here; callers say only (group, subgroup).
 *
 * Built-in lists are read-only in structure (ADR 5): adding is refused and
 * removing hides the case. Dynamic changes (times, status, selection) stay a
 * sparse overlay; structural ones (a case added, edited, removed) switch the
 * list to full mode (algOverlayStore).
 */

import type { AlgGroup, AlgorithmAttempt, AlgorithmCase, LearningStatus } from "../types/algorithm";
import { loadOverlayed, saveOverlay, saveOverlayStructural } from "./algOverlayStore";
import { groupCaseSource } from "./algorithmStore";
import { subgroupCaseSource } from "./algGroupRegistry";
import { deleteCaseReview } from "./caseReviewStore";
import {
  applyAddCase,
  applyClearVariantTimes,
  applyDeleteCase,
  applyRecordAttempt,
  applySetCaseSelected,
  applySetLearningStatus,
  applySetSelectedBatch,
  applyUpdateCase,
} from "../logic/caseMutations";

/** Where a list's data lives: its overlay key and the bundled cases under it. */
export interface CaseSource {
  key: string;
  base: () => AlgorithmCase[];
  isBuiltIn: () => boolean;
}

export interface CaseList {
  cases(): AlgorithmCase[];
  /** Bundled (read-only structure) — vs a list of your own. */
  isBuiltIn(): boolean;
  recordAttempt(caseName: string, variantId: string, attempt: AlgorithmAttempt): void;
  setLearningStatus(caseName: string, variantId: string, status: LearningStatus): void;
  clearVariantTimes(caseName: string, variantId: string): void;
  setSelected(caseName: string, selected: boolean): void;
  /** All cases when `caseNames` is omitted. */
  setSelectedBatch(selected: boolean, caseNames?: string[]): void;
  setHidden(caseName: string, hidden: boolean): void;
  /** Replace a whole case (its variants edited). */
  update(updated: AlgorithmCase): void;
  /** False for a built-in list or a duplicate name. */
  add(newCase: AlgorithmCase): boolean;
  /** Deletes a case of your own; hides a built-in one. */
  remove(caseName: string): void;
}

export function caseList(group: AlgGroup, subgroup?: string | null): CaseList {
  const src = subgroup ? subgroupCaseSource(group, subgroup) : groupCaseSource(group);
  const load = () => loadOverlayed(src.key, src.base());
  const save = (cases: AlgorithmCase[]) => saveOverlay(src.key, cases, src.base());
  const saveStructural = (cases: AlgorithmCase[]) => saveOverlayStructural(src.key, cases, src.base());
  const setHidden = (caseName: string, hidden: boolean) =>
    save(load().map((c) => (c.name === caseName ? { ...c, hidden: hidden || undefined } : c)));

  return {
    cases: load,
    isBuiltIn: src.isBuiltIn,
    recordAttempt: (caseName, variantId, attempt) => save(applyRecordAttempt(load(), caseName, variantId, attempt)),
    setLearningStatus: (caseName, variantId, status) => save(applySetLearningStatus(load(), caseName, variantId, status)),
    clearVariantTimes: (caseName, variantId) => save(applyClearVariantTimes(load(), caseName, variantId)),
    setSelected: (caseName, selected) => save(applySetCaseSelected(load(), caseName, selected)),
    setSelectedBatch: (selected, caseNames) => save(applySetSelectedBatch(load(), selected, caseNames)),
    setHidden,
    update: (updated) => saveStructural(applyUpdateCase(load(), updated)),
    add: (newCase) => {
      if (src.isBuiltIn()) return false;
      const next = applyAddCase(load(), newCase);
      if (!next) return false;
      saveStructural(next);
      return true;
    },
    remove: (caseName) => {
      if (src.isBuiltIn()) return setHidden(caseName, true);
      saveStructural(applyDeleteCase(load(), caseName));
      deleteCaseReview(group, subgroup, caseName);
    },
  };
}
