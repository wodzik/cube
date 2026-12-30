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

import { type PocketSet, isAngleSet, isOrientSet, isPocketSet, isShortLayerSet } from "./pocketSets";
import { type Frame, FRAMES, IDENTITY_FRAME, type Move, SequenceTracker, type State, applyMove, applyMoves, checks, formatAlg, invert, isPocketSolved, pocketFacelets, parseAlg, solvedState, statesEqual, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { type F2LSlot, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import { cmll, cmllCaseState } from "@wodzik/cubecore/roux";
import { type SolverClient, pocketWay } from "@wodzik/cubecore/solve";
import { caseList } from "../services/caseList";
import type { AlgorithmCase } from "../types/algorithm";
import type { SolveRecord } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { isDetour } from "./detour";
import { type SequenceTarget, sequenceProgress } from "./cubecoreSequence";
import { algorithmKey, startsRotated } from "./algorithmTurns";
import { AUFS, canonical } from "./turns";
import { SLOT_SUBGROUP } from "./solveCases";
import { BOTTOM_COLOURS } from "./trainerCatalog";

/** A 2x2's sets: each can be set up on its cube. */
export type PocketSetupSet = PocketSet;
/** A 2x2's list: its cube has no centres and isn't felt being turned as a whole — no hold is asked for, and a step is done however it is held. */
export const isPocketList = (list: Pick<SetupList, "set">): list is { set: PocketSetupSet } => isPocketSet(list.set);

/** The case lists a cube can be set up for. */
export interface SetupList {
  set: "oll" | "pll" | "cmll" | "f2l" | PocketSetupSet;
  /** F2L: the slot the pair goes into. */
  slot?: F2LSlot;
}

export function setupListOf(group: string, subgroup: string | null): SetupList | null {
  if (group === "oll" || group === "pll" || group === "cmll") return { set: group };
  if (isPocketSet(group)) return subgroup ? null : { set: group };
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

const pick = <T,>(xs: readonly T[], random: () => number): T => xs[Math.floor(random() * xs.length)];
/** How many of the states a case can come up in are tried for the shortest way there. */
export const SETUP_CANDIDATES = 40;

// ─── done? ───

/** Is the step done (a last layer: up to its final U turn)? */
export function stepDone({ list, frame }: Pick<CaseSetup, "list" | "frame">, state: State): boolean {
  // A 2x2: Ortega's OLL — the top one colour over the side made; the others — solved.
  if (isPocketList(list)) return isOrientSet(list.set) ? topAndBottomWhole(state) : isPocketSolved(state);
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
  if (isPocketList(list)) return pocketCaseStates(list, case_, random);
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

const whole = (facelets: string, side: number) => /^(.)\1{3}$/.test(facelets.slice(side * 4, side * 4 + 4));
/** A 2x2's bottom of one colour (facelets U R F D L B). */
const bottomWhole = (state: State) => whole(pocketFacelets(state), 3);
/** A 2x2's bottom one colour but for one sticker: a layer with a corner twisted where it sits, as TCLL begins, or with a corner of the top in one's place, as LS does. */
const bottomTwisted = (state: State) => {
  const bottom = [...pocketFacelets(state).slice(12, 16)];
  return bottom.some((colour) => bottom.filter((c) => c === colour).length === 3);
};
/**
 * A 2x2's top and bottom each of one colour — as its cube reports itself: a
 * corner of the bottom never leaves its place in that, so the side a case is
 * set up over stays the bottom however the cube is turned in the hands. (Not
 * any two sides across: an algorithm passes through those on its way.)
 */
const topAndBottomWhole = (state: State) => {
  const f = pocketFacelets(state);
  return whole(f, 0) && whole(f, 3);
};

/** A 2x2 case's states, the side made first down: the position its default algorithm does, at any turn of the top. */
function pocketCaseStates(list: { set: PocketSetupSet }, case_: AlgorithmCase, random: () => number): State[] {
  const alg = getDefaultVariant(case_)?.alg.replace(/[()[\]]/g, " ").trim();
  if (!alg) return [];
  try {
    // (The side made not whole: the algorithm isn't this case's — one edited into another.)
    // (Ortega by angle: the position as the algorithm begins and no other turn of the top — the angle is the case.)
    const angles = isAngleSet(list.set) ? [""] : AUFS;
    if (!isOrientSet(list.set)) {
      // (The last turn of the top is the top's as the algorithm began: after the whole-cube turns it made, undone.)
      const level = formatAlg(invert(parseAlg(alg).filter((m) => "xyz".includes(m.family))));
      const begins = isShortLayerSet(list.set) ? bottomTwisted : bottomWhole;
      return angles.flatMap((angle) => AUFS.map((after) => before(`${angle} ${alg} ${level} ${after}`))).filter((s) => !isPocketSolved(s) && begins(s));
    }
    // Ortega's OLL: what it leaves — any of the PBL's cases (or none), at any turn — under it.
    const rests = ["", ...pocketRestAlgs()];
    return Array.from({ length: SETUP_CANDIDATES }, () => {
      const rest = before(`${pick(AUFS, random)} ${pick(rests, random)} ${pick(AUFS, random)}`);
      // (The algorithm by itself: a whole-cube turn it ends with isn't the rest's.)
      return before(`${pick(angles, random)} ${alg}`, rest);
      // The side made the cube's own bottom (an algorithm that turns the cube over has it elsewhere, and the step would never be told done), and no other side whole to take for it.
    }).filter((s) => /^.{12}DDDD/.test(pocketFacelets(s)) && [0, 1, 2, 4, 5].every((side) => !whole(pocketFacelets(s), side)));
  } catch {
    return [];
  }
}
/** Ortega's PBL algorithms, as the user has them. */
const pocketRestAlgs = (): string[] =>
  caseList("2x2-ortega-pbl")
    .cases()
    .flatMap((c) => getDefaultVariant(c)?.alg.replace(/[()[\]]/g, " ").trim() || []);

export type SetupSolver = Pick<SolverClient, "solveBetween">;

/** A 2x2's way between two positions: the same cube however it is turned (cubecore `pocketWay`). */
export const pocketSetupSolver: SetupSolver = {
  solveBetween: async (from, to) => {
    try {
      return pocketWay(from, to);
    } catch {
      return null;
    }
  },
};

/** The case set up from `from` with the fewest moves; null when it can't be made out. */
export async function planCaseSetup(list: SetupList, case_: AlgorithmCase, frame: Frame, from: State, solver: SetupSolver, random?: () => number): Promise<CaseSetup | null> {
  const states = caseStates(list, case_, random).map((s) => unreframe(s, frame));
  const paths = await Promise.all(states.map((s) => solver.solveBetween(from, s)));
  let best = -1;
  paths.forEach((p, i) => {
    if (p && (best < 0 || p.length < paths[best]!.length)) best = i;
  });
  if (best < 0) return null;
  // A 2x2 is led to the case turned as its cube reports it (a corner kept in place): the state its moves are then made from.
  return { list, frame, caseState: isPocketList(list) ? applyMoves(from, paths[best]!) : states[best] };
}

// ─── following an algorithm, and telling which one was done ───

/** The frames the cube can be held in with the same bottom, `frame` first: a last-layer case can be turned to by the whole cube instead of an AUF. */
const holdsOf = (frame: Frame) => [frame, ...FRAMES.filter((f) => f !== frame && f.face.D === frame.face.D)];
/** A 2x2's: any — the side a case is over is where its algorithm left it (one that turns the cube over: on top). The same bottom first. */
const pocketHolds = [...holdsOf(IDENTITY_FRAME), ...FRAMES.filter((f) => f.face.D !== IDENTITY_FRAME.face.D)];
const holdsFor = (setup: Pick<CaseSetup, "list" | "frame">) => (isPocketList(setup.list) ? pocketHolds : holdsOf(setup.frame));
/** A 2x2's step that ends solved: an algorithm does it up to a last turn of the top. */
const endsWithTurn = (list: SetupList) => isPocketList(list) && !isOrientSet(list.set);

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
  if (!moves?.length) return false;
  const after = applyMoves(state, toFaceTurns(moves, hold).moves);
  // (A 2x2 solved but for a turn of the top: the algorithm did the case — the turn is the attempt's, not its.)
  return endsWithTurn(setup.list) ? AUFS.some((auf) => isPocketSolved(applyMoves(after, toFaceTurns(auf, hold).moves))) : stepDone(setup, after);
}

const LAST_TURNS = ["", ...["U", "F", "R", "D", "B", "L"].flatMap((f) => [f, `${f}2`, `${f}'`])];

/** An AUF and the algorithm after it: one U turn, not two in a row, where the algorithm begins with one. */
function aufThen(auf: string, alg: string): string {
  const [first, ...rest] = alg.trim().split(/\s+/);
  return auf && /^U(2|3|2'|')?$/.test(first ?? "") ? [...canonical(parseAlg(`${auf} ${first}`)).map((m) => formatAlg([m])), ...rest].join(" ") : `${auf} ${alg}`.trim();
}

/** `alg` with the AUF it needs from the case as set up, as the cube is held in `hold`; null when it doesn't solve it. */
function withAuf(setup: CaseSetup, alg: string, hold: Frame): string | null {
  // (Ortega by angle: as written or not at all — a turn of the top before it would be another side's algorithm; some hold does it so.)
  for (const auf of isPocketList(setup.list) && isAngleSet(setup.list.set) ? [""] : AUFS) {
    if (!solves(setup, `${auf} ${alg}`, hold, setup.caseState)) continue;
    const written = aufThen(auf, alg);
    if (!endsWithTurn(setup.list)) return written;
    // A 2x2: with the last turn of the top that leaves it solved — the attempt ends there.
    // (After an algorithm's own x or z the top has another name: the side whose turn it is, U first.)
    const last = LAST_TURNS.find((turn) => isPocketSolved(applyMoves(setup.caseState, toFaceTurns(`${written} ${turn}`, hold).moves))) ?? "";
    if (!last) return written;
    // (One turn of the top with the algorithm's own last one, or none where they undo each other.)
    const tokens = written.split(/\s+/);
    const end = tokens.at(-1)!;
    return /^U(2|3|2'|')?$/.test(end) && tokens.length > 1 ? [...tokens.slice(0, -1), ...canonical(parseAlg(`${end} ${last}`)).map((m) => formatAlg([m]))].join(" ") : `${written} ${last}`;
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
  return holdsFor(setup).flatMap((hold) => {
    const notation = withAuf(setup, alg, hold);
    return notation ? [{ notation, target: { start: setup.caseState, frame: hold, ...(isPocketList(setup.list) ? { pocket: true } : {}) } }] : [];
  });
}

/** The ways of several algorithms, the same turns written differently once (the first). */
export function waysOf(setup: CaseSetup, algs: readonly string[]): Followed[] {
  const seen = new Set<string>();
  return algs
    .flatMap((alg) => waysToDo(setup, alg))
    .filter((w) => {
      const turns = formatAlg(canonical(toFaceTurns(w.notation, w.target.frame, { pocket: w.target.pocket }).moves));
      return !seen.has(turns) && !!seen.add(turns);
    });
}

/** Each way's tracker, with the moves it has been given: only new ones are pushed (hundreds of ways, asked at every move). */
const trackers = new WeakMap<Followed, { tracker: SequenceTracker; made: readonly string[] }>();
function progressOn(way: Followed, moves: readonly string[]): { undo: number; done: number } {
  let t = trackers.get(way);
  if (!t || t.made.length > moves.length || t.made.some((m, i) => m !== moves[i])) t = { tracker: new SequenceTracker(way.notation, way.target.start, { frame: way.target.frame, pocket: way.target.pocket }), made: [] };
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

/**
 * `alg` held in `hold` as the cube's own turns, without the top-face turn it starts with — that one can be merged into the AUF; null when it starts with none.
 * (`pocket`: as a 2x2 reports them — its top's turns come as U only where its own top or bottom is up.)
 */
function withoutFirstTop(alg: string, hold: Frame, pocket: boolean): string | null {
  const moves = parsed(alg);
  if (!moves?.length) return null;
  if (pocket && hold.face.U !== "U" && hold.face.U !== "D") return null;
  const turns = toFaceTurns(moves, hold, { pocket }).moves.map((m) => formatAlg([m]));
  const sorted = pocket ? turns : topFirst(turns, hold);
  const n = leadingAuf(sorted, pocket ? IDENTITY_FRAME : hold);
  return n > 0 && n < sorted.length ? sorted.slice(n).join(" ") : null;
}

/**
 * Do the moves follow `alg` from `start` without a turn off it?
 * (`pocket`: by the turns a 2x2 reports. After the algorithm's last one the top's own turns may follow — the attempt's,
 * and to the cube the turns of whichever face its top then is: turns of one face.)
 */
function followsCleanly(alg: string, start: State, frame: Frame, moves: readonly Move[], pocket: boolean): boolean {
  const tracker = new SequenceTracker(alg, start, { frame, pocket });
  for (const [i, m] of moves.entries()) {
    if (!tracker.push(m).undo.length) continue;
    return pocket && tracker.progress.done === tracker.progress.total && moves.slice(i).every((r) => r.family === m.family);
  }
  return tracker.progress.done > 0;
}

function cleanMatch(setup: CaseSetup, algs: readonly string[], order: readonly number[], made: readonly string[]): { index: number; auf: number; start: State } | null {
  if (made.length > LONGEST) return null;
  const moves = topFirst(made, setup.frame);
  // (Ortega by angle: an algorithm as written and no other — with a turn of the top before it, it would be another side's.)
  const asWritten = isPocketList(setup.list) && isAngleSet(setup.list.set);
  const most = asWritten ? 0 : leadingAuf(moves, setup.frame);
  const turned = moves.map((m) => parseAlg(m));
  const starts = [setup.caseState];
  for (let i = 0; i < most; i++) starts.push(applyMoves(starts[i], moves[i]));
  const pocket = isPocketList(setup.list);
  for (const index of order)
    for (const hold of holdsFor(setup)) {
      const bare = withoutFirstTop(algs[index], hold, pocket);
      const written: [string, Frame][] = [[algs[index], hold]];
      if (bare && !asWritten) written.push([bare, IDENTITY_FRAME]);
      for (const [alg, frame] of written)
        for (let auf = most; auf >= 0; auf--) {
          if (!solves(setup, alg, frame, starts[auf])) continue;
          if (followsCleanly(alg, starts[auf], frame, turned.slice(auf).flat(), pocket)) return { index, auf: Math.min(auf, leadingAuf(made, setup.frame)), start: starts[auf] };
        }
      // A 2x2 held with another side up: its top's turns come as that side's, or as U with the cube then read another way — the AUF is followed with the algorithm, as one.
      if (!pocket || asWritten || hold.face.U === "U") continue;
      for (const turn of AUFS) {
        if (!turn) continue;
        const whole = aufThen(turn, algs[index]!);
        if (!solves(setup, whole, hold, setup.caseState) || !followsCleanly(whole, setup.caseState, hold, turned.flat(), pocket)) continue;
        // (The AUF's own turns: the first face's, one or two of them.)
        const run = made.findIndex((m) => m[0] !== made[0]![0]);
        return { index, auf: Math.min(run < 0 ? made.length : run, turn === "U2" ? 2 : 1), start: setup.caseState };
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
  // (A 2x2's last turns of the top are the attempt's, not an algorithm's.)
  if (endsWithTurn(setup.list)) {
    let to = moves.length;
    while (to > 1 && moves[to - 1]![0] === setup.frame.face.U) to--;
    moves = moves.slice(0, to);
  }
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

/** A way this many turns shorter than the algorithm isn't the algorithm. */
export const POCKET_SHORTER = 3;

/**
 * A 2x2's attempt that wasn't told to be one of the case's algorithms, taken
 * for the drilled one by its turns (those of the top at the ends aside):
 * "other" — far fewer than it has, another way; "slipped" — far more (a
 * detour's measure); else "clean". (Another of the case's algorithms, of
 * another length and not told: not the drilled one's time — "other".)
 */
export function pocketAttempt(alg: string, moves: readonly string[]): "clean" | "slipped" | "other" {
  const top = (m: Move) => m.family === "U" || m.family === "D";
  const own = (ms: Move[]) => {
    let from = 0;
    let to = ms.length;
    while (from < to && top(ms[from]!)) from++;
    while (to > from && top(ms[to - 1]!)) to--;
    return to - from;
  };
  try {
    const turnsOf = (a: string) => own(toFaceTurns(parseAlg(a.replace(/[()[\]]/g, " "))).moves);
    const length = turnsOf(alg);
    const made = own(canonical(moves.flatMap((m) => parseAlg(m))));
    if (made <= length - POCKET_SHORTER) return "other";
    return isDetour(made, length) ? "slipped" : "clean";
  } catch {
    return "other";
  }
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
