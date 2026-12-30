/**
 * The steps of a 2x2 solve (GLOSSARY: Step of a 2x2 solve) and the case each
 * began from, told from the solve's own moves — no method is asked for
 * (cubecore's pocketSteps): the first side, then the rest in one go, or the
 * top made one colour and the corners put home.
 *
 * A case is the one of the 2x2's sets whose default algorithm does the
 * step's start position: Ortega OLL for the top made one colour, PBL for the
 * corners put home, CLL, EG-1, EG-2 (and PBL) for the rest in one go.
 * (A position with two sides whole at once — one in fifty of those with a
 * layer — is a case over each; the one over the first side is given, and
 * where both were made at once, the one whose algorithm has as many turns
 * as were made, else the first found: which side the solver meant, the
 * moves don't say.) A solve that was a line by TCLL or LS is read so
 * instead (`lineOf`, below). Worked out when asked for and remembered per
 * solve; the sets as they are now, so a case renamed or given another
 * default algorithm is found by that.
 */

import { POCKET_SETS, type PocketSet, isShortLayerSet, isTwistedLayerSet, pocketSetLabel } from "./pocketSets";
import { type Move, type State, applyMoves, formatAlg, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { type PocketStepId, pocketGoalDistance, pocketGoalDone, pocketKey, pocketOrientedBy, pocketSolveWith, pocketSolvedPositions, pocketSteps } from "@wodzik/cubecore/solve";
import { caseListEdits } from "../services/algOverlayStore";
import { caseList } from "../services/caseList";
import { solveEndedAt } from "../services/solveStore";
import type { SolveRecord } from "../types/solve";
import { costRuleOf } from "../services/algCostRule";
import { type TurningHand, algCost, isEasier } from "./algCost";
import type { AlgorithmVariant } from "../types/algorithm";
import { getDefaultVariant } from "./algGroupConfig";
import { isDetour } from "./detour";
import { collapseIdenticalMoves } from "./moveReduction";

/**
 * The sets a step's case can be of. TCLL's and LS's are a solve's only where the solve was a line by one (below:
 * `lineOf`) — their cases begin from no side of one colour, which is no first side to cubecore's steps. Not
 * LEG-1's: they are EG-1's positions, and a position is one case, EG-1's, whichever algorithm it was done by.
 */
const STEP_SETS = [
  "2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-tcll-plus", "2x2-tcll-minus",
  "2x2-ls1", "2x2-ls2", "2x2-ls3", "2x2-ls4", "2x2-ls5", "2x2-ls6", "2x2-ls7", "2x2-ls8", "2x2-ls9",
] as const satisfies readonly PocketSet[];
export type PocketStepSet = (typeof STEP_SETS)[number];
export const POCKET_STEP_SETS = POCKET_SETS.filter((s): s is Extract<(typeof POCKET_SETS)[number], { id: PocketStepSet }> => (STEP_SETS as readonly string[]).includes(s.id));
export { pocketSetLabel };

/** The sets a step's case is looked for in, in order. */
const SETS_OF: Record<Exclude<PocketStepId, "side">, readonly PocketStepSet[]> = {
  orient: ["2x2-ortega-oll"],
  permute: ["2x2-ortega-pbl"],
  last: ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-ortega-pbl"],
};

export const POCKET_STEP_LABEL: Record<PocketStepId, string> = { side: "First side", orient: "Top one colour", permute: "Corners home", last: "The rest" };

/** A case of any of a 2x2's sets: one a line of Analyze goes by (logic/pocketAnalysis) can be of a set no step is named by. */
export interface PocketSetCase {
  set: PocketSet;
  name: string;
  /** As a step's case has it. */
  length: number;
}

export interface PocketStepCase {
  set: PocketStepSet;
  name: string;
  /** The turns of its default algorithm (rotations, and turns of the top at its ends, aside): what the step is counted against. */
  length: number;
}

export interface PocketSolveStep {
  id: PocketStepId;
  /** The solve's raw moves `from` up to `to` (not with it). */
  from: number;
  to: number;
  /** Its moves as counted (R R is one R2); 0: it was there already. */
  moves: number;
  /** Those without the turns of the top (and the bottom) before and after: what an algorithm's turns are counted against. The first side's: all of them. */
  own: number;
  /** From the step before it done (the timer's start, for the first) to this one done; before its first turn; turning. */
  totalMs: number;
  recognitionMs: number;
  executionMs: number;
  /** The first side: what was made — a face or a layer, or a layer twisted or a corner short where the rest was one algorithm of TCLL or LS. */
  made?: "face" | "layer" | "twisted" | "short";
  /** The fewest turns the step takes from where it began: a face or a layer by the solver, a case by its algorithm. Unset: not known. */
  shortest?: number;
  /** The case it began from; null: none of the sets'; unset: the first side has none. */
  case?: PocketStepCase | null;
  /** The rest in one go, where Ortega's OLL alone does it too (its PBL skipped): that OLL case. The moves don't say which the solver did. */
  alsoOrient?: PocketStepCase;
}

export interface PocketSolveSteps {
  steps: PocketSolveStep[];
  solved: boolean;
}

const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
/** The turns that are of one axis: the top's and the bottom's, and so on. */
const AXES = [["U", "D"], ["R", "L"], ["F", "B"]] as const;
/** How many moves are left with the turns of this axis at both ends taken off: an algorithm without the turns of the top around it. */
function withoutEnds(moves: readonly string[], axis: readonly string[]): number {
  const of = (m: string) => axis.includes(m[0]!);
  let from = 0;
  let to = moves.length;
  while (from < to && of(moves[from]!)) from++;
  while (to > from && of(moves[to - 1]!)) to--;
  return to - from;
}

interface SetCase<S extends PocketSet = PocketStepSet> extends PocketSetCase {
  set: S;
  /** The default algorithm: the one that says what the case is. */
  alg: Move[];
  /** Every algorithm of the case on the user's list, the default first. */
  algs: Move[][];
}
/** A set's cases with the algorithm that says what each is. */
function casesOf<S extends PocketSet>(set: S): SetCase<S>[] {
  const out: SetCase<S>[] = [];
  for (const c of caseList(set).cases()) {
    const chosen = getDefaultVariant(c);
    const text = chosen?.alg;
    if (!text?.trim()) continue;
    try {
      const alg = parseAlg(strip(text));
      // As a cube reports it — the faces turned, whichever way it was held — so that it is counted as the solver's turns are.
      const turns = toFaceTurns(alg).moves.map((m) => m.family);
      const algs = [alg];
      for (const v of c.algList) {
        if (v === chosen || !v.alg.trim()) continue;
        try {
          algs.push(parseAlg(strip(v.alg)));
        } catch {
          // a note in an algorithm's place
        }
      }
      out.push({ set, name: c.name, alg, algs, length: withoutEnds(turns, AXES[0]) });
    } catch {
      // not an algorithm (a note in its place): no case to tell by it
    }
  }
  return out;
}

/** The positions an algorithm solves (cubecore's pocketSolvedPositions): kept by its text — what a list's edit leaves as it was is not worked out again. */
const positions = new Map<string, ReturnType<typeof pocketSolvedPositions>>();
function positionsOf(alg: readonly Move[]): ReturnType<typeof pocketSolvedPositions> {
  const text = formatAlg(alg);
  let of = positions.get(text);
  if (!of) positions.set(text, (of = pocketSolvedPositions(alg)));
  return of;
}

/**
 * The sets' cases, to look a position up in: the positions each solving
 * algorithm solves (cubecore's pocketSolvedPositions) with the side that is
 * down for it, and Ortega's OLL cases, few enough to try. Made once for the
 * sets as they are (some 120 ms), again when a case list is edited.
 */
interface Index {
  solved: Map<string, { c: SetCase; down: string | null }[]>;
  orient: SetCase[];
  /** The positions an OLL algorithm alone solves. */
  orientSolves: Map<string, SetCase>;
}
let index: Index | null = null;
let indexAt = -1;
function indexNow(): Index {
  if (index && indexAt === caseListEdits()) return index;
  const solved: Index["solved"] = new Map();
  for (const set of SETS_OF.last)
    for (const c of casesOf(set))
      for (const { key, down } of positionsOf(c.alg)) {
        const at = solved.get(key);
        if (at) at.push({ c, down });
        else solved.set(key, [{ c, down }]);
      }
  known.clear();
  indexAt = caseListEdits();
  const orient = casesOf("2x2-ortega-oll");
  const orientSolves = new Map<string, SetCase>();
  for (const c of orient) for (const { key } of positionsOf(c.alg)) if (!orientSolves.has(key)) orientSolves.set(key, c);
  return (index = { solved, orient, orientSolves });
}

/**
 * The other sets' positions, for a line of Analyze and a solve that was one (`lineOf`). TCLL's and LS's, a set at a time; and the LEG-1
 * cases that are each EG-1 case's position (by its name: a position both solve held with the same side down —
 * LEG-1's are looked up by that, its algorithms written with the cube tilted solving only some of a case's
 * positions as they stand). Each made when first asked for — a solve read by its sides waits for none, nor one
 * method's lines for another's sets — and again when a case list is edited (an algorithm's positions are kept by
 * its text: only what the edit changed is worked out).
 */
type Hits = Map<string, { c: SetCase<PocketSet>; down: string | null }[]>;
let others: { solved: Map<PocketSet, Hits>; twins: Map<string, SetCase<PocketSet>[]> | null } = { solved: new Map(), twins: null };
let othersAt = -1;
function othersNow(): typeof others {
  if (othersAt !== caseListEdits()) {
    others = { solved: new Map(), twins: null };
    othersAt = caseListEdits();
  }
  return others;
}
/** A set's positions, each with its cases. */
function solvedOf(set: PocketSet): Hits {
  const kept = othersNow();
  let solved = kept.solved.get(set);
  if (solved) return solved;
  solved = new Map();
  for (const c of casesOf(set))
    for (const { key, down } of positionsOf(c.alg)) {
      const at = solved.get(key);
      if (at) at.push({ c, down });
      else solved.set(key, [{ c, down }]);
    }
  kept.solved.set(set, solved);
  return solved;
}
/** The LEG-1 cases of each EG-1 case, by its name. */
function twinsNow(): Map<string, SetCase<PocketSet>[]> {
  const kept = othersNow();
  if (kept.twins) return kept.twins;
  const own = indexNow();
  const twins = new Map<string, SetCase<PocketSet>[]>();
  for (const c of casesOf("2x2-leg1"))
    for (const { key, down } of positionsOf(c.alg)) {
      if (down === null) continue;
      for (const g of own.solved.get(key) ?? []) {
        if (g.c.set !== "2x2-eg1" || g.down !== down) continue;
        const of = twins.get(g.c.name) ?? [];
        if (!of.includes(c)) twins.set(g.c.name, [...of, c]);
      }
    }
  return (kept.twins = twins);
}

/** The cases of these sets that solve the position, each with the side that is down for its algorithm (for a line a solver could go: logic/pocketAnalysis). */
export function pocketCasesAt(state: State, sets: readonly PocketSet[]): { case: PocketSetCase; alg: Move[]; algs: Move[][]; down: string | null }[] {
  const key = pocketKey(state);
  const hits: { c: SetCase<PocketSet>; down: string | null }[] = [...(indexNow().solved.get(key) ?? [])];
  // (A LEG-1 case wherever its EG-1 case is, the same side down.)
  if (sets.includes("2x2-leg1")) for (const h of [...hits]) if (h.c.set === "2x2-eg1") for (const c of twinsNow().get(h.c.name) ?? []) hits.push({ c, down: h.down });
  for (const set of sets) if (isShortLayerSet(set)) hits.push(...(solvedOf(set).get(key) ?? []));
  return hits
    .filter((h) => sets.includes(h.c.set))
    .map((h) => ({ case: { set: h.c.set, name: h.c.name, length: h.c.length }, alg: h.c.alg, algs: h.c.algs, down: h.down }));
}
/** Ortega's OLL cases with their algorithms (`algs`: all on the user's list, the default first). */
export function pocketOrientCases(): { case: PocketStepCase; alg: Move[]; algs: Move[][] }[] {
  return indexNow().orient.map((c) => ({ case: { set: c.set, name: c.name, length: c.length }, alg: c.alg, algs: c.algs }));
}
/** A count that changes when the cases or their algorithms do: what is worked out from them is worked out again. */
export const pocketCasesEdits = (): number => caseListEdits();

/** The axis the side of one of these colours is on in this position (its turns are the top's and the bottom's); the top's own where none is whole. */
function topAxis(state: State, colours: readonly string[]): readonly string[] {
  const f = pocketFacelets(state);
  for (let side = 0; side < 6; side++) {
    const c = f[side * 4]!;
    if (colours.includes(c) && f.slice(side * 4, side * 4 + 4) === c.repeat(4)) return AXES[side % 3]!;
  }
  return AXES[0];
}

/**
 * The case of the step's sets that `state` is, by the algorithm that does
 * it, and the step's own turns (`counted` without the top's around them).
 * Two cases can be one position held two ways (PBL's Adj Opp and Opp Adj, a
 * position with two sides whole): the one with the first side down is it,
 * then — both sides the first, for all the moves say — the one whose
 * algorithm has as many turns as were made, then the one of the first set.
 */
function caseOf(state: State, step: Exclude<PocketStepId, "side">, colours: readonly string[], counted: readonly string[]): { case: PocketStepCase | null; own: number } {
  const { solved, orient } = indexNow();
  const over = (down: readonly string[]) => withoutEnds(counted, topAxis(state, down));
  const give = (c: SetCase, own: number) => ({ case: { set: c.set, name: c.name, length: c.length }, own });
  if (step === "orient") {
    const hit = orient.find((c) => pocketOrientedBy(state, c.alg, colours)) ?? orient.find((c) => pocketOrientedBy(state, c.alg));
    return hit ? give(hit, over(colours)) : { case: null, own: over(colours) };
  }
  const sets = SETS_OF[step];
  let best: { c: SetCase; own: number; rank: number } | null = null;
  for (const h of solved.get(pocketKey(state)) ?? []) {
    if (!sets.includes(h.c.set)) continue;
    const first = h.down !== null && colours.includes(h.down);
    const own = over(first ? [h.down!] : colours);
    const rank = (first ? 0 : 1000) + (own === h.c.length ? 0 : 100) + sets.indexOf(h.c.set);
    if (!best || rank < best.rank) best = { c: h.c, own, rank };
  }
  return best ? give(best.c, best.own) : { case: null, own: over(colours) };
}

// ─── a line: a layer twisted or a corner short, then one algorithm ───

/** The positions a cube goes through by these moves, by `pocketKey` — one for each turn of a side, turns of one side in a row as one; a turn of the whole cube is none. */
function path(from: State, moves: readonly Move[]): string[] {
  const keys: string[] = [];
  let state = from;
  let run: string | null = null;
  for (const move of moves) {
    state = applyMoves(state, [move]);
    if ("xyz".includes(move.family)) {
      run = null;
      continue;
    }
    if (run === move.family) keys.pop();
    run = move.family;
    keys.push(pocketKey(state));
  }
  return keys;
}
/** How many of `went`'s positions these moves go through, from its first on, when they go through nothing else; null: they leave it. (As `path`, given up at the first position that is another.) */
function along(from: State, moves: readonly Move[], went: readonly string[]): number | null {
  let state = from;
  let run: string | null = null;
  let at = 0;
  let pending: string | null = null;
  const settle = () => {
    if (pending === null) return true;
    const same = went[at] === pending;
    pending = null;
    at++;
    return same;
  };
  for (const move of moves) {
    state = applyMoves(state, [move]);
    if ("xyz".includes(move.family)) {
      if (!settle()) return null;
      run = null;
      continue;
    }
    if (run !== move.family && !settle()) return null;
    run = move.family;
    pending = pocketKey(state);
  }
  return settle() ? at : null;
}

const HOLDS = ["", "x", "x2", "x'", "z", "z'"].flatMap((a) => ["", "y", "y2", "y'"].map((b) => parseAlg(`${a} ${b}`.trim())));
const TOPS = ["", "U", "U2", "U'"].map((t) => parseAlg(t));
/** How many times the usual time between a solve's turns a look at a case is, at the least — and how long, whatever the turning. */
const LOOK = 3;
const LOOK_MS = 400;
/** The longest a set's algorithm is, with a turn of the top before it and after: no more turns than that are one of them. */
const LINE_TURNS = 16;

/**
 * Was this the algorithm, from this position to solved — turn for turn (the
 * positions gone through are its own), held any way, a turn of the top
 * before it and one turn after it at the most? The turns around it then (0
 * to 2); null: it was not. Every hold and turn of the top is tried: a
 * position alike from two sides is done from either.
 */
function doneBy(state: State, alg: readonly Move[], went: readonly string[]): number | null {
  // (Not an algorithm of this position at all: most of a case's are not, for the position as it stands.)
  if (!pocketSolveWith(state, alg)) return null;
  let best: number | null = null;
  for (const hold of HOLDS) {
    const held = applyMoves(state, hold);
    for (const top of TOPS) {
      const reached = along(held, [...top, ...alg], went);
      if (reached === null || went.length - reached > 1) continue;
      const around = (top.length ? 1 : 0) + (went.length - reached);
      if (best === null || around < best) best = around;
    }
  }
  return best;
}

/**
 * The solve as a line by TCLL or LS (GLOSSARY: Line), where it was one: from
 * a layer twisted or a corner short, the rest was one algorithm of that
 * position's case, turn for turn. Such a layer alone is no sign of it: one
 * comes up on the way to any first layer — so the algorithm was looked at
 * first (`looked`: a pause before its first turn; the solve's first turn has
 * the inspection before it). Where the solve went through more than one
 * such — an algorithm of these sets is often a corner put in and a shorter
 * one — the one looked at longest (`pause`), then the earlier. A position
 * that is a case of two sets (a layer a corner short on two sides, or
 * twisted on one and short on another) is the one whose algorithm it was
 * with the fewest turns of the top around it, its default algorithm before
 * another, the first set before a later. null: none.
 */
interface Line {
  at: number;
  state: State;
  made: "twisted" | "short";
  c: SetCase<PocketSet>;
  own: number;
}
function lineOf(start: State, moves: readonly Move[], end: number, pause: (at: number) => number, looked: (at: number) => boolean): Line | null {
  let state = start;
  let best: Line | null = null;
  for (let at = 0; at < end; state = applyMoves(state, [moves[at]!]), at++) {
    if (end - at > LINE_TURNS * 2 || !looked(at)) continue;
    // (A layer can be both — a corner twisted where it sits, seen from one side, one short from another: the cases of both kinds are tried.)
    const twisted = pocketGoalDone(state, "twisted");
    const short = pocketGoalDone(state, "short");
    if (!twisted && !short) continue;
    const went = path(state, moves.slice(at, end));
    if (went.length > LINE_TURNS) continue;
    const sets = POCKET_SETS.map((s) => s.id).filter((s) => (isTwistedLayerSet(s) ? twisted : isShortLayerSet(s) && short));
    const key = pocketKey(state);
    let found: { c: SetCase<PocketSet>; alg: Move[]; rank: number } | null = null;
    for (const set of sets)
      for (const { c } of solvedOf(set).get(key) ?? [])
        c.algs.forEach((alg, i) => {
          // (An algorithm's turns of a side: within two of what was turned, or it was not this.)
          const turns = alg.filter((m) => !"xyz".includes(m.family)).length;
          if (turns > went.length + 1 || turns < went.length - 2) return;
          const around = doneBy(state, alg, went);
          if (around === null) return;
          const rank = around * 2 + (i === 0 ? 0 : 1);
          if (!found || rank < found.rank) found = { c, alg, rank };
        });
    const hit = found as { c: SetCase<PocketSet>; alg: Move[]; rank: number } | null;
    // (Its own turns as an algorithm's are counted: a turn of the top it is written with at an end is none.)
    if (hit && (!best || pause(at) > pause(best.at))) best = { at, state, made: isTwistedLayerSet(hit.c.set) ? "twisted" : "short", c: hit.c, own: withoutEnds(toFaceTurns(hit.alg).moves.map((m) => m.family), AXES[0]) };
  }
  return best;
}

/** By the solve and its moves: a solve's moves never change, a shared one's id is of a part of it only. */
const known = new Map<string, PocketSolveSteps | null>();

/** The steps of a 2x2 solve, or null where there are none to tell (no moves recorded, a scramble that isn't moves). */
export function pocketSolveSteps(record: SolveRecord): PocketSolveSteps | null {
  if (record.puzzle !== "2x2" || !record.moves.length) return null;
  indexNow();
  const id = `${record.id}:${record.moves.length}:${record.scramble}`;
  const cached = known.get(id);
  if (cached !== undefined) return cached;
  let out: PocketSolveSteps | null = null;
  try {
    const start = applyMoves(solvedState(), record.scramble);
    const moves = parseAlg(record.moves.map((m) => m.move).join(" "));
    const told = pocketSteps(start, moves);
    const at = (i: number) => record.moves[i]!.relativeMs;
    const end = told.steps[told.steps.length - 1]!.to;
    type Cut = { id: PocketStepId; from: number; to: number; state: State };
    const stepsOf = (cuts: readonly Cut[], line: Line | null) =>
      cuts.map((s): PocketSolveStep => {
        const began = s.from > 0 ? at(s.from - 1) : 0;
        const done = s.to > s.from;
        const first = done ? Math.max(began, at(s.from)) : began;
        const end = done ? Math.max(first, at(s.to - 1)) : began;
        const counted = collapseIdenticalMoves(record.moves.slice(s.from, s.to).map((m) => m.move));
        const step: PocketSolveStep = {
          id: s.id,
          from: s.from,
          to: s.to,
          moves: counted.length,
          own: counted.length,
          totalMs: end - began,
          recognitionMs: first - began,
          executionMs: end - first,
        };
        if (s.id === "side") {
          const made = line ? line.made : told.side;
          if (made) {
            step.made = made;
            step.shortest = pocketGoalDistance(s.state, made);
          }
        } else if (line) {
          step.own = line.own;
          step.case = { set: line.c.set as PocketStepSet, name: line.c.name, length: line.c.length };
          step.shortest = line.c.length;
        } else {
          const found = caseOf(s.state, s.id, told.colours, counted);
          step.own = found.own;
          step.case = found.case;
          if (s.id === "last") {
            const oll = indexNow().orientSolves.get(pocketKey(s.state));
            if (oll) step.alsoOrient = { set: oll.set, name: oll.name, length: oll.length };
          }
          if (step.case) step.shortest = step.case.length;
        }
        return step;
      });
    let steps = stepsOf(told.steps, null);
    // A look at a case: a pause before a turn clearly longer than between the solve's turns, and long enough to be one (the first turn has the inspection before it).
    const gap = (i: number) => at(i) - (i > 0 ? at(i - 1) : 0);
    const gaps = moves.slice(1, end).map((_, i) => gap(i + 1)).sort((a, b) => a - b);
    const usual = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)]! : 0;
    const looked = (i: number) => i === 0 || gap(i) > Math.max(usual * LOOK, LOOK_MS);
    // Read by its sides where that tells all of it: a side, then each step a case looked at and done in the turns of an algorithm of its.
    // Else as a line by TCLL or LS, where it was one. (Some of their algorithms are a side made and a shorter algorithm: a solve that could be either is told by where the solver looked.)
    const bySides = told.side !== null && steps.every((s) => s.id === "side" || (!!s.case && !isPocketDetour(s) && looked(s.from)));
    if (told.solved && !bySides) {
      const line = lineOf(start, moves, end, gap, looked);
      if (line) steps = stepsOf([{ id: "side", from: 0, to: line.at, state: start }, { id: "last", from: line.at, to: end, state: line.state }], line);
    }
    out = { solved: told.solved, steps };
  } catch {
    out = null;
  }
  known.set(id, out);
  return out;
}

