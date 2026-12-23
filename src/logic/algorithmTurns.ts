/**
 * Which algorithm a case was done with, turn by turn (ADR 10): the turns made
 * are written one way, whatever the notation, the AUF or a slip taken back,
 * and compared with the algorithms' own. Algorithms that write the same turns
 * differently are one algorithm.
 *
 * Last layer (OLL, PLL, CMLL): the same from every side. F2L (ADR 11): as
 * the cube is held — the slot tells two algorithms apart, and one that starts
 * with a rotation is another algorithm for the hands.
 */

import { FRAMES, IDENTITY_FRAME, type Face, type Move, applyMoves, checks, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import type { AlgorithmCase, AlgorithmVariant, LearningStatus } from "../types/algorithm";
import { getDefaultVariant } from "./algGroupConfig";
import { canonical, doneAfter } from "./caseSetup";

export type LastLayerSet = "oll" | "pll" | "cmll";
/** The sets compared this way. */
export type AlgorithmSet = LastLayerSet | "f2l";
export const isAlgorithmSet = (kind: string): kind is AlgorithmSet => kind === "f2l" || isLastLayerSet(kind);
export const isLastLayerSet = (kind: string): kind is LastLayerSet => kind === "oll" || kind === "pll" || kind === "cmll";

/** Turned about the vertical: what each face becomes. */
export const HOLDS = FRAMES.filter((f) => f.face.D === "D").map((f) => f.face as Record<Face, Face>);

const AS_HELD = [IDENTITY_FRAME.face as Record<Face, Face>];

/** The turns as one text: top-layer turns at either end (AUFs) and everything taken back left out; the same from every side, or as held. */
export function turnsKey(turns: readonly Move[], from: "any-side" | "as-held" = "any-side"): string {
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
  const texts = (from === "as-held" ? AS_HELD : HOLDS).map((face) => runs.map((run) => run.map((m) => formatAlg([{ ...m, family: face[m.family as Face] }])).sort().join(" ")).join(" "));
  return texts.sort()[0] ?? "";
}
const AXIS: Record<Face, number> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };

/** What a CMLL leaves: the last six edges, mixed. With them solved the blocks can be read from other sides too, and the CMLL seems done a turn early. */
const EDGES_LEFT = applyMoves(solvedState(), toFaceTurns(parseAlg("M' U M U M' U2 M U' M' U M"), IDENTITY_FRAME).moves);

/** The rotation an algorithm starts with, before any turn but the top layer's ("U y R", "d R"); null: none. */
function startRotation(moves: readonly Move[]): string | null {
  let frame = IDENTITY_FRAME;
  for (let n = 1; n <= moves.length; n++) {
    const so = toFaceTurns(moves.slice(0, n), IDENTITY_FRAME);
    if (so.moves.some((m) => m.family !== "U")) break;
    frame = so.frame;
  }
  return frame.id === IDENTITY_FRAME.id ? null : frame.face.U + frame.face.F;
}

/** Between the rotation an F2L algorithm starts with and its turns. */
const HELD = "|";
export const startsRotated = (key: string): boolean => key.includes(HELD);
/** The key of turns made after a rotation that puts these faces (letters before it) on top and in front. */
export const rotatedKey = (top: Face, front: Face, turns: string): string => `${top}${front}${HELD}${turns}`;
/** The turns alone — all the cube can tell. */
export const turnsOnly = (key: string): string => key.slice(key.indexOf(HELD) + 1);

function f2lKey(alg: string): string | null {
  const moves = parseAlg(alg);
  const turns = toFaceTurns(moves, IDENTITY_FRAME).moves;
  let s = applyMoves(solvedState(), invert(turns));
  if (checks.f2lSolved(s)) return null;
  for (let i = 0; i < turns.length; i++) {
    s = applyMoves(s, [turns[i]]);
    if (!checks.f2lSolved(s)) continue;
    const key = turnsKey(turns.slice(0, i + 1), "as-held");
    const rotated = startRotation(moves);
    return key ? (rotated ? `${rotated}${HELD}${key}` : key) : null;
  }
  return null;
}

const keys = new Map<string, string | null>();
/** An algorithm's turns up to the step being done; null: not readable, or it doesn't do the step. */
export function algorithmKey(set: AlgorithmSet, alg: string): string | null {
  const id = `${set}|${alg}`;
  let key = keys.get(id);
  if (key === undefined && set === "f2l") {
    try {
      key = f2lKey(alg);
    } catch {
      key = null;
    }
    keys.set(id, key);
  } else if (key === undefined) {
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

/** One algorithm, maybe written two ways (outside these sets only the same text is). */
export function sameAlgorithm(group: string, a: string, b: string): boolean {
  if (a === b) return true;
  const key = isAlgorithmSet(group) ? algorithmKey(group, a) : null;
  return key !== null && isAlgorithmSet(group) && key === algorithmKey(group, b);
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
export function writtenAs(set: AlgorithmSet, kase: AlgorithmCase, key: string): AlgorithmVariant[] {
  const chosen = getDefaultVariant(kase);
  const mine = (v: AlgorithmVariant) => (v.id === chosen?.id ? 2 : 0) + (v.times.length ? 1 : 0);
  return kase.algList
    .filter((v) => algorithmKey(set, v.alg) === key)
    .sort((a, b) => mine(b) - mine(a) || rotations(a.alg) - rotations(b.alg));
}

/** The same algorithm written differently: the case's others with `variant`'s turns. */
export function alsoWrittenAs(set: AlgorithmSet, kase: AlgorithmCase, variant: AlgorithmVariant): AlgorithmVariant[] {
  const key = algorithmKey(set, variant.alg);
  return key === null ? [] : writtenAs(set, kase, key).filter((v) => v.id !== variant.id);
}
