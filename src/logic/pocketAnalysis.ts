/**
 * A 2x2 scramble the ways a solver could go, by method (Analyze on a 2x2):
 *
 *   Ortega  a face in the fewest turns, the top made one colour (Ortega
 *           OLL), the corners put home (PBL);
 *   CLL     a layer in the fewest turns, the rest by a CLL algorithm;
 *   EG      a face in the fewest turns, the rest by the algorithm of CLL,
 *           EG-1 or EG-2 that the face left
 *           (both: by a PBL where the top is one colour already).
 *
 * A line is one way to the first side and the best there is after it. The
 * first sides are all of cubecore's for each colour, up to two turns longer
 * than that colour's shortest: a longer one can leave a better case. A
 * case's algorithm is the shortest there of those on the user's list (the
 * default one where none is shorter), done as cubecore says it is done (the
 * hold, the turn of the top before and after). A line's length is its turns
 * of faces — turning the whole cube costs none — with a turn that ends one
 * step and the turn that begins the next counted as the one turn they are
 * on the cube where they are of the same face (none, where they undo each
 * other).
 */

import { FACES, type Face, type Frame, IDENTITY_FRAME, type Move, type State, applyMoves, formatAlg, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { type PocketAlgUse, pocketGoalSolutions, pocketOrientWith, pocketOriented, pocketSolveWith } from "@wodzik/cubecore/solve";
import { type PocketStepCase, type PocketStepSet, pocketCasesAt, pocketCasesEdits, pocketOrientCases, pocketSetLabel } from "./pocketSolveSteps";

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
  /** The algorithm is not the case's default one: another on the user's list, shorter here. */
  other?: boolean;
  /** Its last turn and the next step's first are one turn of a face (or none); and its first with the one before. */
  joinsNext?: boolean;
  joinsLast?: boolean;
}

export interface PocketLine {
  method: PocketMethod;
  /** The colour of the first side (the face of a solved cube that has it). */
  face: Face;
  rows: PocketLineRow[];
  /** Its turns of faces, the turns that meet between steps as one; a line that couldn't be finished (no case of the sets fits) is not among the lines. */
  length: number;
  /** The turns of its first side. */
  first: number;
}

/** How many turns longer than the shortest for its colour a first side may be. */
export const POCKET_FIRST_EXTRA = 2;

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

/** The turns as a 2x2 reports them (GLOSSARY: Reported turns): R, U and F only, so that two turns that are one on the cube have one letter. */
const reported = (moves: readonly Move[]): Move[] => toFaceTurns(moves, IDENTITY_FRAME, { pocket: true }).moves;
const quarters = (m: Move): number => ((m.amount % 4) + 4) % 4;
/** The turns two that meet save: one where they are one turn of a face, both where they undo each other. */
const saved = (last: Move | undefined, next: Move | undefined): number => (!last || !next || last.family !== next.family ? 0 : (quarters(last) + quarters(next)) % 4 === 0 ? 2 : 1);
/** A way to finish a position: its rows, their turns (those that meet between them as one), and its first turn as the cube reports it. */
interface Finish {
  rows: PocketLineRow[];
  turns: number;
  lead: Move | undefined;
}
const NOTHING: Finish = { rows: [], turns: 0, lead: undefined };
/** A row's first turn as the cube reports it, from a cube held so (a turn of the whole cube before it changes which face that is). */
const leadOf = (row: PocketLineRow, frame: Frame = IDENTITY_FRAME): Move | undefined =>
  toFaceTurns(row.moves.slice(0, row.moves.findIndex((m) => !isRotation(m)) + 1), frame, { pocket: true }).moves[0];