// ─── a detour ───

/** The turns of each of a case's algorithms, counted as a case's `length` is. */
function variantTurns(c: Pick<PocketSetCase, "set" | "name">): { variant: AlgorithmVariant; turns: number }[] {
  const kase = caseList(c.set)
    .cases()
    .find((k) => k.name === c.name);
  return (kase?.algList ?? []).flatMap((variant) => {
    try {
      const turns = withoutEnds(toFaceTurns(parseAlg(strip(variant.alg))).moves.map((m) => m.family), AXES[0]);
      // (No turns but of the top: not a way to do a case.)
      return turns > 0 ? [{ variant, turns }] : [];
    } catch {
      return []; // not an algorithm
    }
  });
}

/**
 * A case's step that took far more turns than its algorithm has (GLOSSARY:
 * Step tag) — a 3x3's measure. Not one of as many turns as another of the
 * case's algorithms has: that one was done, a long one (which of them the
 * moves were isn't read on a 2x2). An EG-1 case's algorithms are LEG-1's of
 * the same position too: the step is named EG-1's whichever was done.
 */
export function isPocketDetour(step: Pick<PocketSolveStep, "case" | "own">): boolean {
  const c = step.case;
  if (!c || !isDetour(step.own, c.length)) return false;
  if (variantTurns(c).some((v) => v.turns === step.own)) return false;
  return c.set !== "2x2-eg1" || !(twinsNow().get(c.name) ?? []).some((k) => variantTurns(k).some((v) => v.turns === step.own));
}

