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

/** The stage can begin: what comes before it is there, the stage itself is not — nor one turn away at the end. */
export function pocketStageReady(stage: PocketStageId, state: State): boolean {
  const at = ORDER.indexOf(stage);
  if (DONE[stage](state) || (at > 0 && !DONE[ORDER[at - 1]](state))) return false;
  return stage !== "corners" || !TURNS.some((t) => isPocketSolved(applyMoves(state, t)));
}

// ─── an attempt at a stage, turn by turn ───

/**
 * Not there yet (`ready` false); at the stage's start, `turns` made since;
 * done at `end`. `start`: when the clock began. `layers`: the faces whose
 * layer was made when the stage began — the top is theirs to finish.
 */
export interface Attempt {
  ready: boolean;
  turns: number;
  start: number | null;
  end: number | null;
  layers: readonly number[];
}
export const NOT_THERE: Attempt = { ready: false, turns: 0, start: null, end: null, layers: [] };

/**
 * Fewer quarter turns than this from a stage's start to its end is no doing
 * of it: a turn and its undo, or a case that fell out nearly done. (Sune is
 * eight, A + B fifteen; a layer of two turns is a lucky scramble.)
 */
export const MIN_TURNS: Record<PocketStageId, number> = { layer: 4, top: 6, corners: 6 };
/**
 * The first layer begins with the first turn after a stop this long: the
 * scramble has no end the cube could tell, and what is turned before the
 * stop is the scramble's.
 */
export const SCRAMBLE_STOP_MS = 1500;

/** Is the stage done, for an attempt that began with these layers made? (A layer made on the way by chance, across from a side of one colour, is no top done.) */
function doneFor(stage: PocketStageId, state: State, began: readonly number[]): boolean {
  if (stage !== "top") return DONE[stage](state);
  return began.some((f) => layerMade(state, f) && oneColour(state, FACE_STICKERS[(f + 3) % 6]));
}

/**
 * The attempt after the cube became `state`. `turned`: by a quarter turn of
 * the user's (not a resync, nor the cube marked solved — those do no step);
 * `sinceTurn`: ms since the turn before it.
 */
export function attemptAfter(was: Attempt, stage: PocketStageId, state: State, turned: boolean, now: number, sinceTurn: number): Attempt {
  if (was.end !== null) return was;
  if (pocketStageReady(stage, state)) {
    if (!was.ready) return { ...NOT_THERE, ready: true, layers: layers(state) };
    if (!turned) return was;
    // The first layer: nothing counts before the stop that ends the scramble.
    if (stage === "layer" && was.start === null) return sinceTurn >= SCRAMBLE_STOP_MS ? { ...was, turns: 1, start: now } : was;
    return { ...was, turns: was.turns + 1, start: was.start ?? now };
  }
  if (!was.ready) return was;
  if (!turned) return NOT_THERE;
  // The middle of an algorithm (the first layer has none: its every state is its start or its end).
  if (!doneFor(stage, state, was.layers)) return { ...was, turns: was.turns + 1, start: was.start ?? now };
  return was.start !== null && was.turns + 1 >= MIN_TURNS[stage] ? { ...was, turns: was.turns + 1, end: now } : NOT_THERE;
}

// ─── progress (the 3x3's shape, its own stages) ───

export const pocketItemDone = (stage: PocketStage, p: AcademyProgress): boolean => p.done.includes(stage.id);
export const pocketPathCount = (p: AcademyProgress): { done: number; total: number } => ({ done: POCKET_FIRST_SOLVE.filter((s) => pocketItemDone(s, p)).length, total: POCKET_FIRST_SOLVE.length });
/** The next one not done yet after `after`, else the first not done; null: all done. */
export const pocketNextItem = (p: AcademyProgress, after?: PocketStage): PocketStage | null => {
  const from = after ? POCKET_FIRST_SOLVE.indexOf(after) + 1 : 0;
  return POCKET_FIRST_SOLVE.slice(from).find((s) => !pocketItemDone(s, p)) ?? POCKET_FIRST_SOLVE.find((s) => !pocketItemDone(s, p)) ?? null;
};