const oneRow = (row: PocketLineRow): Finish => ({ rows: [row], turns: turns(row.moves), lead: leadOf(row) });
/** A row (`mine`: as the cube reports it) and then a way on from it: the turn the row ends in and the way's first as one, where they are. */
function then(row: PocketLineRow, mine: { moves: Move[]; frame: Frame }, rest: Finish): Finish {
  const next = rest.rows[0];
  if (!next) return { rows: [row], turns: turns(row.moves), lead: mine.moves[0] };
  // (The way's first turn from where the row leaves the cube held.)
  const join = saved(mine.moves.at(-1), leadOf(next, mine.frame));
  const rows = join ? [{ ...row, joinsNext: true }, { ...next, joinsLast: true }, ...rest.rows.slice(1)] : [row, ...rest.rows];
  return { rows, turns: turns(row.moves) + rest.turns - join, lead: mine.moves[0] };
}

/** What is left of a cube that needs no algorithm: nothing, or one turn. undefined: more than that. */
function lastTurn(state: State): PocketLineRow | null | undefined {
  if (isPocketSolved(state)) return null;
  const turn = LAST_TURNS.find((t) => isPocketSolved(applyMoves(state, t)));
  return turn ? { label: "Last turn", moves: [...turn] } : undefined;
}

/** The ways a position is finished by one algorithm of these sets — each algorithm the user has for a case that fits — or by a last turn. */
function solvings(state: State, sets: readonly PocketStepSet[], face: Face): Finish[] {
  const left = lastTurn(state);
  if (left !== undefined) return [left ? oneRow(left) : NOTHING];
  const hits = pocketCasesAt(state, sets);
  const across = FACES[(FACES.indexOf(face) + 3) % 6]!;
  const ways = (over: boolean): Finish[] => {
    const out: Finish[] = [];
    for (const hit of hits) {
      // Over the first side; a PBL, which is of both faces, over either.
      const down = over ? (hit.case.set === "2x2-ortega-pbl" ? [face, across] : [face]) : undefined;
      for (const [i, alg] of hit.algs.entries()) {
        const use = pocketSolveWith(state, pocketAlgCore(alg), down);
        if (use) out.push(oneRow({ label: pocketSetLabel(hit.case.set), moves: whole(use), case: hit.case, ...(i > 0 && { other: true }) }));
      }
    }
    return out;
  };
  // (No case over the first side — sets with cases taken out: one over another side, so that the line ends.)
  const over = ways(true);
  return over.length ? over : ways(false);
}

/** The best of the ways after a turn: the fewest turns, the turn that meets its first counted; of equals the first (a case's default algorithm before its others). */
function best(ways: readonly Finish[], last: Move | undefined): { way: Finish; join: number } | null {
  let out: { way: Finish; join: number } | null = null;
  for (const way of ways) {
    const join = saved(last, way.lead);
    if (!out || way.turns - join < out.way.turns - out.join) out = { way, join };
  }
  return out;
}

const SETS_AFTER: Record<Exclude<PocketMethod, "ortega">, readonly PocketStepSet[]> = {
  cll: ["2x2-cll", "2x2-ortega-pbl"],
  eg: ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-ortega-pbl"],
};

/** The ways the method finishes a position with its first side made (in R, U and F turns: the cube as it was held). */
function finishes(state: State, method: PocketMethod, face: Face): Finish[] {
  // (The top one colour already is no case of CLL or EG: what is left is a PBL.)
  if (method !== "ortega") return solvings(state, SETS_AFTER[method], face);
  if (pocketOriented(state, [face])) return solvings(state, ["2x2-ortega-pbl"], face);
  const out: Finish[] = [];
  for (const oll of orientings(state, face)) {
    const after = applyMoves(state, oll.moves);
    const mine = toFaceTurns(oll.moves, IDENTITY_FRAME, { pocket: true });
    // The PBL that is shortest after this OLL, the turns that meet counted.
    let pick: Finish | null = null;
    for (const rest of solvings(after, ["2x2-ortega-pbl"], face)) {
      const both = then(oll, mine, rest);
      if (!pick || both.turns < pick.turns) pick = both;
    }
    if (pick) out.push(pick);
  }
  return out;
}

/**
 * The ways the top is made one colour over the first side: each algorithm the user has for the OLL case it is. They
 * are the same wherever the stickers of the side's colour and of the one across are the same, so they are kept by that.
 */