// ─── another way to do a case ───

export interface PocketCaseWay {
  variantId: string;
  alg: string;
  /** Its turns, counted as a case's `length` is. */
  turns: number;
  /** Its execution cost (logic/algCost); null: none to give. */
  cost: number | null;
}

/**
 * What a step's case could be done with instead (advice by cost, as a
 * 3x3's: ADR 16): the **easiest** of the case's algorithms to turn, where
 * that is a tenth easier than the default one or more, and a **shorter** one than the turns made
 * (`own`), where there is one that is neither the default nor the easiest.
 */
export function pocketCaseWays(c: Pick<PocketStepCase, "set" | "name">, own: number, hand: TurningHand): { easiest: PocketCaseWay | null; shorter: PocketCaseWay | null } {
  const kase = caseList(c.set)
    .cases()
    .find((k) => k.name === c.name);
  const chosen = kase && getDefaultVariant(kase);
  if (!kase || !chosen) return { easiest: null, shorter: null };
  const rule = costRuleOf(c.set);
  const ways = variantTurns(c).map(({ variant: v, turns }) => ({ variantId: v.id, alg: v.alg, turns, cost: algCost(strip(v.alg), rule, hand), chosen: v.id === chosen.id }));
  const plain = ({ chosen: _chosen, ...way }: (typeof ways)[number]): PocketCaseWay => way;
  const costed = ways.filter((w) => w.cost !== null);
  const cheapest = costed.reduce<(typeof ways)[number] | null>((best, w) => (!best || w.cost! < best.cost! ? w : best), null);
  const mine = ways.find((w) => w.chosen);
  // (About as easy as the default is no advice to change: the cost is one model's opinion, and not tuned for a 2x2.)
  const easiest = cheapest && mine && !cheapest.chosen && (mine.cost === null || isEasier(cheapest.cost!, mine.cost)) ? cheapest : null;
  const fewest = ways.reduce<(typeof ways)[number] | null>((best, w) => (!best || w.turns < best.turns ? w : best), null);
  const shorter = fewest && !fewest.chosen && fewest !== easiest && fewest.turns < own && (!mine || fewest.turns < mine.turns) ? fewest : null;
  return { easiest: easiest && plain(easiest), shorter: shorter && plain(shorter) };
}

