/**
 * The algorithms you really use, read from your solves and drills
 * (logic/usedAlgorithm), and your answer to them. PURE FUNCTIONS — no React hooks.
 */

import { type LastLayerSet, sameAlgorithm } from "../logic/algorithmTurns";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { isRealCase, solveCases } from "../logic/solveCases";
import { type CaseUse, type UsedAlgorithm, drillUses, usedAlgorithm } from "../logic/usedAlgorithm";
import type { AlgorithmCase, LearningStatus } from "../types/algorithm";
import { caseList } from "./caseList";
import { defaultChoices, keepDefault, noteDefaultChosen } from "./defaultChoices";
import { getSolves, solveEndedAt } from "./solveStore";

const ORDER: readonly LearningStatus[] = ["not-started", "learning", "learned"];

/** How each case of the set was done in your solves (their turns worked out when read). */
function solveUses(set: LastLayerSet): Map<string, CaseUse[]> {
  const method = set === "cmll" ? "Roux" : "CFOP";
  const out = new Map<string, CaseUse[]>();
  for (const record of getSolves()) {
    if (record.isDNF || record.method !== method) continue;
    const c = solveCases(record, method)[set];
    const at = solveEndedAt(record);
    if (!isRealCase(c) || !at) continue;
    const use = { at, get turns() { return c.turns ?? ""; } };
    const list = out.get(c.name);
    if (list) list.push(use);
    else out.set(c.name, [use]);
  }
  return out;
}

/** Per case name: the algorithm used where it isn't the default (`only`: just that case). */
export function usedAlgorithms(set: LastLayerSet, only?: string, cases: readonly AlgorithmCase[] = caseList(set).cases()): Map<string, UsedAlgorithm> {
  const solves = solveUses(set);
  const choices = defaultChoices(set);
  const out = new Map<string, UsedAlgorithm>();
  for (const kase of cases) {
    if (only !== undefined && kase.name !== only) continue;
    const used = usedAlgorithm(set, kase, [...(solves.get(kase.name) ?? []), ...drillUses(set, kase)], choices[kase.name]);
    if (used) out.set(kase.name, used);
  }
  return out;
}

/** "Set as default": you know it, so it's Learned unless you marked it otherwise. */
export function acceptUsed(set: LastLayerSet, caseName: string, used: UsedAlgorithm): void {
  const { id, learningStatus } = used.variant;
  caseList(set).setDefault(caseName, id, learningStatus === "not-started" ? "learned" : learningStatus);
}

/** "Keep mine": this algorithm isn't offered for the case again. */
export function keepMine(set: LastLayerSet, caseName: string, used: UsedAlgorithm): void {
  keepDefault(set, null, caseName, used.turns);
}

/** `variantId`, another way of writing `writtenId`, made the default: the same algorithm, so the status goes along. When it wasn't the default's algorithm, that's a default you chose. */
export function writeDefaultAs(group: string, caseName: string, writtenId: string, variantId: string): void {
  const list = caseList(group);
  const kase = list.cases().find((c) => c.name === caseName);
  const mine = kase && getDefaultVariant(kase);
  const next = kase?.algList.find((v) => v.id === variantId);
  if (!mine || !next) return;
  const same = sameAlgorithm(group, mine.alg, next.alg);
  const from = same ? mine : kase.algList.find((v) => v.id === writtenId);
  // (Two ways of writing one that isn't the default can each have a status: the further one.)
  const further = !from || ORDER.indexOf(next.learningStatus) > ORDER.indexOf(from.learningStatus) ? next : from;
  list.setDefault(caseName, variantId, (same ? mine : further).learningStatus);
  if (!same) noteDefaultChosen(group, null, caseName);
}
