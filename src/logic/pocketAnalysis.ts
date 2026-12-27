/**
 * A 2x2 scramble the way a solver could go, by method and by the colour of
 * the first side (Analyze on a 2x2):
 *
 *   Ortega  a face in the fewest turns, the top made one colour (Ortega
 *           OLL), the corners put home (PBL);
 *   CLL     a layer in the fewest turns, the rest by a CLL algorithm;
 *   EG      a face in the fewest turns, the rest by the algorithm of CLL,
 *           EG-1 or EG-2 that the face left
 *           (both: by a PBL where the top is one colour already).
 *
 * The first side is cubecore's shortest (one of them); a case's algorithm
 * is the user's default one, done as cubecore says it is done there (the
 * hold, the turn of the top before and after). A line's length is its turns
 * of faces: turning the whole cube costs none.
 */

import { FACES, type Face, type Move, type State, applyMoves, isPocketSolved, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { type PocketAlgUse, pocketGoalSolutions, pocketOrientWith, pocketOriented, pocketSolveWith } from "@wodzik/cubecore/solve";
import { type PocketStepCase, type PocketStepSet, pocketCasesAt, pocketOrientCases } from "./pocketSolveSteps";

export type PocketMethod = "ortega" | "cll" | "eg";
export const POCKET_METHODS: readonly PocketMethod[] = ["ortega", "cll", "eg"];
export const POCKET_METHOD_LABEL: Record<PocketMethod, string> = { ortega: "Ortega", cll: "CLL", eg: "EG" };

export interface PocketLineRow {
  label: string;
  moves: Move[];
  /** The case the row's algorithm is of. */
  case?: PocketStepCase;
  /** Said beside the moves. */
  detail?: string;
}

export interface PocketLine {
  method: PocketMethod;
  /** The colour of the first side (the face of a solved cube that has it). */
  face: Face;
  rows: PocketLineRow[];
  /** Its turns of faces; a line that couldn't be finished (no case of the sets fits) is not among the lines. */
  length: number;
}

const isRotation = (m: Move) => m.family === "x" || m.family === "y" || m.family === "z";
const turns = (moves: readonly Move[]): number => moves.filter((m) => !isRotation(m)).length;
/** Turns of one kind that follow each other, as one (y2 y' is y, U U is U2; none, where they undo each other). */
function tidy(moves: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of moves) {
    const before = out[out.length - 1];
    if (!before || before.family !== m.family) {
      out.push(m);
      continue;
    }
    const sum = (((before.amount + m.amount) % 4) + 4) % 4;
    out.pop();
    if (sum) out.push({ ...m, amount: (sum === 3 ? -1 : sum) as Move["amount"] });
  }
  return out;
}
const whole = (use: PocketAlgUse): Move[] => tidy([...use.hold, ...use.top, ...use.alg, ...use.last]);
/**
 * An algorithm without the turns of the top written at its ends (also past
 * a turn of the whole cube about the top, which changes nothing of them):
 * the turn before it and the last one are found for the position (cubecore),
 * and would be turned twice. One that tilts the cube (x, z) is left as it is
 * written from the tilt on: its U is not the top's all the way through.
 */
export function pocketAlgCore(alg: readonly Move[]): Move[] {
  const about = (m: Move) => m.family === "U" || m.family === "y";
  const tilt = alg.findIndex((m) => m.family === "x" || m.family === "z");
  if (tilt >= 0) {
    // Only what is before the tilt is the top's for certain.
    let from = 0;
    while (from < tilt && about(alg[from]!)) from++;
    return [...alg.slice(0, from).filter((m) => m.family === "y"), ...alg.slice(from)];
  }
  let from = 0;
  let to = alg.length;
  while (from < to && about(alg[from]!)) from++;
  while (to > from && about(alg[to - 1]!)) to--;
  return [...alg.slice(0, from).filter((m) => m.family === "y"), ...alg.slice(from, to), ...alg.slice(to).filter((m) => m.family === "y")];
}
const LAST_TURNS = ["R", "R2", "R'", "U", "U2", "U'", "F", "F2", "F'"].map((t) => parseAlg(t));

