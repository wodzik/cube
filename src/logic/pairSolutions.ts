/**
 * F2L of chosen slots (Steps → F2L), solved two ways:
 *
 *   together     every pair at once (multislotting), as short as it gets: with
 *                R U L — no regrips, the cube held as it is or after a y —
 *                and with F too (the pairs brought to the front), where that's shorter;
 *   pair by pair with your algorithms (each case's default), in the order
 *                that takes the fewest turns; a pair in no standard case goes
 *                in the shortest way.
 *
 * Searched with those faces only, most cases take milliseconds (the app limits
 * the rest: services/pairSolver); all six faces need tables that take seconds
 * to build, and rarely save a turn (`fewest`).
 * Outside React; the solver comes in as a port (logic/trainerSession).
 */

import { FRAMES, executionCost, type Face, type Frame, type Move, type StageDef, type State, applyMoves, checks, formatAlg, parseAlg, reframe, simplify, statesEqual, toFaceTurns } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeF2L } from "@wodzik/cubecore/cfop";
import type { SolverClient } from "@wodzik/cubecore/solve";
import { heldAlg } from "./frameView";
import type { TurningHand } from "./algCost";
import { algorithmsOf } from "./solveCases";
import { SLOTS, f2lStage } from "./trainerCatalog";

export type PairSolver = Pick<SolverClient, "stageSolve"> & Partial<Pick<SolverClient, "warmUp">>;

/** The any-face tables of these slots, built once and kept on the device (seconds the first time; at once after). */
export const keepTables = async (c: PairsToSolve, solver: Pick<SolverClient, "warmUp">): Promise<void> => {
  if (c.slots.length <= 2) await solver.warmUp([f2lStage(c.slots, c.free)]);
};

/** The F2L being solved: these slots, the others solved already or free. */
export interface PairsToSolve {
  /** The cube (physical). */
  from: State;
  frame: Frame;
  slots: readonly F2LSlot[];
  free: boolean;
  /** The hand the user turns with (default the right): which of the ways as short is offered. */
  hand?: TurningHand;
}

export interface TogetherSolution {
  alg: string;
  /** Face turns. */
  length: number;
  /** Turns only R, U and L: no regrip. */
  rul: boolean;
}

export interface PairStep {
  /** Null: not a pair — turns that bring the cross back (a D or B turn away). */
  slot: F2LSlot | null;
  /** "F2L 24"; null: no standard case — put in the shortest way. */
  name: string | null;
  alg: string;
  length: number;
}

export interface PairPlan {
  steps: PairStep[];
  length: number;
}

const RUL: Face[] = ["R", "U", "L"];
const RULF: Face[] = [...RUL, "F"];
/** As many of the shortest as are compared for how they turn. */
const COMPARED = 24;

/** The cross and these slots, turning only these faces. */
function pairsStage(slots: readonly F2LSlot[], moves: Face[]): StageDef {
  const cross = f2lStage([], true).pieces;
  const pieces = [...cross, ...slots.flatMap((s) => f2lStage([s], true).pieces.slice(4))];
  return { name: `pairs-${slots.join("")}-${moves.join("")}`, pieces, groups: pieces.slice(4).map((_, i) => [0, 1, 2, 3, 4 + i]), moves };
}

/** How a line turns (GLOSSARY: Execution cost), the y before it counted; one the model can't turn costs as two flicks a turn. */
const cost = (alg: string, turns: number, hand: TurningHand) => executionCost(alg, { hand, countAuf: true }) ?? turns * 2;

/** The cube turned this many quarters (y) before starting. */
const GRIPS = ["", "y", "y2", "y'"] as const;
const FRONT_AFTER: Face[] = ["F", "R", "B", "L"];
/** Round the cube: a y brings each slot to the place before it. */
const ROUND: F2LSlot[] = ["FL", "FR", "BR", "BL"];
const slotAfter = (slot: F2LSlot, quarters: number): F2LSlot => ROUND[(ROUND.indexOf(slot) - quarters + 4) % 4];

