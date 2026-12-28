/**
 * Step tags (GLOSSARY): how each stage of a CFOP solve went, against its
 * reference solution —
 *
 *   clean      as many moves as the reference
 *   brilliant  fewer — or the next pair(s) done along with it for no more than
 *              they'd take by themselves (7 turns each: a pair's usual algorithm)
 *   detour     a lot more (×1.6 and at least 4 over); never for an algorithm
 *              of the case's set done straight — that's just "+N". With the
 *              next pair(s) gone in too: a lot more than the reference and
 *              what those pairs are worth (each at least 7, and no less than
 *              the reference)
 *   no-pause   recognised within 200 ms of the previous stage (not the cross, nor a first stage)
 *   stumble    at most half the turning speed of the whole solve — never a
 *              brilliant step: the time went into finding it
 *
 * The reference: the shortest algorithm the case has in its set (yours
 * included, with the AUF this cube needs) that uses no M / S / E; a shorter
 * one that does is only mentioned (`sliceAlg`) — shorter, not easier. The
 * cross, and a pair that is none of the sets' cases: the solver's shortest
 * (asked of the worker — solverRequests).
 *
 * Each algorithm is tried on the stage's actual start state, in the grip
 * the stage was started in (gyroscope; else cross down) — after a y too, and
 * for a pair every slot's algorithms — so a wrong entry in a set can't
 * become a reference, doing it from another side costs nothing, and the
 * algorithm reads as the set writes it.
 *
 * The tags are a matter of moves. What to do instead is a matter of turning:
 * given the turning hand, each way gets its execution cost (GLOSSARY), and the
 * set's **easiest** one that does the stage — the lowest cost, not the fewest
 * moves — is found too. A last-layer algorithm's AUF isn't part of its cost;
 * a pair's U turns and rotations are.
 *
 * Computed when a solve is opened, never stored. PURE FUNCTIONS.
 */

import { FRAMES, type Face, type Frame, type Move, type StageDef, type State, applyMoves, checks, effectKey, formatAlg, moveCount, moveKind, parseAlg, simplify, toFaceTurns, transformMoves, view } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS, type F2LSlot } from "@wodzik/cubecore/cfop";
import { type CostRule, type TurningHand, algCost } from "./algCost";
import { DETOUR_MIN_OVER, DETOUR_RATIO } from "./detour";
import type { SolveRecord } from "../types/solve";
import { SLOT_SUBGROUP, type StageCase, algorithmsOf, isRealCase, stageStartOf } from "./solveCases";
import type { StageTiming } from "./stageDetection/stageTiming";
import type { StageBoundary } from "./stageDetection/types";
import { frameForBottom } from "./trainerCatalog";

export type MoveTag = "clean" | "brilliant" | "detour";
export type TimeTag = "no-pause" | "stumble";
export type StepTag = MoveTag | TimeTag;

/** A way to do the stage, its AUF included. */
export interface StepSolution {
  /** As the cube is held in `hold`. */
  moves: Move[];
  /** The grip it starts in (canonical letter → physical face). */
  hold: Frame;
  /** Turns (a wide move is one; with M / S / E, each of those is one too). */
  length: number;
  /** Of those, the U turn before a last-layer algorithm (its pre-AUF). */
  preAufTurns?: number;
  /** Its execution cost for the turning hand; unset: not asked for, or none to give. */
  cost?: number;
  /** The set's algorithm it is (algorithmKey), whatever U turn or rotation leads to it here; unset: the solver's. */
  of?: string;
}

/** How a stage's ways are costed (logic/algCost): the last layer's without their AUF. */
export const stageCostRule = (kind: StageCase["kind"]): CostRule => (kind === "oll" || kind === "pll" || kind === "cmll" ? "last-layer" : "whole");

function costed<T extends StepSolution | null>(s: T, rule: CostRule, hand: TurningHand | undefined): T {
  if (!s || !hand) return s;
  const cost = algCost(formatAlg(s.moves), rule, hand);
  return cost === null ? s : { ...s, cost };
}

