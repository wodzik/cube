/**
 * The 2x2's first solve as it is seen on a cube: when a stage can begin and
 * when it is done, told from the cube's own state — however it is held and
 * whichever colour the layer is. (A 3x3's stage is done on a case on the
 * screen, logic/academyPath; a smart 2x2 can't follow one: it has no centres
 * and doesn't feel being turned as a whole.)
 */

import { type State, CORNER_FACELETS, FACES, applyMoves, isPocketSolved, solvedState } from "@wodzik/cubecore/core";
import { POCKET_FIRST_SOLVE, type PocketStage, type PocketStageId } from "../data/pocketAcademy";
import type { AcademyProgress } from "./academyPath";

const CORNER_STICKERS = CORNER_FACELETS.flat();
const faceOf = (sticker: number) => Math.floor(sticker / 9);

/** A face's layer: its four stickers, and each neighbouring face's two beside it. */
const LAYERS: readonly (readonly (readonly number[])[])[] = FACES.map((face, f) => {
  const turned = applyMoves(solvedState(), face);
  const moved = CORNER_STICKERS.filter((k) => turned[k] !== k);
  return FACES.map((_, g) => moved.filter((k) => faceOf(k) === g)).filter((group) => group.length > 0 && (group.length === 4) === (faceOf(group[0]) === f));
});
/** The four stickers of each face. */
const FACE_STICKERS = FACES.map((_, f) => CORNER_STICKERS.filter((k) => faceOf(k) === f));

const oneColour = (state: State, stickers: readonly number[]) => stickers.every((k) => faceOf(state[k]) === faceOf(state[stickers[0]]));
const layerMade = (state: State, face: number) => LAYERS[face].every((group) => oneColour(state, group));
/** The faces whose layer is made. */
const layers = (state: State) => FACES.map((_, f) => f).filter((f) => layerMade(state, f));
/** A layer made, and the face across from it one colour. */
const topDone = (state: State) => layers(state).some((f) => oneColour(state, FACE_STICKERS[(f + 3) % 6]));

const DONE: Record<PocketStageId, (state: State) => boolean> = {
  layer: (s) => layers(s).length > 0,
  top: topDone,
  corners: isPocketSolved,
};
const ORDER = POCKET_FIRST_SOLVE.map((s) => s.id);
const TURNS = FACES.flatMap((f) => [f, `${f}2`, `${f}'`]);

export const pocketStageDone = (stage: PocketStageId, state: State): boolean => DONE[stage](state);

/** The stage can begin: what comes before it is there, the stage itself is not — nor one turn away (no doing of it, that). */
export function pocketStageReady(stage: PocketStageId, state: State): boolean {
  const at = ORDER.indexOf(stage);
  if (DONE[stage](state) || (at > 0 && !DONE[ORDER[at - 1]](state))) return false;
  // (The top is never a turn away: a turn of the top changes nothing of it, and any other opens the layer.)
  return stage === "top" || !TURNS.some((t) => DONE[stage](applyMoves(state, t)));
}

// ─── an attempt at a stage, turn by turn ───

/**
 * An attempt, begun by the user on a cube at the stage's start (the cube
 * can't tell a scramble's end, nor which layer is meant, from the turns
 * alone). `layers`: the faces whose layer was made then — the top is theirs
 * to finish; `start`: its first turn; `end`: the stage done.
 */
export interface Attempt {
  layers: readonly number[];
  turns: number;
  start: number | null;
  end: number | null;
}

/** An attempt from this state, or null where the stage can't begin there. */
export const beginAttempt = (stage: PocketStageId, state: State): Attempt | null => (pocketStageReady(stage, state) ? { layers: layers(state), turns: 0, start: null, end: null } : null);

/** Is the stage done, for an attempt that began with these layers made? (A side layer made on the way by chance, across from a side of one colour, is no top done.) */
function doneFor(stage: PocketStageId, state: State, began: readonly number[]): boolean {
  if (stage !== "top") return DONE[stage](state);
  return began.some((f) => layerMade(state, f) && oneColour(state, FACE_STICKERS[(f + 3) % 6]));
}

/** The attempt after a quarter turn made the cube `state`. Done stays done. */
export function attemptAfter(was: Attempt, stage: PocketStageId, state: State, now: number): Attempt {
  if (was.end !== null) return was;
  const next = { ...was, turns: was.turns + 1, start: was.start ?? now };
  return doneFor(stage, state, was.layers) ? { ...next, end: now } : next;
}

// ─── progress (the 3x3's shape, its own stages) ───

export const pocketItemDone = (stage: PocketStage, p: AcademyProgress): boolean => p.done.includes(stage.id);
export const pocketPathCount = (p: AcademyProgress): { done: number; total: number } => ({ done: POCKET_FIRST_SOLVE.filter((s) => pocketItemDone(s, p)).length, total: POCKET_FIRST_SOLVE.length });
/** The next one not done yet after `after`, else the first not done; null: all done. */
export const pocketNextItem = (p: AcademyProgress, after?: PocketStage): PocketStage | null => {
  const from = after ? POCKET_FIRST_SOLVE.indexOf(after) + 1 : 0;
  return POCKET_FIRST_SOLVE.slice(from).find((s) => !pocketItemDone(s, p)) ?? POCKET_FIRST_SOLVE.find((s) => !pocketItemDone(s, p)) ?? null;
};
