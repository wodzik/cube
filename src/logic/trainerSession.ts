/**
 * A skill trainer's session, outside React: drawing a case, its optimal
 * solutions, judging an attempt (the verdict) and the ladder rule.
 * TrainersPage keeps the UI state and the cube; the solver comes in as a port
 * (the cubecore worker in the app, a fake in tests).
 */

import { type Frame, type Move, type State, applyMoves, solvedState, checks, encodeState, formatAlg, isSolved, parseAlg, toFaceTurns, unreframe, view as viewOf } from "@wodzik/cubecore/core";
import { type SolverClient, pocketGoalCase, pocketGoalDistance, pocketGoalSolutions, pocketWay } from "@wodzik/cubecore/solve";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { CMLL_CASES, cmllCaseState, recognizeCmll } from "@wodzik/cubecore/roux";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import type { Face } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../types/trainer";
import type { MoveRecord } from "../types/session";
import { type TrainerDef, f2lKeep, llCase, pocketColour } from "./trainerCatalog";
import { collapseIdenticalMoves, collapseToStm } from "./moveReduction";
import { heldAlg } from "./frameView";

export type TrainerSolver = Pick<SolverClient, "solveBetween" | "randomScramble" | "stageScramble" | "stageSolve" | "stageDistance">;

/** The case being trained, as drawn. */
export interface TrainerCase {
  def: TrainerDef;
  variant: string;
  slots: F2LSlot[];
  frame: Frame;
  bottom: Face;
  /** Optimal length it was drawn at (null: no level). */
  level: number | null;
  /** The case: the cube's physical state once the scramble is done. */
  caseState: State;
  /** The scramble, physical moves (empty in case mode). */
  scramble: Move[];
  virtual: boolean;
  cmllCase?: string;
}

/** What to draw: the trainer and its settings, or a past case again. */
export interface CaseSpec {
  def: TrainerDef;
  variant: string;
  slots: F2LSlot[];
  level: number | null;
  frame: Frame;
  /** Case mode (Recognize): shown on screen, no scramble. */
  virtual: boolean;
  /** Retry a past case: its state (and CMLL / LL case name). */
  retry?: { caseState: State; caseName?: string };
}

const BY_ALGORITHM = new Set(["cmll", "oll", "pll"]);

/** Draw a case and the scramble to it from `from` (the cube's state; solved in case mode). Throws when a stage has no case at the level. */
export async function drawCase(spec: CaseSpec, from: State, solver: TrainerSolver): Promise<TrainerCase> {
  const { def: d, variant: v, slots, level, frame, virtual } = spec;
  const scrambleTo = async (state: State) => (virtual ? [] : ((await solver.solveBetween(from, state)) ?? []));
  let caseState: State;
  let scramble: Move[];
  let cmllCase = spec.retry?.caseName;
  if (d.pocket) {
    // A 2x2 step: a position that far from it; on the cube, the shortest way there — which leaves the cube
    // turned as its fixed corner says, so the case is the cube as the scramble leaves it.
    const drawn = spec.retry?.caseState ?? pocketGoalCase(d.pocket, pocketColour(v, frame), level ?? 0);
    if (!drawn) throw new Error(`No ${d.label} case at ${level} moves`);
    // On the screen: the same cube reached by turns from solved (a drawn position's corners alone
    // may be a cube no turns make, edges counted — it would not be kept with the attempt).
    scramble = pocketWay(virtual ? solvedState() : from, drawn);
    caseState = applyMoves(virtual ? solvedState() : from, scramble);
  } else if (spec.retry) {
    caseState = spec.retry.caseState;
    scramble = await scrambleTo(caseState);
  } else if (d.id === "cmll") {
    const pool = CMLL_CASES.filter((c) => (v === "all" || c.group === v) && c.group !== "Solved");
    const kase = pool[Math.floor(Math.random() * pool.length)];
    cmllCase = kase.id;
    caseState = unreframe(cmllCaseState(kase.id), frame);
    scramble = await scrambleTo(caseState);
  } else if (d.id === "oll" || d.id === "pll") {
    const ll = llCase(d.id, v, frame);
    cmllCase = ll.caseId;
    caseState = ll.state;
    scramble = await scrambleTo(caseState);
  } else if (d.id === "f2l") {
    // At random the pairs can come out already in (one slot: now and then): nothing to solve, so again.
    const draw = () => solver.randomScramble({ preset: "f2l", keep: f2lKeep(slots, v === "free"), frame, from });
    const solved = (s: State) => slots.every((slot) => checks.pairSolved(viewOf(s, frame), slot));
    let r = await draw();
    for (let i = 0; i < 10 && solved(r.state); i++) r = await draw();
    caseState = r.state;
    scramble = r.moves;
  } else {
    const stage = d.stage(v, slots)!;
    const r = await solver.stageScramble({ stage, length: level!, frame, from });
    if (!r) throw new Error(`No ${d.label} case at ${level} moves`);
    caseState = r.state;
    scramble = r.moves;
  }
  return { def: d, variant: v, slots, frame, bottom: frame.face.D, level, caseState, scramble: virtual ? [] : scramble, virtual, cmllCase };
}