export interface StepVerdict {
  /** Moves the stage took — a slice counted once when it was done with an algorithm that has them. */
  count: number;
  /** Of those, the U turns before a last-layer algorithm: shown apart ("1 + 7"), held against nobody. */
  preAufTurns: number;
  /** Null: none known (or the solver is still at it). */
  reference: StepSolution | null;
  moveTag: MoveTag | null;
  /** Moves over the reference (0 when not — or when the next pair came along with it and it's no detour). */
  over: number;
  /** The pairs after it that went in with it (an XCross: 1) — none: left out. */
  taken?: number;
  /** With those pairs: the solver's shortest way through the step and them together (an XCross's shortest) — when it has answered. */
  withTaken?: StepSolution;
  timeTags: TimeTag[];
  /** An algorithm with M / S / E shorter than the reference and than what was done. */
  sliceAlg: StepSolution | null;
  /** The stage began with a U turn, and this algorithm of the set needed none (as the cube was held, no y either) — no longer than the reference's, nor than what was done. */
  direct: StepSolution | null;
  /** The set's algorithm that does the stage at the lowest execution cost (it may be longer than the reference). Null: no turning hand given, or no algorithm of the set with a cost does it. */
  easiest: StepSolution | null;
}

/** A solution's turns without its pre-AUF. */
export const bodyLength = (s: StepSolution): number => s.length - (s.preAufTurns ?? 0);

export { DETOUR_MIN_OVER, DETOUR_RATIO };
/** What a pair takes by itself, about: a step the next pair went in with is brilliant up to this many turns more for each. */
export const PAIR_WORTH = 7;
export const NO_PAUSE_MS = 200;
export const STUMBLE_TPS_RATIO = 0.5;
const MIN_TIMED_MOVES = 2;

const PAIR_STAGES = ["f2l-1", "f2l-2", "f2l-3", "f2l-4"];
const SLOTS: F2LSlot[] = ["FR", "FL", "BL", "BR"];
const NONE: Move[][] = [[]];
const AUFS: Move[][] = ["", "U", "U2", "U'"].map((a) => parseAlg(a));
const YS: Move[][] = ["", "y", "y'", "y2"].map((a) => parseAlg(a));

const isSlice = (m: Move) => moveKind(m) === "slice";

// ─── references from the case's set ───

/** The slot of `to` that is `slot` in `from`. */
function slotIn(slot: F2LSlot, from: Frame, to: Frame): F2LSlot {
  const faces = ([slot[0], slot[1]] as Face[]).map((f) => from.face[f]);
  return SLOTS.find((s) => faces.includes(to.face[s[0] as Face]) && faces.includes(to.face[s[1] as Face]))!;
}

/** Is the stage done in `s`, coming from `before` (both as held, cross down)? `slot`: the pair's, as held. */
function stageDone(kind: StageCase["kind"], slot: F2LSlot | undefined, before: State, s: State): boolean {
  if (kind === "oll") return checks.f2lSolved(s) && checks.topOriented(s);
  if (kind === "pll") return checks.solvedUpToAuf(s);
  if (!slot || !checks.crossSolved(s)) return false;
  const solved = new Set(checks.solvedPairs(s));
  return solved.has(slot) && checks.solvedPairs(before).every((p) => solved.has(p));
}

/** Parts as one, without the U turns and rotations that only end it (the stage is done before them). */
function written(...parts: Move[][]): Move[] {
  const moves = simplify(parts.flat());
  // The U face by its centre: after an x, a turn written U is another face's.
  const endsItOnly = (m: Move) => moveKind(m) === "rotation" || (moveKind(m) === "face" && toFaceTurns(moves).moves.at(-1)?.family === "U");
  while (moves.length && endsItOnly(moves[moves.length - 1])) moves.pop();
  return moves;
}

