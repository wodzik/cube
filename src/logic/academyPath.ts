/**
 * The first solve's progress, and its stages as cases: a state to start
 * from and when the stage is done on it. States are physical (as a smart
 * cube reports turns); `frame` is how the cube is held.
 */

import { type Frame, type State, applyMoves, checks, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { FIRST_SOLVE, type PathItem, type StageId } from "../data/academyPath";

/** Times an algorithm is done in the drill before it counts as got. */
export const PASSES_TO_LEARN = 3;

export interface AcademyProgress {
  /** Stages done, and anything ticked off by hand. */
  done: string[];
  /** Drill attempts completed, by algorithm item. */
  passes: Record<string, number>;
}

export const NO_PROGRESS: AcademyProgress = { done: [], passes: {} };

export const passesOf = (item: PathItem, p: AcademyProgress): number => Math.min(p.passes[item.id] ?? 0, PASSES_TO_LEARN);
export const itemDone = (item: PathItem, p: AcademyProgress): boolean => p.done.includes(item.id) || (item.kind === "alg" && passesOf(item, p) >= PASSES_TO_LEARN);

export function pathCount(p: AcademyProgress): { done: number; total: number } {
  return { done: FIRST_SOLVE.filter((i) => itemDone(i, p)).length, total: FIRST_SOLVE.length };
}

/** The first one not done yet, in order; null: all done. */
export const nextItem = (p: AcademyProgress, after?: PathItem): PathItem | null => {
  const from = after ? FIRST_SOLVE.indexOf(after) + 1 : 0;
  return FIRST_SOLVE.slice(from).find((i) => !itemDone(i, p)) ?? FIRST_SOLVE.find((i) => !itemDone(i, p)) ?? null;
};

export const withDone = (p: AcademyProgress, id: string, done = true): AcademyProgress => ({
  // Not yet: its passes go too, or an algorithm would stay done.
  passes: done ? p.passes : Object.fromEntries(Object.entries(p.passes).filter(([k]) => k !== id)),
  done: done ? [...new Set([...p.done, id])] : p.done.filter((d) => d !== id),
});
export const withPass = (p: AcademyProgress, id: string): AcademyProgress => ({ ...p, passes: { ...p.passes, [id]: (p.passes[id] ?? 0) + 1 } });

// ─── Stages as cases (canonical frame: the first layer on D) ───

const CHECK: Record<StageId, (s: State) => boolean> = { cross: checks.crossSolved, "first-layer": checks.firstLayerSolved, "second-layer": checks.f2lSolved };
/** What must already be there when the stage starts. */
const BEFORE: Record<StageId, (s: State) => boolean> = { cross: () => true, "first-layer": checks.crossSolved, "second-layer": checks.firstLayerSolved };

export const stageDone = (stage: StageId, state: State, frame: Frame): boolean => CHECK[stage](view(state, frame));
export const stageReady = (stage: StageId, state: State, frame: Frame): boolean => BEFORE[stage](view(state, frame)) && !stageDone(stage, state, frame);

const pick = <T,>(xs: readonly T[], random: () => number): T => xs[Math.floor(random() * xs.length)];
const TOP = ["U", "U2", "U'"];
const SIDES = ["R", "L", "F", "B"];
/** The second layer's two inserts, at each of its four slots: they leave the first layer as it was. */
const INSERTS = ["", "y", "y2", "y'"].flatMap((y) => ["U R U' R' U' F' U F", "U' L' U L U F U' F'"].map((alg) => toFaceTurns(`${y} ${alg}`).moves));

/** Turns that mix everything the stage has yet to do, and nothing done before it. */
function mix(stage: StageId, random: () => number): State {
  let s = solvedState();
  if (stage === "cross") {
    let last = "";
    for (let i = 0; i < 25; i++) {
      const face = pick([...SIDES, "U", "D"].filter((f) => f !== last), random);
      s = applyMoves(s, face + pick(["", "'", "2"], random));
      last = face;
    }
  } else if (stage === "first-layer") {
    // A side face up, the top turned, the side back: its cross edge waits in the middle layer meanwhile.
    for (let i = 0; i < 16; i++) {
      const side = pick(SIDES, random) + pick(["", "'"], random);
      s = applyMoves(s, `${side} ${pick(TOP, random)} ${side.endsWith("'") ? side[0] : `${side}'`} ${pick(TOP, random)}`);
    }
  } else {
    for (let i = 0; i < 10; i++) s = applyMoves(applyMoves(s, pick(INSERTS, random)), pick(TOP, random));
  }
  return s;
}

/** A case of the stage for the cube held in `frame`: what comes before it done, the stage itself not. */
export function stageCase(stage: StageId, frame: Frame, random: () => number = Math.random): State {
  for (;;) {
    const state = unreframe(mix(stage, random), frame);
    if (stageReady(stage, state, frame)) return state;
  }
}