/** The row that finishes a cube by an algorithm of these sets — the shortest there is; null: none fits. */
function solvingRow(state: State, sets: readonly PocketStepSet[], face: Face, label: (set: PocketStepSet) => string): PocketLineRow | null {
  const hits = pocketCasesAt(state, sets);
  const across = FACES[(FACES.indexOf(face) + 3) % 6]!;
  const shortest = (over: boolean): PocketLineRow | null => {
    let best: PocketLineRow | null = null;
    for (const hit of hits) {
      // Over the first side; a PBL, which is of both faces, over either.
      const down = over ? (hit.case.set === "2x2-ortega-pbl" ? [face, across] : [face]) : undefined;
      const use = pocketSolveWith(state, pocketAlgCore(hit.alg), down);
      if (!use) continue;
      const moves = whole(use);
      if (!best || turns(moves) < turns(best.moves)) best = { label: label(hit.case.set), moves, case: hit.case };
    }
    return best;
  };
  // (No case over the first side — sets with cases taken out: one over another side, so that the line ends.)
  return shortest(true) ?? shortest(false);
}

/** What is left of a cube that needs no algorithm: nothing, or one turn. undefined: more than that. */
function lastTurn(state: State): PocketLineRow | null | undefined {
  if (isPocketSolved(state)) return null;
  const turn = LAST_TURNS.find((t) => isPocketSolved(applyMoves(state, t)));
  return turn ? { label: "Last turn", moves: [...turn] } : undefined;
}

const SET_LABEL: Record<PocketStepSet, string> = { "2x2-ortega-oll": "OLL", "2x2-ortega-pbl": "PBL", "2x2-cll": "CLL", "2x2-eg1": "EG-1", "2x2-eg2": "EG-2" };

function lineOf(start: State, method: PocketMethod, face: Face): PocketLine | null {
  const goal = method === "cll" ? "layer" : "face";
  const first = pocketGoalSolutions(start, goal, face, 1)[0];
  if (!first) return null;
  const rows: PocketLineRow[] = [{ label: goal === "layer" ? "Layer" : "Face", moves: first, detail: first.length ? undefined : "made already" }];
  let state = applyMoves(start, first);
  const add = (row: PocketLineRow) => {
    rows.push(row);
    state = applyMoves(state, row.moves);
  };
  /** The rest by one algorithm of these sets, or by a last turn; false: no case fits. */
  const finish = (sets: readonly PocketStepSet[]): boolean => {
    const left = lastTurn(state);
    if (left !== undefined) {
      if (left) add(left);
      return true;
    }
    const row = solvingRow(state, sets, face, (set) => SET_LABEL[set]);
    if (!row) return false;
    add(row);
    return true;
  };

  if (method === "ortega") {
    if (!pocketOriented(state, [face])) {
      let best: PocketLineRow | null = null;
      for (const c of pocketOrientCases()) {
        const use = pocketOrientWith(state, pocketAlgCore(c.alg), [face]);
        if (use && (!best || turns(whole(use)) < turns(best.moves))) best = { label: "OLL", moves: whole(use), case: c.case };
      }
      if (!best) return null;
      add(best);
    }
    if (!finish(["2x2-ortega-pbl"])) return null;
    // (The top one colour already is no case of CLL or EG: what is left is a PBL.)
  } else if (!finish(method === "cll" ? ["2x2-cll", "2x2-ortega-pbl"] : ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-ortega-pbl"])) return null;

  return { method, face, rows, length: rows.reduce((n, r) => n + turns(r.moves), 0) };
}

/** The method's lines for a scramble, one per colour of the first side that can be finished, shortest first. Throws where the scramble isn't moves. */
export function pocketLines(scramble: string, method: PocketMethod): PocketLine[] {
  const start = applyMoves(solvedState(), scramble);
  const lines = FACES.map((face) => lineOf(start, method, face)).filter((l): l is PocketLine => l !== null);
  return lines.sort((a, b) => a.length - b.length);
}