/** An algorithm without the U turns it's written with first (every U turn is tried before it anyway). */
function withoutAuf(alg: Move[]): Move[] {
  const from = alg.findIndex((m) => m.family !== "U" && m.family !== "y");
  return from < 0 ? [] : [...alg.slice(0, from).filter((m) => m.family === "y"), ...alg.slice(from)];
}

/** An algorithm of a set, its AUF left out. */
interface SetAlg {
  moves: Move[];
  /** The algorithm itself, as one text for every way of writing it with another AUF. */
  key: string;
  /** Turns, each slice one. */
  length: number;
  slices: boolean;
  /** Its face turns as runs on one axis, from each side (YS), without a U turn first — worked out when asked for. */
  sides?: AxisRun[][];
  /** effectKey from each side — worked out when asked for. */
  effects?: Set<string>;
}

const known = new Map<string, SetAlg | null>();
function setAlg(text: string): SetAlg | null {
  let alg = known.get(text);
  if (alg === undefined) {
    try {
      const moves = written(withoutAuf(parseAlg(text.replace(/[()]/g, " "))));
      alg = moves.length ? { moves, key: formatAlg(moves), length: moveCount(moves, "stm"), slices: moves.some(isSlice) } : null;
    } catch {
      alg = null;
    }
    known.set(text, alg);
  }
  return alg;
}

/** A set's algorithm as StepSolution.of names it (null: not one that reads). */
export const algorithmKey = (text: string): string | null => setAlg(text)?.key ?? null;

/**
 * Is this way the algorithm `text` (as a set writes it)? By the set's
 * algorithm it came from, or by the line itself: a pair's sets write one
 * algorithm with a y in one slot and without in another, and the line found
 * through the one is the other's.
 */
export function isAlgorithm(way: StepSolution, text: string): boolean {
  const key = algorithmKey(text);
  return key !== null && (key === way.of || key === algorithmKey(formatAlg(way.moves)));
}

/** The algorithms of a case, shortest first; a pair's from every slot's set (the same case, from another side). */
function candidates(c: StageCase): SetAlg[] {
  const cases = c.kind === "f2l" ? SLOTS.map((slot) => algorithmsOf({ ...c, slot })) : c.kind === "af2l" ? SLOTS.map((slot) => algorithmsOf({ ...c, subgroup: SLOT_SUBGROUP[slot] })) : [algorithmsOf(c)];
  const texts = new Set(cases.flatMap((k) => k?.algList.map((v) => v.alg) ?? []));
  return [...texts].map(setAlg).filter((x): x is SetAlg => x !== null).sort((x, y) => x.length - y.length);
}

/**
 * The case's shortest algorithms that do this stage: without slices, and
 * with. Last layer: the side is found by a U turn or by a y. A stage that
 * began with a U turn (`turnedU`) is compared with U turn + algorithm (the
 * turn its pre-AUF), one that didn't with the algorithm alone — neither way
 * is held against it. `direct`: an algorithm that needed no U turn first.
 */
function shortestOfSet(c: StageCase, algs: readonly SetAlg[], physical: State, frame: Frame, hold: Frame, turnedU: boolean): { plain: StepSolution | null; slice: StepSolution | null; direct: StepSolution | null } {
  const start = view(physical, hold);
  const slot = c.slot && slotIn(c.slot, frame, hold);
  const pair = c.kind === "f2l" || c.kind === "af2l";
  const best: Record<"plain" | "slice" | "direct", (StepSolution & { rotations: number }) | null> = { plain: null, slice: null, direct: null };
  for (const { moves: alg, length: body, slices, key: of } of algs) {
    const kind = slices ? "slice" : "plain";
    // Without the U turn the stage began with: the plain algorithms only.
    if (!pair && turnedU && !slices && !(best.direct && best.direct.length <= body)) {
      // No y either: a y for a U turn is one setting-up for another.
      const moves = written([], [], alg);
      const length = moveCount(moves, "stm");
      if (length > 0 && stageDone(c.kind, slot, start, applyMoves(start, toFaceTurns(moves).moves))) best.direct = { moves, length, hold, of, rotations: moves.length - length };
    }
    if (best[kind] && best[kind].length < body) continue;
    for (const auf of pair ? AUFS : turnedU ? AUFS.slice(1) : NONE) {
      for (const y of YS) {
        const moves = written(auf, y, alg);
        const length = moveCount(moves, "stm");
        const rotations = moves.length - length;
        const b = best[kind];
        if (length === 0 || (b && (b.length < length || (b.length === length && b.rotations <= rotations)))) continue;
        if (stageDone(c.kind, slot, start, applyMoves(start, toFaceTurns(moves).moves))) best[kind] = { moves, length, hold, of, rotations, ...(!pair && auf.length ? { preAufTurns: 1 } : {}) };
      }
    }
  }
  const plainly = (b: (StepSolution & { rotations: number }) | null): StepSolution | null => b && { moves: b.moves, length: b.length, hold: b.hold, of: b.of, ...(b.preAufTurns ? { preAufTurns: b.preAufTurns } : {}) };
  return { plain: plainly(best.plain), slice: plainly(best.slice), direct: plainly(best.direct) };
}