/** The pairs really out now: with the other slots "solved" one of those can be too, in the middle of an attempt. */
export function pairsOut({ from, frame, slots, free }: PairsToSolve): F2LSlot[] {
  const now = reframe(from, frame);
  return (free ? slots : SLOTS).filter((s) => !checks.pairSolved(now, s));
}

/** Nothing left to do. */
export const isDone = (c: PairsToSolve): boolean => pairsOut(c).length === 0 && checks.crossSolved(reframe(c.from, c.frame));

/** Every pair at once, shortest first. F only with one or two pairs out, none at all over three (the search could take minutes), or (three) not without a regrip. */
export async function solveTogether({ from, frame, slots, free, hand = "right" }: PairsToSolve, solver: PairSolver): Promise<TogetherSolution[]> {
  const counted = free ? slots : SLOTS;
  const out = pairsOut({ from, frame, slots, free });
  if (isDone({ from, frame, slots, free })) return [];
  if (out.length > 3) return [];
  const best = async (moves: Face[], quarters: number) => {
    const front = frame.face[FRONT_AFTER[quarters]];
    const grip = FRAMES.find((f) => f.face.D === frame.face.D && f.face.F === front)!;
    const stage = pairsStage(SLOTS.filter((s) => counted.some((c) => slotAfter(c, quarters) === s)), moves);
    const found = await solver.stageSolve(stage, from, { frame: grip, all: true, limit: COMPARED });
    return found
      .map((physical) => {
        const text = heldAlg(physical, grip);
        const alg = `${GRIPS[quarters]} ${text}`.trim();
        return { alg, length: physical.length, rul: moves === RUL, effort: cost(alg, physical.length, hand) };
      })
      .sort((a, b) => a.effort - b.effort)[0];
  };
  // F is for pairs in front: those at the back are turned there (left at the back, the search takes seconds
  // too), two on one side are tried both as they are and turned.
  const all = (...at: F2LSlot[]) => out.length > 0 && out.every((s) => at.includes(s));
  const gripsForF = all("BR", "BL") ? [2] : out.length === 2 && all("FR", "BR") ? [0, 1] : out.length === 2 && all("FL", "BL") ? [0, 3] : [0];
  const shorter = (a: Awaited<ReturnType<typeof best>>, b: typeof a) => a.length - b.length || a.effort - b.effort;
  const shortestOf = async (moves: Face[], grips: number[]) => (await Promise.all(grips.map((g) => best(moves, g)))).filter((x) => x !== undefined).sort(shorter)[0];
  const [noRegrip, withF] = await Promise.all([shortestOf(RUL, [0, 1]), out.length < 3 ? shortestOf(RULF, gripsForF) : undefined]);
  return [noRegrip, withF]
    .filter((x, i) => x !== undefined && (i === 0 || !noRegrip || x.length < noRegrip.length))
    .map((x) => ({ alg: x!.alg, length: x!.length, rul: x!.rul }))
    .sort((a, b) => a.length - b.length);
}

/** Every pair at once in the fewest turns of any face (one or two pairs). None while a pair of the
 * other slots is out, in the middle of an attempt: the search's tables don't cover it, so it could take minutes. */
export async function solveFewest({ from, frame, slots, free }: PairsToSolve, solver: PairSolver): Promise<TogetherSolution | null> {
  if (slots.length > 2) return null;
  if (!free && pairsOut({ from, frame, slots: SLOTS.filter((s) => !slots.includes(s)), free: true }).length > 0) return null;
  await solver.warmUp?.([f2lStage(slots, free)]).catch(() => undefined);
  const [moves] = await solver.stageSolve(f2lStage(slots, free), from, { frame, all: false, limit: 1 });
  return moves ? { alg: heldAlg(moves, frame), length: moves.length, rul: false } : null;
}

const ALL_TURNS: Move[] = (["U", "D", "R", "L", "F", "B"] as Face[]).flatMap((f) => parseAlg(`${f} ${f}2 ${f}'`));
/** As far as `wayBack` looks: a few thousand positions. */
const WAY_BACK = 3;

