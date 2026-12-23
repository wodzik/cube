/**
 * The first solve's progress, and its stages as cases: a state to start
 * from and when the stage is done on it. States are physical (as a smart
 * cube reports turns); `frame` is how the cube is held.
 */

import { type Frame, type State, applyMoves, checks, isSolved, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { FOUR_LOOK_LL_CORNERS_FIRST } from "../data/academy";
import { FIRST_SOLVE, type PathStage, type StageId } from "../data/academyPath";

export interface AcademyProgress {
  /** Stages done: on a case, or ticked off by hand. */
  done: string[];
}

export const NO_PROGRESS: AcademyProgress = { done: [] };

export const itemDone = (stage: PathStage, p: AcademyProgress): boolean => p.done.includes(stage.id);

export function pathCount(p: AcademyProgress): { done: number; total: number } {
  return { done: FIRST_SOLVE.filter((s) => itemDone(s, p)).length, total: FIRST_SOLVE.length };
}

/** The next one not done yet after `after`, else the first not done; null: all done. */
export const nextItem = (p: AcademyProgress, after?: PathStage): PathStage | null => {
  const from = after ? FIRST_SOLVE.indexOf(after) + 1 : 0;
  return FIRST_SOLVE.slice(from).find((s) => !itemDone(s, p)) ?? FIRST_SOLVE.find((s) => !itemDone(s, p)) ?? null;
};

export const withDone = (p: AcademyProgress, id: string, done = true): AcademyProgress => ({
  done: done ? [...new Set([...p.done, id])] : p.done.filter((d) => d !== id),
});

// ─── Stages as cases (canonical frame: the first layer on D, the last on U) ───

type Check = (s: State) => boolean;
const all =
  (...checksOf: Check[]): Check =>
  (s) =>
    checksOf.every((c) => c(s));

/** Done once this holds. Each takes what came before with it: an algorithm ends with the layers under it whole again. */
const DONE: Record<StageId, Check> = {
  cross: checks.crossSolved,
  "first-layer": checks.firstLayerSolved,
  "second-layer": checks.f2lSolved,
  "corners-up": all(checks.f2lSolved, checks.topCornersOriented),
  "edges-up": all(checks.f2lSolved, checks.topOriented),
  "corners-home": all(checks.f2lSolved, checks.topOriented, checks.llCornersPermuted),
  "edges-home": isSolved,
};
const ORDER = FIRST_SOLVE.map((s) => s.id);
/** What must already be there when the stage starts: the stage before it, done. */
const before = (stage: StageId): Check => (ORDER.indexOf(stage) > 0 ? DONE[ORDER[ORDER.indexOf(stage) - 1]] : () => true);

export const stageDone = (stage: StageId, state: State, frame: Frame): boolean => DONE[stage](view(state, frame));
export function stageReady(stage: StageId, state: State, frame: Frame): boolean {
  const s = view(state, frame);
  // (The last one: not a turn of the top away from solved either.)
  return before(stage)(s) && !DONE[stage](s) && !(stage === "edges-home" && checks.solvedUpToAuf(s));
}

const pick = <T,>(xs: readonly T[], random: () => number): T => xs[Math.floor(random() * xs.length)];
const TOP = ["U", "U2", "U'"];
const SIDES = ["R", "L", "F", "B"];
/** The second layer's two inserts, at each of its four slots: they leave the first layer as it was. */
const INSERTS = ["", "y", "y2", "y'"].flatMap((y) => ["U R U' R' U' F' U F", "U' L' U L U F U' F'"].map((alg) => toFaceTurns(`${y} ${alg}`).moves));

/** The lesson's own algorithm, as turns. */
const lastLayer = (stepId: string, algId: string) => FOUR_LOOK_LL_CORNERS_FIRST.steps.find((s) => s.id === stepId)!.algs.find((a) => a.id === algId)!.alg.replace(/[()]/g, "");
const [SUNE, FLIP, SWAP, CYCLE] = [lastLayer("co", "sun"), lastLayer("eo", "oll28"), lastLayer("cp", "a-plus-b"), lastLayer("epll", "ua")];
/** What mixes a last-layer stage and all after it, leaving what's before it: twisted corners, flipped edges, corners moved, edges moved. */
const LAST_LAYER_MIX: Partial<Record<StageId, readonly string[]>> = {
  "corners-up": [SUNE, FLIP, SWAP, CYCLE],
  "edges-up": [FLIP, SWAP, CYCLE],
  "corners-home": [SWAP, CYCLE],
  "edges-home": [CYCLE],
};

/** Turns that mix everything the stage has yet to do, and nothing done before it. */
function mix(stage: StageId, random: () => number): State {
  let s = solvedState();
  const lastLayerMix = LAST_LAYER_MIX[stage];
  if (lastLayerMix) {
    for (let i = 0; i < 8; i++) s = applyMoves(applyMoves(s, pick(TOP, random)), pick(lastLayerMix, random));
    return applyMoves(s, pick(TOP, random));
  }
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