/**
 * The case's algorithm that does this stage at the lowest execution cost,
 * from any side (a U turn, a y, both). Of two that cost the same the shorter
 * (a pre-AUF aside), then the one with fewer rotations: in the last layer a U turn or a y first
 * costs nothing, so the same algorithm is found from several sides, and it's
 * to be written as the shortest is.
 */
function easiestOfSet(c: StageCase, algs: readonly SetAlg[], physical: State, frame: Frame, hold: Frame, hand: TurningHand): StepSolution | null {
  const start = view(physical, hold);
  const slot = c.slot && slotIn(c.slot, frame, hold);
  const pair = c.kind === "f2l" || c.kind === "af2l";
  const rule = stageCostRule(c.kind);
  let best: (StepSolution & { cost: number; rotations: number; body: number }) | null = null;
  for (const { moves: alg, key: of } of algs)
    // Every U turn, also none where the stage began with one: the cost is the algorithm's, whatever leads to it.
    for (const auf of AUFS)
      for (const y of YS) {
        const moves = written(auf, y, alg);
        const length = moveCount(moves, "stm");
        if (length === 0) continue;
        const cost = algCost(formatAlg(moves), rule, hand);
        const rotations = moves.length - length;
        // (The last layer's pre-AUF is no part of the algorithm's length: a U turn first is no worse than none, and better than a y.)
        const body = length - (!pair && auf.length ? 1 : 0);
        if (cost === null || (best && (best.cost < cost || (best.cost === cost && (best.body < body || (best.body === body && best.rotations <= rotations)))))) continue;
        if (stageDone(c.kind, slot, start, applyMoves(start, toFaceTurns(moves).moves))) best = { moves, length, hold, of, cost, rotations, body, ...(!pair && auf.length ? { preAufTurns: 1 } : {}) };
      }
  if (!best) return null;
  const { rotations: _not, body: _nor, ...solution } = best;
  return solution;
}

// ─── which of the set's algorithms was done ───

const AXIS: Record<string, number> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };
const quarters = (m: Move) => (m.amount + 4) % 4;

/** Turns in a row on one axis — their order doesn't matter, a slice is two of them. */
interface AxisRun {
  axis: number;
  /** Net quarter turns (0–3) of the axis' faces. */
  net: Record<string, number>;
  turns: Move[];
}

/** Face turns as runs on one axis; what cancels out (a slip undone) is dropped, its turns kept with the run around it. */
function axisRuns(turns: readonly Move[]): AxisRun[] {
  const runs: AxisRun[] = [];
  let slipped: Move[] = [];
  for (const m of turns) {
    let run = runs[runs.length - 1];
    if (run?.axis !== AXIS[m.family]) runs.push((run = { axis: AXIS[m.family], net: {}, turns: [] }));
    run.turns.push(...slipped, m);
    slipped = [];
    run.net[m.family] = ((run.net[m.family] ?? 0) + quarters(m)) % 4;
    if (Object.values(run.net).every((q) => q === 0)) slipped = runs.pop()!.turns;
  }
  if (runs.length) runs[runs.length - 1].turns.push(...slipped);
  return runs;
}