/** The fewest turns of any face (up to three) to the cross with these pairs in. */
function wayBack(state: State, kept: readonly F2LSlot[]): Move[] | null {
  const look = (s: State, left: number, last?: string): Move[] | null => {
    if (left === 0) return checks.crossSolved(s) && kept.every((k) => checks.pairSolved(s, k)) ? [] : null;
    for (const m of ALL_TURNS) {
      if (m.family === last) continue;
      const rest = look(applyMoves(s, [m]), left - 1, m.family);
      if (rest) return [m, ...rest];
    }
    return null;
  };
  for (let n = 1; n <= WAY_BACK; n++) {
    const found = look(state, n);
    if (found) return found;
  }
  return null;
}

const AUFS = ["", "U", "U2", "U'"];
const Y_TURNS = ["", "y", "y'", "y2"];
/** Back to the hold from any of the 24 ways an algorithm can leave the cube, the shortest first. */
const TURN_BACK = [...Y_TURNS, ...["x", "x'", "z", "z'", "x2"].flatMap((r) => Y_TURNS.map((y) => `${r} ${y}`.trim())).sort((a, b) => a.length - b.length)];

/** The algorithm as done from here (a U turn first, the cube turned back after) — if it puts the pair in and keeps `kept`. */
export function doneBy(state: State, slot: F2LSlot, kept: readonly F2LSlot[], alg: string): { alg: string; turns: Move[] } | null {
  for (const auf of AUFS) {
    try {
      const written = simplify(parseAlg(`${auf} ${alg}`));
      const { moves: turns, frame } = toFaceTurns(written);
      const after = applyMoves(state, turns);
      if (!checks.crossSolved(after) || ![slot, ...kept].every((s) => checks.pairSolved(after, s))) continue;
      const back = TURN_BACK.find((r) => toFaceTurns(r, frame).frame.id === FRAMES[0].id);
      if (back === undefined) continue;
      return { alg: `${formatAlg(written)} ${back}`.trim(), turns: simplify(turns) };
    } catch {
      // not an algorithm that can be read
    }
  }
  return null;
}

/**
 * Pair by pair with your algorithms, in the best order. In the middle of
 * putting one in (the cross open) that one is finished the shortest way
 * first; with the other slots solved, one that's out is put back too. A few
 * turns off with D or B: those back first. Null: further off than that.
 */
export async function solvePairByPair({ from, frame, slots, free }: PairsToSolve, solver: PairSolver): Promise<PairPlan | null> {
  const start = reframe(from, frame);

  const stepOf = async (state: State, slot: F2LSlot, kept: readonly F2LSlot[]): Promise<{ step: PairStep; after: State } | null> => {
    const match = checks.crossSolved(state) ? recognizeF2L(state, slot) : null;
    if (match && match !== "solved") {
      const kase = algorithmsOf({ kind: "f2l", name: match.id, slot });
      const variants = [...(kase?.algList ?? [])].sort((a, b) => Number(b.isDefault ?? false) - Number(a.isDefault ?? false));
      for (const alg of [...variants.map((v) => v.alg), match.alg]) {
        const done = doneBy(state, slot, kept, alg);
        if (done) return { step: { slot, name: match.id, alg: done.alg, length: done.turns.length }, after: applyMoves(state, done.turns) };
      }
    }
    const [moves] = await solver.stageSolve(pairsStage([...kept, slot], RULF), state, { all: false, limit: 1 });
    return moves ? { step: { slot, name: null, alg: formatAlg(moves), length: moves.length }, after: applyMoves(state, moves) } : null;
  };

  const plan = async (state: State, left: readonly F2LSlot[], kept: readonly F2LSlot[]): Promise<PairPlan | null> => {
    // A pair that's in by itself needs no step.
    const todo = left.filter((s) => !checks.pairSolved(state, s));
    const now = [...kept, ...left.filter((s) => !todo.includes(s))];
    if (todo.length === 0) return checks.crossSolved(state) ? { steps: [], length: 0 } : null;
    let best: PairPlan | null = null;
    for (const slot of todo) {
      const first = await stepOf(state, slot, now);
      if (!first || (best && first.step.length >= best.length)) continue;
      const rest = await plan(first.after, todo.filter((s) => s !== slot), [...now, slot]);
      if (!rest) continue;
      const length = first.step.length + rest.length;
      if (!best || length < best.length) best = { steps: [first.step, ...rest.steps], length };
    }
    return best;
  };
  const toDo = free ? slots : SLOTS;
  const direct = await plan(start, toDo, []);
  if (direct) return direct;
  // With the other slots in, if that's near; else the cross alone (the plan puts them back).
  const back = (free ? null : wayBack(start, SLOTS.filter((s) => !slots.includes(s)))) ?? wayBack(start, []);
  const rest = back && (await plan(applyMoves(start, back), toDo, []));
  return rest && { steps: [{ slot: null, name: null, alg: formatAlg(back), length: back.length }, ...rest.steps], length: back.length + rest.length };
}

