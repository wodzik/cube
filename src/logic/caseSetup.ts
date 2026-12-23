/**
 * Drilling a case on the cube itself ("Set up on cube"): the state to set the
 * cube to, when the case is done, and which of its algorithms did it.
 *
 * The case comes up as in a solve: last-layer cases at a random angle, and
 * whatever the step leaves open (the PLL under an OLL, the last layer above
 * an F2L pair, the last six edges under a CMLL) picked for the shortest way
 * there from where the cube is.
 *
 * States and moves are the cube's own (as it reports them); a Frame says how
 * it's held. Pure but for the solver, which comes in as a port.
 */

import { type Frame, FRAMES, IDENTITY_FRAME, type Move, type MoveFamily, SequenceTracker, type State, applyMove, applyMoves, checks, formatAlg, invert, parseAlg, solvedState, statesEqual, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { type F2LSlot, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import { cmll, cmllCaseState } from "@wodzik/cubecore/roux";
import type { SolverClient } from "@wodzik/cubecore/solve";
import type { AlgorithmCase } from "../types/algorithm";
import type { SolveRecord } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { type SequenceTarget, sequenceProgress } from "./cubecoreSequence";
import { algorithmKey, startsRotated } from "./algorithmTurns";
import { SLOT_SUBGROUP } from "./solveCases";
import { BOTTOM_COLOURS } from "./trainerCatalog";

/** The case lists a cube can be set up for. */
export interface SetupList {
  set: "oll" | "pll" | "cmll" | "f2l";
  /** F2L: the slot the pair goes into. */
  slot?: F2LSlot;
}

export function setupListOf(group: string, subgroup: string | null): SetupList | null {
  if (group === "oll" || group === "pll" || group === "cmll") return { set: group };
  if (group !== "f2l") return null;
  const slot = (Object.keys(SLOT_SUBGROUP) as F2LSlot[]).find((s) => SLOT_SUBGROUP[s] === subgroup);
  return slot ? { set: "f2l", slot } : null;
}

/** A case set up: where the attempt starts. */
export interface CaseSetup {
  list: SetupList;
  frame: Frame;
  caseState: State;
}

const AUFS = ["", "U", "U2", "U'"] as const;
const pick = <T,>(xs: readonly T[], random: () => number): T => xs[Math.floor(random() * xs.length)];
/** How many of the states a case can come up in are tried for the shortest way there. */
export const SETUP_CANDIDATES = 40;

// ─── done? ───

/** Is the step done (a last layer: up to its final U turn)? */
export function stepDone({ list, frame }: Pick<CaseSetup, "list" | "frame">, state: State): boolean {
  const s = view(state, frame);
  if (list.set === "cmll") return cmll(s);
  if (list.set === "pll") return checks.solvedUpToAuf(s);
  return checks.f2lSolved(s) && (list.set === "f2l" || checks.topOriented(s));
}

/** Moves made when the step was first done, or null. */
export function doneAfter(setup: CaseSetup, moves: readonly string[]): number | null {
  let s = setup.caseState;
  for (let i = 0; i < moves.length; i++) {
    s = applyMoves(s, moves[i]);
    if (stepDone(setup, s)) return i + 1;
  }
  return null;
}

// ─── the state to set up ───

/** The state `solution` (cross down) solves, up to `rest` — cross down too. */
const before = (solution: string, rest: State = solvedState()) => applyMoves(rest, invert(toFaceTurns(solution).moves));

/** States the case can come up in, cross (blocks) down; empty when it can't be made out. */
export function caseStates(list: SetupList, case_: AlgorithmCase, random: () => number = Math.random): State[] {
  const angle = pick(AUFS, random);
  const some = (make: () => State) => Array.from({ length: SETUP_CANDIDATES }, make);
  if (list.set === "pll") {
    const alg = PLL_CASES.find((c) => c.id === case_.name)?.alg;
    return alg ? AUFS.map((after) => before(`${angle} ${alg} ${after}`)) : [];
  }
  if (list.set === "oll") {
    const alg = OLL_CASES.find((c) => c.id === case_.name)?.alg;
    return alg ? some(() => before(`${angle} ${alg} ${pick(AUFS, random)} ${pick(PLL_CASES, random).alg} ${pick(AUFS, random)}`)) : [];
  }
  if (list.set === "cmll") {
    try {
      return some(() => applyMoves(cmllCaseState(case_.name, random), angle));
    } catch {
      return [];
    }
  }
  // F2L: from its own algorithms — the first that solves this slot's pair and leaves the rest alone.
  const slot = list.slot!;
  const variants = [getDefaultVariant(case_), ...case_.algList].filter((v) => !!v);
  for (const v of variants) {
    let s: State;
    try {
      s = before(v.alg);
    } catch {
      continue;
    }
    const pairs = checks.solvedPairs(s);
    if (!checks.crossSolved(s) || pairs.length !== 3 || pairs.includes(slot)) continue;
    return some(() => {
      const lastLayer = before(`${pick(AUFS, random)} ${pick(OLL_CASES, random).alg} ${pick(AUFS, random)} ${pick(PLL_CASES, random).alg} ${pick(AUFS, random)}`);
      return before(v.alg, lastLayer);
    });
  }
  return [];
}

export type SetupSolver = Pick<SolverClient, "solveBetween">;

/** The case set up from `from` with the fewest moves; null when it can't be made out. */
export async function planCaseSetup(list: SetupList, case_: AlgorithmCase, frame: Frame, from: State, solver: SetupSolver, random?: () => number): Promise<CaseSetup | null> {
  const states = caseStates(list, case_, random).map((s) => unreframe(s, frame));
  const paths = await Promise.all(states.map((s) => solver.solveBetween(from, s)));
  let best = -1;
  paths.forEach((p, i) => {
    if (p && (best < 0 || p.length < paths[best]!.length)) best = i;
  });
  return best < 0 ? null : { list, frame, caseState: states[best] };
}

// ─── following an algorithm, and telling which one was done ───

/** The frames the cube can be held in with the same bottom, `frame` first: a last-layer case can be turned to by the whole cube instead of an AUF. */
const holdsOf = (frame: Frame) => [frame, ...FRAMES.filter((f) => f !== frame && f.face.D === frame.face.D)];

const parsedAlgs = new Map<string, Move[] | null>();
function parsed(alg: string): Move[] | null {
  let moves = parsedAlgs.get(alg);
  if (moves === undefined) {
    try {
      moves = parseAlg(alg);
    } catch {
      moves = null;
    }
    parsedAlgs.set(alg, moves);
  }
  return moves;
}

/** Does `alg`, held in `hold`, do the step from `state`? */
function solves(setup: CaseSetup, alg: string, hold: Frame, state: State): boolean {
  const moves = parsed(alg);
  return !!moves?.length && stepDone(setup, applyMoves(state, toFaceTurns(moves, hold).moves));
}

/** `alg` with the AUF it needs from the case as set up, as the cube is held in `hold`; null when it doesn't solve it. */
function withAuf(setup: CaseSetup, alg: string, hold: Frame): string | null {
  for (const auf of AUFS) {
    if (!solves(setup, `${auf} ${alg}`, hold, setup.caseState)) continue;
    const [first, ...rest] = alg.trim().split(/\s+/);
    // One U turn, not two in a row.
    if (auf && /^U(2|3|2'|')?$/.test(first)) return [...canonical(parseAlg(`${auf} ${first}`)).map((m) => formatAlg([m])), ...rest].join(" ");
    return `${auf} ${alg}`.trim();
  }
  return null;
}

/** A sequence to follow, and where from. */
export interface Followed {
  notation: string;
  target: SequenceTarget;
}

/** `alg` from the case as set up, for each way the cube can be held to do it (as set up first). */
export function waysToDo(setup: CaseSetup, alg: string): Followed[] {
  return holdsOf(setup.frame).flatMap((hold) => {
    const notation = withAuf(setup, alg, hold);
    return notation ? [{ notation, target: { start: setup.caseState, frame: hold } }] : [];
  });
}

/** The ways of several algorithms, the same turns written differently once (the first). */
export function waysOf(setup: CaseSetup, algs: readonly string[]): Followed[] {
  const seen = new Set<string>();
  return algs
    .flatMap((alg) => waysToDo(setup, alg))
    .filter((w) => {
      const turns = formatAlg(canonical(toFaceTurns(w.notation, w.target.frame).moves));
      return !seen.has(turns) && !!seen.add(turns);
    });
}

/** Each way's tracker, with the moves it has been given: only new ones are pushed (hundreds of ways, asked at every move). */
const trackers = new WeakMap<Followed, { tracker: SequenceTracker; made: readonly string[] }>();
function progressOn(way: Followed, moves: readonly string[]): { undo: number; done: number } {
  let t = trackers.get(way);
  if (!t || t.made.length > moves.length || t.made.some((m, i) => m !== moves[i])) t = { tracker: new SequenceTracker(way.notation, way.target.start, { frame: way.target.frame }), made: [] };
  for (const m of moves.slice(t.made.length)) for (const move of parseAlg(m)) t.tracker.push(move);
  trackers.set(way, { tracker: t.tracker, made: moves });
  const p = t.tracker.progress;
  return { undo: p.undo.length, done: p.done };
}

/** More quarter turns than any algorithm has: your own way, no need to compare. */
const LONGEST = 60; // the longest in the sets: 46, and an AUF

/** More turns than this to take back: not a slip, another way of solving it. */
const SLIP = 3;

/**
 * The way the moves so far agree with: one of the drilled algorithm's (`ways`)
 * or else of the case's others (asked for only then). After a slip the one
 * it's the shortest way back to; null when the moves are none of them.
 */
export function wayFollowed(ways: readonly Followed[], moves: readonly string[], others: () => readonly Followed[] = () => []): Followed | null {
  if (!moves.length) return ways[0] ?? null;
  let best: { way: Followed; undo: number; done: number } | null = null;
  const look = (list: readonly Followed[]): Followed | null => {
    for (const way of list) {
      const { undo, done } = progressOn(way, moves);
      if (!undo) return way;
      if (!best || undo < best.undo || (undo === best.undo && done > best.done)) best = { way, undo, done };
    }
    return null;
  };
  const on = look(ways) ?? (moves.length <= LONGEST ? look(others()) : null);
  if (on) return on;
  const near = best as { way: Followed; undo: number } | null;
  return near && near.undo <= SLIP ? near.way : null;
}

const AXIS: Partial<Record<MoveFamily, number>> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };

/** Face turns with everything taken back cancelled — across turns of the opposite face too (R L R' = L). */
export function canonical(moves: readonly Move[]): Move[] {
  const groups: { axis: number | undefined; quarters: Map<MoveFamily, number> }[] = [];
  for (const m of moves) {
    const axis = AXIS[m.family];
    let g = groups.at(-1);
    if (!g || g.axis !== axis) groups.push((g = { axis, quarters: new Map() }));
    const q = (((g.quarters.get(m.family) ?? 0) + m.amount) % 4 + 4) % 4;
    if (q) g.quarters.set(m.family, q);
    else g.quarters.delete(m.family);
    if (!g.quarters.size) groups.pop();
  }
  return groups.flatMap((g) => [...g.quarters].map(([family, q]): Move => ({ family, amount: q === 3 ? -1 : (q as 1 | 2) })));
}

export interface CaseMatch {
  /** The algorithm done (index in the case's list); null: none of them. */
  variantIndex: number | null;
  /** Something was turned and taken back on the way. */
  hadErrors: boolean;
  /** Moves before the algorithm: the AUF. */
  auf: number;
}

/** U turns the attempt starts with. */
function leadingAuf(moves: readonly string[], frame: Frame): number {
  const n = moves.findIndex((m) => m[0] !== frame.face.U);
  return n < 0 ? moves.length : n;
}

/** Turns of the top face first in the run of top / bottom turns the moves start with (they commute). */
function topFirst(moves: readonly string[], frame: Frame): string[] {
  const top = frame.face.U;
  const n = moves.findIndex((m) => m[0] !== top && m[0] !== frame.face.D);
  const run = n < 0 ? moves : moves.slice(0, n);
  return [...run.filter((m) => m[0] === top), ...run.filter((m) => m[0] !== top), ...moves.slice(run.length)];
}

/** `alg` held in `hold` as the cube's own turns, without the top-face turn it starts with — that one can be merged into the AUF; null when it starts with none. */
function withoutFirstTop(alg: string, hold: Frame): string | null {
  const moves = parsed(alg);
  if (!moves?.length) return null;
  const turns = toFaceTurns(moves, hold).moves.map((m) => formatAlg([m]));
  const sorted = topFirst(turns, hold);
  const n = leadingAuf(sorted, hold);
  return n > 0 && n < sorted.length ? sorted.slice(n).join(" ") : null;
}

/** Do the moves follow `alg` from `start` without a turn off it? */
function followsCleanly(alg: string, start: State, frame: Frame, moves: readonly Move[]): boolean {
  const tracker = new SequenceTracker(alg, start, { frame });
  for (const m of moves) if (tracker.push(m).undo.length) return false;
  return tracker.progress.done > 0;
}

function cleanMatch(setup: CaseSetup, algs: readonly string[], order: readonly number[], made: readonly string[]): { index: number; auf: number; start: State } | null {
  if (made.length > LONGEST) return null;
  const moves = topFirst(made, setup.frame);
  const most = leadingAuf(moves, setup.frame);
  const turned = moves.map((m) => parseAlg(m));
  const starts = [setup.caseState];
  for (let i = 0; i < most; i++) starts.push(applyMoves(starts[i], moves[i]));
  for (const index of order)
    for (const hold of holdsOf(setup.frame)) {
      const bare = withoutFirstTop(algs[index], hold);
      const written: [string, Frame][] = [[algs[index], hold]];
      if (bare) written.push([bare, IDENTITY_FRAME]);
      for (const [alg, frame] of written)
        for (let auf = most; auf >= 0; auf--) {
          if (!solves(setup, alg, frame, starts[auf])) continue;
          if (followsCleanly(alg, starts[auf], frame, turned.slice(auf).flat())) return { index, auf: Math.min(auf, leadingAuf(made, setup.frame)), start: starts[auf] };
        }
    }
  return null;
}

/** Which of the case's algorithms the moves (up to the step done) were; `drilled` wins a tie. */
export function matchCase(setup: CaseSetup, algs: readonly string[], moves: readonly string[], drilled = 0): CaseMatch {
  // F2L: one starting with a rotation makes the same turns as one that doesn't; the cube can't tell, so the plain one is taken.
  const rotated = (i: number) => setup.list.set === "f2l" && startsRotated(algorithmKey("f2l", algs[i]) ?? "");
  const places = [...algs.keys()];
  const order = [drilled, ...places.filter((i) => !rotated(i)), ...places.filter(rotated)].filter((v, i, all) => v < algs.length && all.indexOf(v) === i);
  const clean = cleanMatch(setup, algs, order, moves);
  if (clean) return { variantIndex: clean.index, hadErrors: false, auf: clean.auf };
  const most = leadingAuf(moves, setup.frame);
  // With the slips taken out.
  const all = moves.flatMap((m) => parseAlg(m));
  const without = canonical(all);
  const quarters = (ms: readonly Move[]) => ms.reduce((n, m) => n + Math.abs(m.amount), 0);
  // (Nothing taken back: the same moves again.)
  const slipped = quarters(without) === quarters(all) ? null : cleanMatch(setup, algs, order, without.map((m) => formatAlg([m])));
  if (!slipped) return { variantIndex: null, hadErrors: true, auf: most };
  let auf = most;
  let s = setup.caseState;
  for (let i = 0; i <= most; i++) {
    if (statesEqual(s, slipped.start)) auf = i;
    if (i < most) for (const m of parseAlg(moves[i])) s = applyMove(s, m);
  }
  return { variantIndex: slipped.index, hadErrors: true, auf };
}

// ─── how the cube is held ───

/** Solves looked at for the colour you build on. */
const RECENT_SOLVES = 50;

/** The colour you usually build the cross (Roux: the blocks) on, from your latest solves; null without any. */
export function usualBottom(solves: readonly Pick<SolveRecord, "method" | "cfop" | "roux">[], method: "CFOP" | "Roux"): Frame["face"]["D"] | null {
  const counts = new Map<string, number>();
  let seen = 0;
  for (let i = solves.length - 1; i >= 0 && seen < RECENT_SOLVES; i--) {
    const s = solves[i];
    if (s.method !== method) continue;
    const face = (method === "CFOP" ? s.cfop?.find((b) => b.stage === "cross") : s.roux?.find((b) => b.stage === "fb"))?.detail?.[0];
    if (!face) continue;
    seen++;
    counts.set(face, (counts.get(face) ?? 0) + 1);
  }
  const [most] = [...counts].sort((a, b) => b[1] - a[1]);
  return BOTTOM_COLOURS.find(([f]) => f === most?.[0])?.[0] ?? null;
}
