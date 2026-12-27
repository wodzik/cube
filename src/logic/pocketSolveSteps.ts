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
 * layer — is a case over each; the first found is given: which side the
 * solver meant, the moves don't say.) Worked
 * out when asked for and remembered per solve (a solve's moves never change);
 * the sets as they are now, so a case renamed or given another default
 * algorithm is found by that.
 */

import { type Move, type State, applyMoves, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { type PocketStepId, pocketGoalDistance, pocketOrientedBy, pocketSolvedBy, pocketSteps } from "@wodzik/cubecore/solve";
import { caseListEdits } from "../services/algOverlayStore";
import { caseList } from "../services/caseList";
import { solveEndedAt } from "../services/solveStore";
import type { SolveRecord } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { collapseIdenticalMoves } from "./moveReduction";

export const POCKET_STEP_SETS = [
  { id: "2x2-ortega-oll", label: "OLL" },
  { id: "2x2-ortega-pbl", label: "PBL" },
  { id: "2x2-cll", label: "CLL" },
  { id: "2x2-eg1", label: "EG-1" },
  { id: "2x2-eg2", label: "EG-2" },
] as const;
export type PocketStepSet = (typeof POCKET_STEP_SETS)[number]["id"];
export const pocketSetLabel = (set: PocketStepSet): string => POCKET_STEP_SETS.find((s) => s.id === set)!.label;

/** The sets a step's case is looked for in, in order. */
const SETS_OF: Record<Exclude<PocketStepId, "side">, readonly PocketStepSet[]> = {
  orient: ["2x2-ortega-oll"],
  permute: ["2x2-ortega-pbl"],
  last: ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-ortega-pbl"],
};

export const POCKET_STEP_LABEL: Record<PocketStepId, string> = { side: "First side", orient: "Top one colour", permute: "Corners home", last: "The rest" };

export interface PocketStepCase {
  set: PocketStepSet;
  name: string;
  /** The turns of its default algorithm (rotations aside): what the step is counted against. */
  length: number;
}

export interface PocketSolveStep {
  id: PocketStepId;
  /** The solve's raw moves `from` up to `to` (not with it). */
  from: number;
  to: number;
  /** Its moves as counted (R R is one R2); 0: it was there already. */
  moves: number;
  /** From the step before it done (the timer's start, for the first) to this one done; before its first turn; turning. */
  totalMs: number;
  recognitionMs: number;
  executionMs: number;
  /** The first side: what was made. */
  made?: "face" | "layer";
  /** The fewest turns the step takes from where it began: a face or a layer by the solver, a case by its algorithm. Unset: not known. */
  shortest?: number;
  /** The case it began from; null: none of the sets'; unset: the first side has none. */
  case?: PocketStepCase | null;
}

export interface PocketSolveSteps {
  steps: PocketSolveStep[];
  solved: boolean;
}

const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
const isRotation = (m: Move) => m.family === "x" || m.family === "y" || m.family === "z";

interface SetCase {
  name: string;
  alg: Move[];
  length: number;
}
/** A set's cases with the algorithm that says what each is; read each time (the user's default may have changed). */
function casesOf(set: PocketStepSet): SetCase[] {
  const out: SetCase[] = [];
  for (const c of caseList(set).cases()) {
    const text = getDefaultVariant(c)?.alg;
    if (!text?.trim()) continue;
    try {
      const alg = parseAlg(strip(text));
      out.push({ name: c.name, alg, length: alg.filter((m) => !isRotation(m)).length });
    } catch {
      // not an algorithm (a note in its place): no case to tell by it
    }
  }
  return out;
}

/** The case of these sets that `state` is, by the algorithm that does it. */
function caseOf(state: State, step: Exclude<PocketStepId, "side">, sets: Map<PocketStepSet, SetCase[]>): PocketStepCase | null {
  for (const set of SETS_OF[step]) {
    let cases = sets.get(set);
    if (!cases) sets.set(set, (cases = casesOf(set)));
    const hit = cases.find((c) => (step === "orient" ? pocketOrientedBy(state, c.alg) : pocketSolvedBy(state, c.alg)));
    if (hit) return { set, name: hit.name, length: hit.length };
  }
  return null;
}

const known = new Map<string, PocketSolveSteps | null>();
/** The sets' edits `known` is of: a case is told by their algorithms, so a change to one starts it anew. */
let knownAt = -1;

/** The steps of a 2x2 solve, or null where there are none to tell (no moves recorded, a scramble that isn't moves). */
export function pocketSolveSteps(record: SolveRecord, sets: Map<PocketStepSet, SetCase[]> = new Map()): PocketSolveSteps | null {
  if (record.puzzle !== "2x2" || !record.moves.length) return null;
  if (knownAt !== caseListEdits()) {
    known.clear();
    knownAt = caseListEdits();
  }
  const cached = known.get(record.id);
  if (cached !== undefined) return cached;
  let out: PocketSolveSteps | null = null;
  try {
    const start = applyMoves(solvedState(), record.scramble);
    const moves = parseAlg(record.moves.map((m) => m.move).join(" "));
    const told = pocketSteps(start, moves);
    const at = (i: number) => record.moves[i]!.relativeMs;
    out = {
      solved: told.solved,
      steps: told.steps.map((s): PocketSolveStep => {
        const began = s.from > 0 ? at(s.from - 1) : 0;
        const done = s.to > s.from;
        const first = done ? Math.max(began, at(s.from)) : began;
        const end = done ? Math.max(first, at(s.to - 1)) : began;
        const step: PocketSolveStep = {
          id: s.id,
          from: s.from,
          to: s.to,
          moves: collapseIdenticalMoves(record.moves.slice(s.from, s.to).map((m) => m.move)).length,
          totalMs: end - began,
          recognitionMs: first - began,
          executionMs: end - first,
        };
        if (s.id === "side") {
          if (told.side) {
            step.made = told.side;
            step.shortest = pocketGoalDistance(s.state, told.side);
          }
        } else {
          step.case = caseOf(s.state, s.id, sets);
          if (step.case) step.shortest = step.case.length;
        }
        return step;
      }),
    };
  } catch {
    out = null;
  }
  known.set(record.id, out);
  return out;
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
  meanMoves: number;
  /** The turns of its algorithm. */
  length: number;
  lastAt: number;
}

export interface PocketSideStats {
  count: number;
  /** How many of them were a whole layer. */
  layers: number;
  meanMs: number;
  meanMoves: number;
  /** Turns over the fewest there were, on average. */
  meanOver: number;
}

export const pocketCaseKey = (c: Pick<PocketStepCase, "set" | "name">): string => `${c.set}:${c.name}`;
const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Every case that came up in these solves' steps, with how it went, and the first side. A solve given up (DNF), or not finished, isn't a timed run through its steps. */
export function collectPocketCaseStats(solves: readonly SolveRecord[]): { cases: Map<string, PocketCaseStats>; side: PocketSideStats; solves: number } {
  const sets = new Map<PocketStepSet, SetCase[]>();
  const seen = new Map<string, { c: PocketStepCase; steps: PocketSolveStep[]; lastAt: number }>();
  const sides: PocketSolveStep[] = [];
  let counted = 0;
  for (const record of solves) {
    if (record.puzzle !== "2x2" || record.isDNF) continue;
    const told = pocketSolveSteps(record, sets);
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
      meanMoves: avg(e.steps.map((s) => s.moves)),
      lastAt: e.lastAt,
    });
  }
  const side: PocketSideStats = {
    count: sides.length,
    layers: sides.filter((s) => s.made === "layer").length,
    meanMs: avg(sides.map((s) => s.totalMs)),
    meanMoves: avg(sides.map((s) => s.moves)),
    meanOver: avg(sides.filter((s) => s.shortest !== undefined).map((s) => Math.max(0, s.moves - s.shortest!))),
  };
  return { cases, side, solves: counted };
}
