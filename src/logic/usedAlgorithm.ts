/**
 * The algorithm you really use for a case, where it isn't the default: done
 * in at least 4 of its last 5 recognised uses (solves and "Set up on cube"
 * together; your own way isn't a use of any algorithm).
 */

import type { AlgorithmCase, AlgorithmVariant } from "../types/algorithm";
import type { DefaultChoices } from "../services/defaultChoices";
import { type AlgorithmSet, algorithmKey, algorithmMark, algorithmStatus, writtenAs } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";
import type { F2LSlot } from "@wodzik/cubecore/cfop";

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
  /** Not used here yet: the mirror of what you do for this case in another F2L slot (f2lUsed). */
  mirrorOf?: { slot: F2LSlot; caseName: string };
}

const LAST = 5;
export const ENOUGH = 4;

/** Times the case was done with "Set up on cube". */
export function drillUses(set: AlgorithmSet, kase: AlgorithmCase): CaseUse[] {
  return kase.algList.flatMap((v) => {
    if (!v.times.some((t) => t.onCube)) return [];
    const turns = algorithmKey(set, v.alg);
    const mark = algorithmMark(set, v.alg); // another one's: made before the variant was rewritten
    return turns ? v.times.flatMap((t) => (t.onCube === mark && t.at ? [{ at: t.at, turns }] : [])) : [];
  });
}

/** These turns offered instead of the default; null: they are the default, turned down, not in the list, or the default is being learned. */
export function offered(set: AlgorithmSet, kase: AlgorithmCase, turns: string, choices: DefaultChoices): AlgorithmVariant | null {
  const mine = getDefaultVariant(kase);
  if (!mine || turns === algorithmKey(set, mine.alg) || choices.kept?.includes(turns) || algorithmStatus(set, kase, mine.alg) === "learning") return null;
  return writtenAs(set, kase, turns)[0] ?? null;
}

/** The latest recognised uses since you chose the default, at most `LAST`. */
export function latestUses(set: AlgorithmSet, kase: AlgorithmCase, uses: readonly CaseUse[], choices: DefaultChoices): string[] {
  if (!uses.length) return [];
  let known: Set<string | null> | null = null;
  const out: string[] = [];
  for (const use of uses.filter((u) => u.at > (choices.chosenAt ?? 0)).sort((a, b) => b.at - a.at)) {
    known ??= new Set(kase.algList.map((v) => algorithmKey(set, v.alg)));
    const { turns } = use;
    if (!known.has(turns)) continue; // your own way
    out.push(turns);
    if (out.length === LAST) break;
  }
  return out;
}

/** What comes up most, and how many times. */
export function mostOf(xs: readonly string[]): [string, number] {
  const counts = new Map<string, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
}

export function usedAlgorithm(set: AlgorithmSet, kase: AlgorithmCase, uses: readonly CaseUse[], choices: DefaultChoices = {}): UsedAlgorithm | null {
  if (uses.length < ENOUGH) return null;
  const latest = latestUses(set, kase, uses, choices);
  const [turns, count] = mostOf(latest);
  const variant = count < ENOUGH ? null : offered(set, kase, turns, choices);
  return variant && { variant, turns, count, of: latest.length };
}