// ─── every solve's cases, for Stats ───

export interface PocketCaseStats {
  set: PocketStepSet;
  name: string;
  count: number;
  meanMs: number;
  bestMs: number;
  meanRecognitionMs: number;
  meanExecutionMs: number;
  /** Your turns on it, those of the top before and after aside. */
  meanMoves: number;
  /** The turns of its algorithm, counted the same. */
  length: number;
  lastAt: number;
}

export interface PocketSideStats {
  count: number;
  /** How many of them were a whole layer. */
  layers: number;
  /** How many were a side of one colour — a layer or a face: what a layer is one of (not a layer twisted or a corner short, a line's start). */
  whole: number;
  meanMs: number;
  meanMoves: number;
  /** Turns over the fewest there were, on average. */
  meanOver: number;
}

export const pocketCaseKey = (c: Pick<PocketStepCase, "set" | "name">): string => `${c.set}:${c.name}`;
const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Every case that came up in these solves' steps, with how it went, and the first side. A solve given up (DNF), or not finished, isn't a timed run through its steps. */
export function collectPocketCaseStats(solves: readonly SolveRecord[]): { cases: Map<string, PocketCaseStats>; side: PocketSideStats; solves: number } {
  const seen = new Map<string, { c: PocketStepCase; steps: PocketSolveStep[]; lastAt: number }>();
  const sides: PocketSolveStep[] = [];
  let counted = 0;
  for (const record of solves) {
    if (record.puzzle !== "2x2" || record.isDNF) continue;
    const told = pocketSolveSteps(record);
    if (!told?.solved) continue;
    counted++;
    for (const s of told.steps) {
      if (s.id === "side") {
        if (s.made && s.moves > 0) sides.push(s);
        continue;
      }
      if (!s.case || s.moves === 0) continue;
      const key = pocketCaseKey(s.case);
      let entry = seen.get(key);
      if (!entry) seen.set(key, (entry = { c: s.case, steps: [], lastAt: 0 }));
      entry.steps.push(s);
      entry.lastAt = Math.max(entry.lastAt, solveEndedAt(record) ?? 0);
    }
  }
  const cases = new Map<string, PocketCaseStats>();
  for (const [key, e] of seen) {
    cases.set(key, {
      set: e.c.set,
      name: e.c.name,
      length: e.c.length,
      count: e.steps.length,
      meanMs: avg(e.steps.map((s) => s.totalMs)),
      bestMs: Math.min(...e.steps.map((s) => s.totalMs)),
      meanRecognitionMs: avg(e.steps.map((s) => s.recognitionMs)),
      meanExecutionMs: avg(e.steps.map((s) => s.executionMs)),
      meanMoves: avg(e.steps.map((s) => s.own)),
      lastAt: e.lastAt,
    });
  }
  const side: PocketSideStats = {
    count: sides.length,
    layers: sides.filter((s) => s.made === "layer").length,
    whole: sides.filter((s) => s.made === "layer" || s.made === "face").length,
    meanMs: avg(sides.map((s) => s.totalMs)),
    meanMoves: avg(sides.map((s) => s.moves)),
    meanOver: avg(sides.filter((s) => s.shortest !== undefined).map((s) => Math.max(0, s.moves - s.shortest!))),
  };
  return { cases, side, solves: counted };
}