const runKey = (r: AxisRun) => Object.keys(r.net).filter((f) => r.net[f]).sort().map((f) => f + r.net[f]).join(" ");

/** Turns in a run, each slice once — unless it has slips: then every turn counts. */
function runLength(r: AxisRun): number {
  const amounts = new Map<string, number>();
  for (const m of r.turns) {
    const q = m.amount === 2 ? 2 : m.amount;
    const before = amounts.get(m.family) ?? 0;
    if (AXIS[m.family] !== r.axis || before * q < 0 || Math.abs(before + q) > 2) return r.turns.length;
    amounts.set(m.family, before + q);
  }
  const [a = 0, b = 0] = Object.values(r.net);
  return Math.min(...[0, 1, 2, 3].map((slice) => (slice ? 1 : 0) + ((a - slice + 4) % 4 ? 1 : 0) + ((b + slice) % 4 ? 1 : 0)));
}

interface Done {
  /** Turns taken — slices once, when the algorithm has them. */
  count: number;
  slices: boolean;
  /** The algorithm and nothing before it but an AUF. */
  straight: boolean;
}

const onlyU = (r: AxisRun) => Object.keys(r.net).every((f) => f === "U" || !r.net[f]);

function sidesOf(alg: SetAlg): AxisRun[][] {
  return (alg.sides ??= YS.map((y) => {
    const runs = axisRuns(toFaceTurns([...y, ...alg.moves]).moves);
    return runs.length && onlyU(runs[0]) ? runs.slice(1) : runs;
  }));
}

/** What the algorithm does, from each side. */
const effectsOf = (alg: SetAlg): Set<string> => (alg.effects ??= new Set(YS.map((y) => effectKey(toFaceTurns([...y, ...alg.moves]).moves))));

/**
 * Did the stage's turns (as held, cross down) end with one of the case's
 * algorithms — the turns themselves, not just their effect, from any side?
 * The longest one that fits. Null: done another way.
 *
 * R L' and M' are the same to the cube: turns that may be slices count as
 * such whenever an algorithm with slices has their effect (also one written
 * otherwise: an H perm with U for U') — in the solver's favour.
 */
function doneWith(algs: readonly SetAlg[], turns: readonly Move[]): Done | null {
  const mine = axisRuns(turns);
  const keys = mine.map(runKey);
  let best: { from: number; slices: boolean } | null = null;
  for (const alg of algs)
    for (const runs of sidesOf(alg)) {
      const from = mine.length - runs.length;
      if (!runs.length || from < 0 || (best && (best.from < from || (best.from === from && (best.slices || !alg.slices))))) continue;
      if (runs.every((r, i) => runKey(r) === keys[from + i])) best = { from, slices: alg.slices };
    }
  const straight = !!best && (best.from === 0 || (best.from === 1 && onlyU(mine[0])));
  const from = best?.slices ? best.from : 0;
  if (!best?.slices) {
    const slicesAlike = mine.some((r) => runLength(r) < r.turns.length) && algs.some((a) => a.slices);
    const effects = slicesAlike ? AUFS.flatMap((pre) => AUFS.map((post) => effectKey([...pre, ...turns, ...post]))) : [];
    if (!algs.some((a) => a.slices && effects.some((e) => effectsOf(a).has(e)))) return best && { slices: false, count: turns.length, straight };
  }
  return { slices: true, count: mine.reduce((n, r, i) => n + (i >= from ? runLength(r) : r.turns.length), 0), straight };
}

// ─── references from the solver ───

/** One question for the solver worker (stageSolve): the stage, the cube and how it's held. */
export interface SolverRequest {
  stage: StageDef;
  state: State;
  frame: Frame;
}

