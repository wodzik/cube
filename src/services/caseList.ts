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

import type { AlgGroup, AlgorithmAttempt, AlgorithmCase, AlgorithmVariant, LearningStatus } from "../types/algorithm";
import { loadOverlayed, noteCaseListEdit, saveOverlay, saveOverlayStructural } from "./algOverlayStore";
import { groupCaseSource } from "./algorithmStore";
import { subgroupCaseSource } from "./algGroupRegistry";
import { deleteCaseReview } from "./caseReviewStore";
import { deleteLearnCase } from "./toLearnStore";
import { forgetDefaultChoices, noteDefaultChosen } from "./defaultChoices";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { algorithmStatus, sameAlgorithm } from "../logic/algorithmTurns";
import {
  applyAddCase,
  applyClearVariantTimes,
  applyDeleteCase,
  applyRecordAttempt,
  applySetCaseSelected,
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
  /** The algorithm's, however it's written (algorithmTurns). */
  setLearningStatus(caseName: string, variantId: string, status: LearningStatus): void;
  clearVariantTimes(caseName: string, variantId: string): void;
  setSelected(caseName: string, selected: boolean): void;
  /** All cases when `caseNames` is omitted. */
  setSelectedBatch(selected: boolean, caseNames?: string[]): void;
  setHidden(caseName: string, hidden: boolean): void;
  /** Replace a whole case (its variants edited; their learning status stays: setLearningStatus). */
  update(updated: AlgorithmCase): void;
  /** Makes one of the case's algorithms its default, with this learning status. */
  setDefault(caseName: string, variantId: string, status: LearningStatus): void;
  /** False for a built-in list or a duplicate name. */
  add(newCase: AlgorithmCase): boolean;
  /** Deletes a case of your own; hides a built-in one. */
  remove(caseName: string): void;
}

export function caseList(group: AlgGroup, subgroup?: string | null): CaseList {
  const src = subgroup ? subgroupCaseSource(group, subgroup) : groupCaseSource(group);
  const load = () => loadOverlayed(src.key, src.base());
  const save = (cases: AlgorithmCase[]) => saveOverlay(src.key, cases, src.base());
  const saveStructural = (cases: AlgorithmCase[]) => {
    noteCaseListEdit();
    saveOverlayStructural(src.key, cases, src.base());
  };
  /** An algorithm's status is that of every way it's written. */
  const withStatus = (algList: AlgorithmVariant[], alg: string, status: LearningStatus) => algList.map((v) => (sameAlgorithm(group, v.alg, alg) ? { ...v, learningStatus: status } : v));
  const setHidden = (caseName: string, hidden: boolean) =>
    save(load().map((c) => (c.name === caseName ? { ...c, hidden: hidden || undefined } : c)));

  return {
    cases: load,
    isBuiltIn: src.isBuiltIn,
    recordAttempt: (caseName, variantId, attempt) => {
      const cases = load();
      if (cases.some((c) => c.name === caseName && c.algList.some((v) => v.id === variantId && !v.times.length))) noteCaseListEdit();
      save(applyRecordAttempt(cases, caseName, variantId, attempt));
    },
    setLearningStatus: (caseName, variantId, status) =>
      save(
        load().map((c) => {
          const variant = c.name === caseName ? c.algList.find((v) => v.id === variantId) : undefined;
          return variant ? { ...c, algList: withStatus(c.algList, variant.alg, status) } : c;
        })
      ),
    clearVariantTimes: (caseName, variantId) => {
      noteCaseListEdit();
      save(applyClearVariantTimes(load(), caseName, variantId));
    },
    setSelected: (caseName, selected) => save(applySetCaseSelected(load(), caseName, selected)),
    setSelectedBatch: (selected, caseNames) => save(applySetSelectedBatch(load(), selected, caseNames)),
    setHidden,
    update: (updated) => {
      const before = load();
      const was = before.find((c) => c.name === updated.name);
      const chosen = getDefaultVariant(updated);
      const mine = was && getDefaultVariant(was);
      const same = !!mine && !!chosen && sameAlgorithm(group, mine.alg, chosen.alg);
      // The status isn't edited here, and the editor's copy of it can be old: each variant keeps the one stored.
      // Rewriting a variant's text keeps it too, on purpose: a typo put right, a slip undone and another algorithm
      // can't be told apart, so what you marked Learned stays Learned until you say otherwise.
      // One just added or made the default is as far learned as the case's same algorithm was.
      const algList = updated.algList.map((v) => {
        const old = was?.algList.find((w) => w.id === v.id);
        const kept = { ...v, learningStatus: old?.learningStatus ?? v.learningStatus };
        const fresh = !old || (v.id === chosen?.id && v.id !== mine?.id);
        return was && fresh ? { ...kept, learningStatus: algorithmStatus(group, { ...was, algList: [kept, ...was.algList] }, v.alg) } : kept;
      });
      saveStructural(applyUpdateCase(before, { ...updated, algList }));
      if (mine && !same) noteDefaultChosen(group, subgroup, updated.name);
    },
    setDefault: (caseName, variantId, status) => {
      saveStructural(
        load().map((c) => {
          const variant = c.name === caseName ? c.algList.find((v) => v.id === variantId) : undefined;
          return variant ? { ...c, algList: withStatus(c.algList, variant.alg, status).map((v) => ({ ...v, isDefault: v.id === variantId })) } : c;
        })
      );
    },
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
      deleteLearnCase(group, subgroup, caseName);
      forgetDefaultChoices(group, subgroup, caseName);
    },
  };
}
