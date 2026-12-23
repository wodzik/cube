/**
 * The algorithms you really use, read from your solves and drills
 * (logic/usedAlgorithm, logic/f2lUsed), and your answer to them. PURE
 * FUNCTIONS — no React hooks.
 */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { type AlgorithmSet, type LastLayerSet, algorithmKey, algorithmStatus, isLastLayerSet, sameAlgorithm } from "../logic/algorithmTurns";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { type F2LSource, type PairUse, type SlotCases, doneIn, f2lUsed } from "../logic/f2lUsed";
import { type PairDone, SLOT_SUBGROUP, type StageCase, isRealCase, solveCases } from "../logic/solveCases";
import { type CaseUse, type UsedAlgorithm, drillUses, usedAlgorithm } from "../logic/usedAlgorithm";
import type { SolveRecord } from "../types/solve";
import { subgroupCaseSource } from "./algGroupRegistry";
import { caseList } from "./caseList";
import { defaultChoices, keepDefault, noteAccepted, noteDefaultChosen } from "./defaultChoices";
import { getSolves, solveEndedAt } from "./solveStore";

/** Which list a used algorithm is for: a set, F2L with its slot's folder. */
export interface UsedIn {
  set: AlgorithmSet;
  subgroup?: string | null;
}

const slotOf = (subgroup: string | null | undefined) => (Object.keys(SLOT_SUBGROUP) as F2LSlot[]).find((s) => SLOT_SUBGROUP[s] === subgroup);

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function eachSolve(method: "CFOP" | "Roux", visit: (cases: Record<string, StageCase>, at: number, record: SolveRecord) => void): void {
  for (const record of getSolves()) {
    if (record.isDNF || record.method !== method) continue;
    const at = solveEndedAt(record);
    if (at) visit(solveCases(record, method), at, record);
  }
}

/** How each case of the set was done in your solves (their turns worked out when read). */
function solveUses(set: LastLayerSet): Map<string, CaseUse[]> {
  const out = new Map<string, CaseUse[]>();
  eachSolve(set === "cmll" ? "Roux" : "CFOP", (cases, at) => {
    const c = cases[set];
    if (isRealCase(c)) push(out, c.name, { at, get turns() { return c.turns ?? ""; } });
  });
  return out;
}

/** Every slot's F2L list, by case name. */
function f2lSlots(): F2LSource["slots"] {
  const lists = (Object.keys(SLOT_SUBGROUP) as F2LSlot[]).map((slot) => ({
    slot,
    cases: new Map(caseList("f2l", SLOT_SUBGROUP[slot]).cases().map((c) => [c.name, c])),
    bundled: new Map(subgroupCaseSource("f2l", SLOT_SUBGROUP[slot]).base().map((c) => [c.name, c])),
    choices: defaultChoices("f2l", SLOT_SUBGROUP[slot]),
  }));
  return (name) =>
    Object.fromEntries(
      lists.flatMap(({ slot, cases, bundled, choices }) => {
        const kase = cases.get(name);
        if (!kase) return [];
        const own = choices[name] ?? {};
        const mine = getDefaultVariant(kase)?.alg ?? "";
        const first = bundled.get(name);
        // (Choices made before they were noted: the default isn't the set's.)
        const byHand = own.accepted?.turns !== algorithmKey("f2l", mine) && (own.chosenAt !== undefined || (!!first && !sameAlgorithm("f2l", mine, getDefaultVariant(first)?.alg ?? "")));
        return [[slot, { kase, choices: own, byHand }]];
      })
    ) as SlotCases;
}

/** How F2L pairs of a case went in one slot (logic/f2lUsed.doneIn). */
export function f2lDoneIn(subgroup: string, caseName: string): (pair: PairDone) => string | null | undefined {
  const slot = slotOf(subgroup);
  const slots = f2lSlots()(caseName);
  return (pair) => (slot && slots[slot] ? doneIn(slot, slots, pair) : undefined);
}