/** What an F2L case's solutions are shown as. */
export interface F2LSolutions {
  /** How many pairs were asked for. */
  pairs: number;
  together: TogetherSolution[];
  /** Any face: only when that's shorter than every one of `together` (or there are none). */
  fewest: TogetherSolution | null;
  pairByPair: PairPlan | null;
}

/** The F2L of a trainer case, from this state on; null: another step. */
export const pairsOf = (c: { def: { id: string }; variant: string; slots: readonly F2LSlot[]; frame: Frame }, from: State, hand?: TurningHand): PairsToSolve | null =>
  c.def.id === "f2l" ? { from, frame: c.frame, slots: c.slots, free: c.variant === "free", hand } : null;

/**
 * Every way through, shown as each is found: pair by pair (at once), the
 * pairs together, then the fewest turns of any face (seconds, the first
 * time). `show` answers whether the rest is still wanted.
 */
export async function f2lSolutions(c: PairsToSolve, solver: PairSolver, show: (found: F2LSolutions) => boolean = () => true): Promise<F2LSolutions> {
  let found: F2LSolutions = { pairs: c.slots.length, together: [], fewest: null, pairByPair: await solvePairByPair(c, solver) };
  if (!show(found)) return found;
  found = { ...found, together: await solveTogether(c, solver) };
  if (!show(found)) return found;
  const fewest = await solveFewest(c, solver);
  if (fewest && fewest.length > 0 && found.together.every((s) => s.length > fewest.length)) found = { ...found, fewest };
  show(found);
  return found;
}

/** A way to hint from, turn by turn: where it starts, and its quarter turns by the faces as the cube is held there. */
export interface HintLine {
  from: State;
  turns: Move[];
}

const quarters = (turns: readonly Move[]): Move[] => turns.flatMap((m) => (Math.abs(m.amount) === 2 ? [{ ...m, amount: 1 }, { ...m, amount: 1 }] : [m]));

/**
 * The way to hint (its y counted in, so nothing has to be turned round). One
 * or two pairs: as short as any face allows — what the attempt is judged by;
 * more: the shortest known. Null: no way found.
 */
export async function hintLine(c: PairsToSolve, solver: PairSolver): Promise<HintLine | null> {
  const [together, fewest] = await Promise.all([solveTogether(c, solver), solveFewest(c, solver)]);
  const best = fewest && !together.some((s) => s.length === fewest.length) ? fewest : together[0];
  const alg = best?.alg ?? (await solvePairByPair(c, solver))?.steps.map((s) => s.alg).join(" ");
  const turns = alg ? simplify(toFaceTurns(alg).moves) : [];
  return turns.length ? { from: reframe(c.from, c.frame), turns: quarters(turns) } : null;
}

/** The line's next turn from here ("R2" where both quarters are left); null: the cube isn't on it, or it's done. */
export function nextTurn(line: HintLine, c: PairsToSolve): string | null {
  const now = reframe(c.from, c.frame);
  let s = line.from;
  for (let i = 0; i < line.turns.length; i++) {
    if (statesEqual(s, now)) return formatAlg(simplify(line.turns.slice(i, i + 2))).split(" ")[0];
    s = applyMoves(s, [line.turns[i]]);
  }
  return null;
}
