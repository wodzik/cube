/**
 * Versus "Cases" rounds on a 2x2: one case of an algorithm set on every
 * screen — CLL, EG-1, EG-2, LEG-1, TCLL or Ortega PBL, the sets whose case is
 * done when the cube is solved. Seen from a random side (an AUF before it), bottom
 * colour down; each player's moves are played onto it, the first to solve it
 * wins. (Ortega OLL is not here: its step ends with the top oriented, which
 * needs 2x2 case recognition — ADR 15.)
 */

import { type PocketSet, pocketSetLabel } from "./pocketSets";
import { AUFS } from "./turns";
import { type State, applyMoves, isPocketSolved, solvedState } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { pocketPictureSetup } from "./puzzle";
import { frameForBottom } from "./trainerCatalog";
import type { VersusCase } from "./versusCases";

/** The sets a 2x2 case can come from, in the picker's order. */
const SET_IDS = [
  "2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-leg1", "2x2-tcll-plus", "2x2-tcll-minus",
  "2x2-ls1", "2x2-ls2", "2x2-ls3", "2x2-ls4", "2x2-ls5", "2x2-ls6", "2x2-ls7", "2x2-ls8", "2x2-ls9",
  "2x2-ortega-pbl",
] as const satisfies readonly PocketSet[];
export type PocketSetId = (typeof SET_IDS)[number];
export const VERSUS_POCKET_SETS: readonly { id: PocketSetId; label: string }[] = SET_IDS.map((id) => ({ id, label: pocketSetLabel(id) }));

/** Which sets a 2x2 case can come from (never empty). */
export interface PocketPool {
  sets: PocketSetId[];
}
export const DEFAULT_POCKET_POOL: PocketPool = { sets: ["2x2-cll"] };

/** A pool read back from storage: only known sets, never empty. */
export function sanitizePocketPool(raw: Partial<PocketPool> | null | undefined): PocketPool {
  const sets = Array.isArray(raw?.sets) ? SET_IDS.filter((id) => (raw.sets as string[]).includes(id)) : [];
  return sets.length ? { sets } : DEFAULT_POCKET_POOL;
}

/**
 * The case an algorithm solves, as it is recognised — bottom colour down, the
 * algorithm's own first whole-cube turns undone too (pocketPictureSetup) —
 * after `auf` turns of the top.
 */
export function pocketCaseState(alg: string, auf: string): State {
  return applyMoves(applyMoves(solvedState(), pocketPictureSetup(alg)), auf);
}

const pick = <T,>(xs: readonly T[], random: () => number) => xs[Math.floor(random() * xs.length)];

/** A random case from the pool — one set at random, then one of its shown cases, from a random side. */
export function generatePocketCase(pool: PocketPool, random: () => number = Math.random): VersusCase {
  // Among the pool's sets that have a case to show (a set may be all hidden).
  const sets = VERSUS_POCKET_SETS.filter((s) => pool.sets.includes(s.id))
    .map((set) => ({ set, cases: caseList(set.id).cases().filter((c) => !c.hidden && getDefaultVariant(c)?.alg.trim()) }))
    .filter((s) => s.cases.length);
  if (!sets.length) throw new Error("No cases to draw from: every case of the chosen sets is hidden");
  const { set, cases } = pick(sets, random);
  const kase = pick(cases, random);
  return {
    kind: "2x2",
    state: pocketCaseState(getDefaultVariant(kase)!.alg, pick(AUFS, random)),
    frame: frameForBottom("D"),
    mask: null,
    goal: "Solve it!",
    label: `${set.label} · ${kase.name}`,
    done: isPocketSolved,
  };
}