const ids = (kind: "edge" | "corner", list: number[]) => list.map((id) => ({ kind, id }));
const SLOT_IDS: Record<F2LSlot, [edge: number, corner: number]> = { FR: [8, 4], FL: [9, 5], BL: [10, 6], BR: [11, 7] };

/**
 * The FR pair with the cross and `keep`'s pairs solved. Always FR (the cube
 * is turned to it), and bounded by its own two tables only: one set of
 * tables, built once, serves every pair.
 */
function pairStage(keep: readonly F2LSlot[]): StageDef {
  const slots: F2LSlot[] = ["FR", ...keep];
  return {
    name: `pair-${slots.join("+")}`,
    pieces: [...ids("edge", [4, 5, 6, 7]), ...slots.flatMap((s) => [...ids("edge", [SLOT_IDS[s][0]]), ...ids("corner", [SLOT_IDS[s][1]])])],
    groups: [[0, 1, 2, 3, 4], [0, 1, 2, 3, 5]],
  };
}

/** The frame with the same bottom as `frame` whose FR slot is `frame`'s `slot`. */
function frameWithSlotAtFR(frame: Frame, slot: F2LSlot): Frame {
  const faces = ([slot[0], slot[1]] as Face[]).map((f) => frame.face[f]);
  return FRAMES.find((f) => f.face.D === frame.face.D && faces.includes(f.face.F) && faces.includes(f.face.R))!;
}

/** Each stage's start, how it's held in canonical terms, and the grip it was started in (when that had the cross down). */
function startOf(record: SolveRecord, t: StageTiming, boundaries: readonly StageBoundary[], grips: Grips) {
  const at = stageStartOf(record, t.stage, boundaries);
  if (!at) return null;
  const frame = frameForBottom(at.face);
  const grip = grips[t.stage];
  const gripped = !!grip && grip.face.D === at.face;
  // A U turn taken back (U U') set nothing up: only what the leading U turns come to counts.
  const leading = t.moves.findIndex((m) => m[0] !== frame.face.U);
  const net = t.moves.slice(0, Math.max(leading, 0)).reduce((n, m) => n + (m.includes("2") ? 2 : m.includes("'") ? 3 : 1), 0) % 4;
  return { state: at.start, frame, hold: gripped ? grip : frame, gripped, turnedU: net !== 0 };
}

/** Stage → the grip it was started in (gripAt); none: shown cross down. */
export type Grips = Readonly<Record<string, Frame | null | undefined>>;

/** The pairs after step `i` that went in with it: none of their own turns, done on its last one. */
function takenWith(timings: readonly StageTiming[], i: number): number {
  const t = timings[i]!;
  let taken = 0;
  for (let n = timings[i + 1]; n && PAIR_STAGES.includes(n.stage) && n.moveCount === 0 && n.endMoveIndex !== null && n.endMoveIndex === t.endMoveIndex; n = timings[i + 1 + taken]) taken++;
  return taken;
}

/** The solver's question for a step with the pairs that went in with it (solverRequests: `withTakenKey`). */
export const withTakenKey = (stage: string): string => `${stage}+taken`;
/** More pairs to put in than this take the solver too long with one pair's tables (three: ten seconds and up, and it answers one question at a time). */
const MOST_PAIRS_ASKED = 2;

/**
 * The step and the pairs that went in with it as one stage: the cube turned so
 * one of the pairs it put in is at FR (the tables are that pair's; a pair
 * that only stayed in, where it put none), every other pair in at its end
 * kept or put in too.
 */