/** Optimal solutions of the case's step from `from`, as held. Algorithm steps (CMLL, OLL, PLL): the case's algorithm. */
export async function solutionsFrom(c: TrainerCase, from: State, limit: number, solver: TrainerSolver): Promise<string[]> {
  if (BY_ALGORITHM.has(c.def.id)) {
    try {
      const held = viewOf(from, c.frame);
      const m = c.def.id === "cmll" ? recognizeCmll(held) : c.def.id === "oll" ? recognizeOll(held) : recognizePll(held);
      if (m) {
        const alg = `${m.preAuf} ${m.alg}`.trim();
        if (c.def.id !== "pll") return [alg];
        // PLL ends with the cube solved: the last AUF too.
        const after = applyMoves(held, toFaceTurns(alg).moves);
        const auf = ["", "U", "U2", "U'"].find((u) => isSolved(u ? applyMoves(after, u) : after)) ?? "";
        return [`${alg} ${auf}`.trim()];
      }
      // Solved but for the AUF.
      for (const auf of ["U", "U2", "U'"]) if (c.def.id === "pll" && isSolved(applyMoves(held, auf))) return [auf];
      return [];
    } catch {
      return []; // not that step any more (e.g. F2L broken)
    }
  }
  // A 2x2 step: in R, U and F as the cube is — it isn't held by a frame.
  if (c.def.pocket) return pocketGoalSolutions(from, c.def.pocket, pocketColour(c.variant, c.frame), limit).map(formatAlg);
  const stage = c.def.stage(c.variant, c.slots);
  if (!stage) return [];
  const sols = await solver.stageSolve(stage, from, { frame: c.frame, all: limit > 1, limit });
  return sols.map((s) => heldAlg(s, c.frame));
}

export interface MoveVerdict {
  move: string;
  distBefore: number;
  distAfter: number;
  /** Didn't bring the step closer. */
  wasted: boolean;
}

export interface Verdict {
  attempt: TrainerAttempt;
  /** Move by move (empty when the step has no distance, or over 40 moves). */
  analysis: MoveVerdict[];
  optimalSolutions: string[];
}

export interface AttemptFacts {
  id: string;
  endedAt: number;
  timeMs: number;
  moves: MoveRecord[];
  hintUsed: boolean;
  recognitionMs?: number;
  cube?: string;
}

/** Judge a finished attempt against the case's optimum: the stored attempt, the move-by-move analysis, the solutions to show. */
export async function judgeAttempt(c: TrainerCase, facts: AttemptFacts, solver: TrainerSolver, solutionsShown: number): Promise<Verdict> {
  const solveMoves = facts.moves.map((m) => m.move);
  const collapsed = collapseIdenticalMoves(solveMoves);
  const counted = c.def.stm ? collapseToStm(solveMoves) : collapsed;
  const optimal = await solutionsFrom(c, c.caseState, solutionsShown, solver).catch(() => []);
  // Cases solved by algorithm: no optimum to measure against.
  const optimalLength = c.level ?? (BY_ALGORITHM.has(c.def.id) ? 0 : (optimal[0]?.split(" ").filter(Boolean).length ?? 0));
  const analysis: MoveVerdict[] = [];
  const stage = c.def.stage(c.variant, c.slots);
  if (c.def.pocket && collapsed.length <= 40) {
    const far = (s: State) => pocketGoalDistance(s, c.def.pocket!, pocketColour(c.variant, c.frame));
    let s = c.caseState;
    let before = far(s);
    for (const move of collapsed) {
      s = applyMoves(s, move);
      const after = far(s);
      analysis.push({ move, distBefore: before, distAfter: after, wasted: after >= before });
      before = after;
    }
  } else if (stage && collapsed.length <= 40) {
    let s = c.caseState;
    let before = await solver.stageDistance(stage, s, { frame: c.frame });
    for (const move of collapsed) {
      s = applyMoves(s, move);
      const after = await solver.stageDistance(stage, s, { frame: c.frame });
      analysis.push({ move: heldAlg(parseAlg(move), c.frame), distBefore: before, distAfter: after, wasted: after >= before });
      before = after;
    }
  }
  const attempt: TrainerAttempt = {
    id: facts.id,
    endedAt: facts.endedAt,
    type: c.def.id,
    face: c.bottom as TrainerAttempt["face"],
    slot: c.variant || undefined,
    slots: c.def.id === "f2l" ? c.slots : undefined,
    targetLength: c.level ?? 0,
    scramble: c.virtual ? "" : formatAlg(c.scramble),
    timeMs: facts.timeMs,
    moves: facts.moves,
    moveCount: counted.length,
    optimalLength,
    overhead: optimalLength ? counted.length - optimalLength : 0,
    wastedMoveCount: analysis.length ? analysis.filter((x) => x.wasted).length : undefined,
    hintUsed: facts.hintUsed || undefined,
    caseState: encodeState(c.caseState) ?? undefined,
    frameId: c.frame.id,
    virtual: c.virtual || undefined,
    recognitionMs: facts.recognitionMs,
    caseName: c.cmllCase,
    isDNF: false,
    cube: facts.cube,
  };
  return { attempt, analysis, optimalSolutions: optimal };
}

/** Ladder: level up after this many attempts at a level with at least this optimal rate. */
export const LADDER_WINDOW = 10;
export const LADDER_THRESHOLD = 0.8;

/**
 * Whether `history` earns a level up from `level` at trainer `type` (below
 * `maxLevel`). `variant`: only attempts at it count (a 2x2 step in any colour
 * is nearer than in one).
 */
export function earnsLevelUp(history: readonly TrainerAttempt[], type: string, level: number, maxLevel: number, variant?: string): boolean {
  if (level >= maxLevel) return false;
  const recent = history.filter((x) => x.type === type && x.targetLength === level && (variant === undefined || (x.slot ?? "") === variant)).slice(-LADDER_WINDOW);
  return recent.length >= LADDER_WINDOW && recent.filter((x) => x.overhead <= 0).length / recent.length >= LADDER_THRESHOLD;
}
