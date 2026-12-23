/**
 * The algorithm you really use for a case, where it isn't the default: done
 * in at least 4 of its last 5 recognised uses (solves and "Set up on cube"
 * together; your own way isn't a use of any algorithm).
 */

import type { AlgorithmCase, AlgorithmVariant } from "../types/algorithm";
import type { DefaultChoices } from "../services/defaultChoices";
import { type LastLayerSet, algorithmKey, algorithmMark, algorithmStatus, writtenAs } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";

/** One time the case was done: when, and with which turns. */
export interface CaseUse {
  at: number;
  turns: string;
}

export interface UsedAlgorithm {
  variant: AlgorithmVariant;
  /** Its turns — what "Keep mine" turns down. */
  turns: string;
  /** Used in `count` of the last `of`. */
  count: number;
  of: number;
}

const LAST = 5;
const ENOUGH = 4;

/** Times the case was done with "Set up on cube". */
export function drillUses(set: LastLayerSet, kase: AlgorithmCase): CaseUse[] {
  return kase.algList.flatMap((v) => {
    if (!v.times.some((t) => t.onCube)) return [];
    const turns = algorithmKey(set, v.alg);
    const mark = algorithmMark(set, v.alg); // another one's: made before the variant was rewritten
    return turns ? v.times.flatMap((t) => (t.onCube === mark && t.at ? [{ at: t.at, turns }] : [])) : [];
  });
}

export function usedAlgorithm(set: LastLayerSet, kase: AlgorithmCase, uses: readonly CaseUse[], choices: DefaultChoices = {}): UsedAlgorithm | null {
  const mine = getDefaultVariant(kase);
  if (!mine || uses.length < ENOUGH || algorithmStatus(set, kase, mine.alg) === "learning") return null;
  let known: Set<string | null> | null = null;
  const counts = new Map<string, number>();
  let of = 0;
  for (const use of uses.filter((u) => u.at > (choices.chosenAt ?? 0)).sort((a, b) => b.at - a.at)) {
    known ??= new Set(kase.algList.map((v) => algorithmKey(set, v.alg)));
    if (!known.has(use.turns)) continue; // your own way
    counts.set(use.turns, (counts.get(use.turns) ?? 0) + 1);
    if (++of === LAST) break;
  }
  const [turns, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (count < ENOUGH || turns === algorithmKey(set, mine.alg) || choices.kept?.includes(turns)) return null;
  return { variant: writtenAs(set, kase, turns)[0], turns, count, of };
}