const oriented = new Map<string, PocketLineRow[]>();
function orientings(state: State, face: Face): PocketLineRow[] {
  const across = FACES[(FACES.indexOf(face) + 3) % 6]!;
  const key = pocketFacelets(state).replace(/./g, (c) => (c === face ? "1" : c === across ? "2" : "."));
  let rows = oriented.get(key);
  if (rows) return rows;
  rows = [];
  for (const c of pocketOrientCases())
    for (const [i, alg] of c.algs.entries()) {
      const use = pocketOrientWith(state, pocketAlgCore(alg), [face]);
      if (use) rows.push({ label: "OLL", moves: whole(use), case: c.case, ...(i > 0 && { other: true }) });
    }
  oriented.set(key, rows);
  return rows;
}

/** Worked out once for a position: a scramble's first sides end in the same ones again and again. */
const finished = new Map<string, Finish[]>();
let finishedAt = -1;
const REMEMBERED = 40_000;
function finishesOf(state: State, method: PocketMethod, face: Face): Finish[] {
  if (finishedAt !== pocketCasesEdits() || finished.size > REMEMBERED) {
    finished.clear();
    oriented.clear();
    finishedAt = pocketCasesEdits();
  }
  const key = `${method}|${face}|${pocketFacelets(state)}`;
  let ways = finished.get(key);
  if (!ways) finished.set(key, (ways = finishes(state, method, face)));
  return ways;
}

function linesOf(start: State, method: PocketMethod, face: Face): PocketLine[] {
  const goal = method === "cll" ? "layer" : "face";
  const out: PocketLine[] = [];
  for (const first of pocketGoalSolutions(start, goal, face, Infinity, POCKET_FIRST_EXTRA)) {
    const last = reported(first).at(-1);
    const pick = best(finishesOf(applyMoves(start, first), method, face), last);
    if (!pick) continue;
    const side: PocketLineRow = { label: goal === "layer" ? "Layer" : "Face", moves: first, ...(!first.length && { detail: "made already" }), ...(pick.join > 0 && { joinsNext: true }) };
    const rows = pick.join ? [side, { ...pick.way.rows[0]!, joinsLast: true }, ...pick.way.rows.slice(1)] : [side, ...pick.way.rows];
    out.push({ method, face, rows, length: first.length + pick.way.turns - pick.join, first: first.length });
  }
  return out;
}

/** A line's own algorithms only: none of its rows is by another than the case's default. */
const byDefaults = (line: PocketLine): boolean => line.rows.every((r) => !r.other);

/**
 * The method's lines for a scramble — one for each first side, in each colour, that can be finished — shortest first;
 * of equals the one by default algorithms, then the shorter first side. Throws where the scramble isn't moves.
 */
export function pocketLines(scramble: string, method: PocketMethod): PocketLine[] {
  const start = applyMoves(solvedState(), scramble);
  // (A first side that makes two colours' sides at once is one line: the first colour's.)
  const seen = new Set<string>();
  const lines = FACES.flatMap((face) => linesOf(start, method, face)).filter((l) => {
    const moves = `${l.first} ${formatAlg(l.rows.flatMap((r) => r.moves))}`;
    return !seen.has(moves) && !!seen.add(moves);
  });
  return lines.sort((a, b) => a.length - b.length || Number(!byDefaults(a)) - Number(!byDefaults(b)) || a.first - b.first);
}

/**
 * A row's moves as they are written in a line: the turn that meets the next row's first (or the last row's last) has
 * a bracket to that side — `R U (R'` then `R') U …` are one turn of R between them.
 */
export function pocketRowText(row: PocketLineRow): string {
  const tokens = row.moves.map((m) => formatAlg([m]));
  const face = (m: Move) => !isRotation(m);
  if (row.joinsLast) {
    const i = row.moves.findIndex(face);
    if (i >= 0) tokens[i] = `${tokens[i]})`;
  }
  if (row.joinsNext) {
    let i = row.moves.length - 1;
    while (i >= 0 && !face(row.moves[i]!)) i--;
    if (i >= 0) tokens[i] = `(${tokens[i]}`;
  }
  return tokens.join(" ");
}