function withTakenRequest(state: State, frame: Frame, moves: readonly string[]): SolverRequest | null {
  const end = applyMoves(state, parseAlg(moves.join(" ")));
  const before = new Set(checks.solvedPairs(view(state, frame)));
  const after = checks.solvedPairs(view(end, frame)) as F2LSlot[];
  // (None put in: a pair that was in from the scramble and stayed through the cross — kept, then.)
  const put = after.find((p) => !before.has(p)) ?? after[0];
  if (!put || !checks.crossSolved(view(end, frame))) return null;
  if (after.filter((p) => !before.has(p)).length > MOST_PAIRS_ASKED) return null;
  // (From before the cross a pair that only stayed is one more to keep in: as slow as one to put in.)
  if (!checks.crossSolved(view(state, frame)) && after.length > MOST_PAIRS_ASKED) return null;
  const turned = frameWithSlotAtFR(frame, put);
  const keep = (checks.solvedPairs(view(end, turned)) as F2LSlot[]).filter((p) => p !== "FR");
  return { stage: pairStage(keep), state, frame: turned };
}

/** What the solver has to find for this solve: its cross, the pairs done from none of the sets' cases, and each step that took the next pair(s) with them. */
export function solverRequests(record: SolveRecord, boundaries: readonly StageBoundary[], timings: readonly StageTiming[], cases: Readonly<Record<string, StageCase>>): Record<string, SolverRequest> {
  const out: Record<string, SolverRequest> = {};
  // (Asked last: the steps' own references aren't to wait for them.)
  const withTaken: Record<string, SolverRequest> = {};
  for (const [i, t] of timings.entries()) {
    if (t.moveCount === 0) continue;
    if (t.stage !== "cross" && !PAIR_STAGES.includes(t.stage)) continue;
    const at = startOf(record, t, boundaries, {});
    if (!at) continue;
    const { state, frame } = at;
    if (takenWith(timings, i)) {
      const request = withTakenRequest(state, frame, t.moves);
      if (request) withTaken[withTakenKey(t.stage)] = request;
    }
    if (t.stage === "cross") {
      out.cross = { stage: CFOP_TRAINERS.cross() as StageDef, state, frame };
      continue;
    }
    const c = cases[t.stage];
    if (!c?.slot) continue;
    if (isRealCase(c)) {
      const set = shortestOfSet(c, candidates(c), state, frame, frame, at.turnedU);
      if (set.plain ?? set.slice) continue;
    }
    const turned = frameWithSlotAtFR(frame, c.slot);
    out[t.stage] = { stage: pairStage(checks.solvedPairs(view(state, turned)) as F2LSlot[]), state, frame: turned };
  }
  return { ...out, ...withTaken };
}

const inverse = (frame: Frame): Frame => FRAMES.find((f) => (Object.keys(frame.face) as Face[]).every((x) => f.face[frame.face[x]] === x))!;

// ─── verdicts ───

/**
 * Stage → its verdict (stages with moves; not the AUF). `solved`: the
 * solver's answers to solverRequests, in the cube's own faces.
 */
