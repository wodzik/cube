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

// ─── progress (the 3x3's shape, its own stages) ───

export const pocketItemDone = (stage: PocketStage, p: AcademyProgress): boolean => p.done.includes(stage.id);
export const pocketPathCount = (p: AcademyProgress): { done: number; total: number } => ({ done: POCKET_FIRST_SOLVE.filter((s) => pocketItemDone(s, p)).length, total: POCKET_FIRST_SOLVE.length });
/** The next one not done yet after `after`, else the first not done; null: all done. */
export const pocketNextItem = (p: AcademyProgress, after?: PocketStage): PocketStage | null => {
  const from = after ? POCKET_FIRST_SOLVE.indexOf(after) + 1 : 0;
  return POCKET_FIRST_SOLVE.slice(from).find((s) => !pocketItemDone(s, p)) ?? POCKET_FIRST_SOLVE.find((s) => !pocketItemDone(s, p)) ?? null;
};
