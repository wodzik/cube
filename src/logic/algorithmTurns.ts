/**
 * Which algorithm a last-layer case (OLL, PLL, CMLL) was done with, turn by
 * turn (ADR 10): the turns made are written one way, whatever the notation,
 * the hold, the AUF or a slip taken back, and compared with the algorithms'
 * own. Algorithms that write the same turns differently are one algorithm.
 */

import { FRAMES, IDENTITY_FRAME, type Face, type Move, applyMoves, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import type { AlgorithmCase, AlgorithmVariant, LearningStatus } from "../types/algorithm";
import { getDefaultVariant } from "./algGroupConfig";
import { canonical, doneAfter, waysToDo } from "./caseSetup";

/** The sets compared this way. */
export type LastLayerSet = "oll" | "pll" | "cmll";
export const isLastLayerSet = (kind: string): kind is LastLayerSet => kind === "oll" || kind === "pll" || kind === "cmll";

/** Turned about the vertical: what each face becomes. */
const HOLDS = FRAMES.filter((f) => f.face.D === "D").map((f) => f.face as Record<Face, Face>);

/** The turns as one text: top-layer turns at either end (AUFs) and everything taken back left out, the same from every side. */
export function turnsKey(turns: readonly Move[]): string {
  // Turns of opposite faces commute: each run of them in one order.
  const runs: Move[][] = [];
  for (const m of canonical(turns)) {
    const last = runs.at(-1);
    if (last && AXIS[last[0].family as Face] === AXIS[m.family as Face]) last.push(m);
    else runs.push([m]);
  }
  for (const at of [0, -1]) {
    const run = runs.at(at);
    const rest = run?.filter((m) => m.family !== "U");
    if (run && rest!.length < run.length) runs.splice(at, 1, ...(rest!.length ? [rest!] : []));
  }
  const texts = HOLDS.map((face) => runs.map((run) => run.map((m) => formatAlg([{ ...m, family: face[m.family as Face] }])).sort().join(" ")).join(" "));
  return texts.sort()[0] ?? "";
}
const AXIS: Record<Face, number> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };

/** What a CMLL leaves: the last six edges, mixed. With them solved the blocks can be read from other sides too, and the CMLL seems done a turn early. */
const EDGES_LEFT = applyMoves(solvedState(), toFaceTurns(parseAlg("M' U M U M' U2 M U' M' U M"), IDENTITY_FRAME).moves);

const keys = new Map<string, string | null>();
/** An algorithm's turns up to the step being done; null: not readable, or it doesn't do the step. */
export function algorithmKey(set: LastLayerSet, alg: string): string | null {
  const id = `${set}|${alg}`;
  let key = keys.get(id);
  if (key === undefined) {
    try {
      const turns = toFaceTurns(parseAlg(alg), IDENTITY_FRAME).moves;
      const caseState = applyMoves(set === "cmll" ? EDGES_LEFT : solvedState(), invert(turns));
      const texts = turns.map((m) => formatAlg([m]));
      const done = doneAfter({ list: { set }, frame: IDENTITY_FRAME, caseState }, texts);
      key = done === null ? null : turnsKey(turns.slice(0, done)) || null;
    } catch {
      key = null;
    }
    keys.set(id, key);
  }
  return key;
}

/** One algorithm, maybe written two ways (outside the last-layer sets only the same text is). */
export function sameAlgorithm(group: string, a: string, b: string): boolean {
  if (a === b) return true;
  const key = isLastLayerSet(group) ? algorithmKey(group, a) : null;
  return key !== null && isLastLayerSet(group) && key === algorithmKey(group, b);
}

/** Does it solve the case (the state one of its algorithms is for)? A mistyped one doesn't. */
function solvesCase(set: LastLayerSet, kase: AlgorithmCase, alg: string): boolean {
  const known = kase.algList.find((v) => v.builtIn) ?? kase.algList[0];
  try {
    const caseState = applyMoves(set === "cmll" ? EDGES_LEFT : solvedState(), invert(toFaceTurns(parseAlg(known.alg), IDENTITY_FRAME).moves));
    return waysToDo({ list: { set }, frame: IDENTITY_FRAME, caseState }, alg).length > 0;
  } catch {
    return false;
  }
}

/** Is `b` another algorithm for the case than `a` — not `a` written another way, nor either of them mistyped? */
export function anotherAlgorithm(group: string, kase: AlgorithmCase, a: string, b: string): boolean {
  return isLastLayerSet(group) && !sameAlgorithm(group, a, b) && solvesCase(group, kase, a) && solvesCase(group, kase, b);
}

/** A short mark of what an algorithm does, kept with an attempt: the algorithm's text can be edited later. */
export function algorithmMark(group: string, alg: string): string {
  const text = (isLastLayerSet(group) ? algorithmKey(group, alg) : null) ?? alg;
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const STATUSES: readonly LearningStatus[] = ["not-started", "learning", "learned"];
/** How far the algorithm is learned: the furthest of the ways it's written (set together since; older data may differ). */
export function algorithmStatus(group: string, kase: AlgorithmCase, alg: string): LearningStatus {
  return STATUSES[Math.max(0, ...kase.algList.filter((v) => sameAlgorithm(group, v.alg, alg)).map((v) => STATUSES.indexOf(v.learningStatus)))];
}

const rotations = (alg: string) => alg.match(/[xyz]/g)?.length ?? 0;

/** The case's algorithms with these turns, the one they count for first: the default, else one you've drilled, else the one with the fewest rotations. */
export function writtenAs(set: LastLayerSet, kase: AlgorithmCase, key: string): AlgorithmVariant[] {
  const chosen = getDefaultVariant(kase);
  const mine = (v: AlgorithmVariant) => (v.id === chosen?.id ? 2 : 0) + (v.times.length ? 1 : 0);
  return kase.algList
    .filter((v) => algorithmKey(set, v.alg) === key)
    .sort((a, b) => mine(b) - mine(a) || rotations(a.alg) - rotations(b.alg));
}

/** The same algorithm written differently: the case's others with `variant`'s turns. */
export function alsoWrittenAs(set: LastLayerSet, kase: AlgorithmCase, variant: AlgorithmVariant): AlgorithmVariant[] {
  const key = algorithmKey(set, variant.alg);
  return key === null ? [] : writtenAs(set, kase, key).filter((v) => v.id !== variant.id);
}