/** The same for F2L pairs, with every slot's list. */
function f2lSource(): F2LSource {
  const pairs = new Map<string, PairUse[]>();
  eachSolve("CFOP", (cases, at) => {
    for (const c of Object.values(cases)) if (c.kind === "f2l" && isRealCase(c) && c.slot && !c.after) push(pairs, c.name, { at, slot: c.slot, get pair() { return c.pair ?? { held: true, seen: [] }; } });
  });
  return { pairs: (name) => pairs.get(name) ?? [], slots: f2lSlots() };
}

/** Per case name: the algorithm used where it isn't the default (`only`: just that case). */
export function usedAlgorithms({ set, subgroup }: UsedIn, only?: string): Map<string, UsedAlgorithm> {
  const out = new Map<string, UsedAlgorithm>();
  const slot = slotOf(subgroup);
  if (set === "f2l" && !slot) return out;
  const cases = caseList(set, subgroup).cases().filter((c) => only === undefined || c.name === only);
  let find: (name: string) => UsedAlgorithm | null;
  if (isLastLayerSet(set)) {
    const solves = solveUses(set);
    const choices = defaultChoices(set);
    const byName = new Map(cases.map((c) => [c.name, c]));
    find = (name) => usedAlgorithm(set, byName.get(name)!, [...(solves.get(name) ?? []), ...drillUses(set, byName.get(name)!)], choices[name]);
  } else {
    const source = f2lSource();
    find = (name) => f2lUsed(slot!, name, source);
  }
  for (const { name } of cases) {
    const used = find(name);
    if (used) out.set(name, used);
  }
  return out;
}

/** The used algorithm a stage of a solve was done with, if it's to be offered there; F2L: in the slot it was seen in. */
export function usedInStage(c: StageCase): { list: UsedIn; used: UsedAlgorithm } | null {
  if (isLastLayerSet(c.kind)) {
    const used = usedAlgorithms({ set: c.kind }, c.name).get(c.name);
    return used && used.turns === c.turns ? { list: { set: c.kind }, used } : null;
  }
  if (c.kind !== "f2l" || !c.pair) return null;
  const source = f2lSource();
  for (const seen of c.pair.seen) {
    const used = f2lUsed(seen.slot, c.name, source);
    if (used && !used.mirrorOf && used.turns === seen.turns) return { list: { set: "f2l", subgroup: SLOT_SUBGROUP[seen.slot] }, used };
  }
  return null;
}

/** "Set as default": you know it, so it's Learned unless you've marked it otherwise. (A mirror you've yet to learn.) */
export function acceptUsed({ set, subgroup }: UsedIn, caseName: string, used: UsedAlgorithm): void {
  const list = caseList(set, subgroup);
  const kase = list.cases().find((c) => c.name === caseName);
  if (!kase) return;
  const status = algorithmStatus(set, kase, used.variant.alg);
  list.setDefault(caseName, used.variant.id, status === "not-started" && !used.mirrorOf ? "learned" : status);
  if (set === "f2l") noteAccepted(set, subgroup, caseName, { turns: used.turns, ...(used.mirrorOf ? { mirror: true } : {}) });
}

/** "Keep mine": this algorithm isn't offered for the case again. */
export function keepMine({ set, subgroup }: UsedIn, caseName: string, used: UsedAlgorithm): void {
  keepDefault(set, subgroup, caseName, used.turns);
}

/** One way of writing an algorithm made the default, as far learned as the algorithm is. Not the default's algorithm: a default you chose. */
export function writeDefaultAs(group: string, subgroup: string | null | undefined, caseName: string, variantId: string): void {
  const list = caseList(group, subgroup);
  const kase = list.cases().find((c) => c.name === caseName);
  const mine = kase && getDefaultVariant(kase);
  const next = kase?.algList.find((v) => v.id === variantId);
  if (!mine || !next) return;
  list.setDefault(caseName, variantId, algorithmStatus(group, kase, next.alg));
  if (!sameAlgorithm(group, mine.alg, next.alg)) noteDefaultChosen(group, subgroup, caseName);
}