export function stepVerdicts(
  record: SolveRecord,
  boundaries: readonly StageBoundary[],
  timings: readonly StageTiming[],
  cases: Readonly<Record<string, StageCase>>,
  solved: Readonly<Record<string, readonly Move[] | undefined>> = {},
  grips: Grips = {},
  /** The turning hand: with it, each way's execution cost and the easiest one (left out where only the tags are wanted). */
  hand?: TurningHand
): Record<string, StepVerdict> {
  const out: Record<string, StepVerdict> = {};
  timings.forEach((t, i) => {
    if (t.moveCount === 0 || t.stage === "auf") return;
    const c = cases[t.stage];
    const at = startOf(record, t, boundaries, grips);
    if (!at) return;
    const { hold } = at;
    const algs = isRealCase(c) ? candidates(c) : [];
    const set = isRealCase(c) ? shortestOfSet(c, algs, at.state, at.frame, hold, at.turnedU) : { plain: null, slice: null, direct: null };
    const fromSolver = solved[t.stage];
    const reference = set.plain ?? set.slice ?? (fromSolver ? { moves: transformMoves(fromSolver, inverse(hold)), length: fromSolver.length, hold } : null);

    const done = doneWith(algs, transformMoves(parseAlg(t.moves.join(" ")), inverse(hold)));
    const count = done?.slices ? done.count : t.moveCount;
    // The U turns before a last-layer algorithm are its pre-AUF: counted, shown apart, compared with nothing.
    const lastLayer = c?.kind === "oll" || c?.kind === "pll";
    // One, as the reference has: U and U2 apart are a move too many.
    const preAufTurns = lastLayer && at.turnedU ? 1 : 0;
    const body = count - preAufTurns;

    // The next pair(s) went in with this stage: more was done than the reference does.
    const taken = takenWith(timings, i);
    const tookNext = taken > 0;
    const both = tookNext ? solved[withTakenKey(t.stage)] : undefined;
    const withTaken: StepSolution | undefined = both ? { moves: transformMoves(both, inverse(hold)), length: both.length, hold } : undefined;

    let moveTag: MoveTag | null = null;
    let over = 0;
    if (reference) {
      const length = preAufTurns ? bodyLength(reference) : reference.length;
      if (tookNext) {
        if (body <= length + PAIR_WORTH * taken) moveTag = "brilliant";
        else {
          // Still a detour where it's far more than the reference and what the pairs that went in are worth
          // (what they'd have taken isn't known: a pair's usual, and no less than this step's — a short
          // reference mustn't make two pairs in ten turns one).
          const allowed = length + taken * Math.max(length, PAIR_WORTH);
          if (!done?.straight && body >= allowed * DETOUR_RATIO && body - allowed >= DETOUR_MIN_OVER) {
            moveTag = "detour";
            // (Over the reference shown, as everywhere: "32 moves (+24) — 8 would do".)
            over = body - length;
          }
        }
      } else if (body <= length) {
        // Shorter only by its slices: the set has it, nothing brilliant about it.
        moveTag = body < length && !done?.slices ? "brilliant" : "clean";
      } else {
        over = body - length;
        if (!done?.straight && body >= length * DETOUR_RATIO && over >= DETOUR_MIN_OVER) moveTag = "detour";
      }
    }

    const timeTags: TimeTag[] = [];
    if (t.moveCount >= MIN_TIMED_MOVES && t.totalMs > 0) {
      if (t.stage !== "cross" && t.startMoveIndex !== 0 && t.recognitionMs <= NO_PAUSE_MS) timeTags.push("no-pause");
      // (Not a brilliant step: turned slowly, it found something — an XCross takes looking for.)
      if (moveTag !== "brilliant" && record.tps > 0 && t.moveCount / (t.totalMs / 1000) <= STUMBLE_TPS_RATIO * record.tps) timeTags.push("stumble");
    }

    const sliceAlg = set.slice && reference && set.slice.length < reference.length && set.slice.length < count ? set.slice : null;
    // (Only in a grip that is known: cross down by guess, "as held" would be a guess too.)
    const direct = preAufTurns && at.gripped && set.direct && reference && set.direct.length <= Math.min(body, bodyLength(reference)) ? set.direct : null;
    const rule = stageCostRule(c?.kind ?? "f2l");
    // (The solver's way has no cost: it's the shortest, not one to turn fast.)
    const fromSet = reference !== null && (reference === set.plain || reference === set.slice);
    const easiest = hand && isRealCase(c) ? easiestOfSet(c, algs, at.state, at.frame, hold, hand) : null;
    out[t.stage] = { count, preAufTurns, reference: fromSet ? costed(reference, rule, hand) : reference, moveTag, over, ...(taken ? { taken } : {}), ...(withTaken ? { withTaken } : {}), timeTags, sliceAlg: costed(sliceAlg, rule, hand), direct: costed(direct, rule, hand), easiest };
  });
  return out;
}

// ─── the grip ───

/** The rotation that takes a cube held white up, green front into `hold` ("x2 y"). */
export function rotationTo(hold: Frame): string {
  for (const tilt of ["", "x", "x2", "x'", "z", "z'"])
    for (const turn of ["", "y", "y2", "y'"]) {
      const text = `${tilt} ${turn}`.trim();
      if (toFaceTurns(text).frame.id === hold.id) return text;
    }
  return "";
}
