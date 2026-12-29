/**
 * A 2x2 scramble the ways a solver could go, by method (Analyze on a 2x2):
 *
 *   Ortega  a face in the fewest turns, the top made one colour (Ortega
 *           OLL), the corners put home (PBL);
 *   CLL     a layer in the fewest turns, the rest by a CLL algorithm;
 *   EG      a face in the fewest turns, the rest by the algorithm of CLL,
 *           EG-1 or EG-2 that the face left — or by LEG-1's, another
 *           algorithm for an EG-1 position
 *           (both: by a PBL where the top is one colour already);
 *   TCLL    a layer but for one corner, twisted in its place, in the
 *           fewest turns, the rest by a TCLL algorithm;
 *   LS      a layer but for one corner, which is out of its place (a
 *           corner of the top in it), the rest by an LS algorithm.
 *
 * A line is one way to the first side and the best there is after it. The
 * first sides are all of cubecore's for each colour, up to two turns longer
 * than that colour's shortest: a longer one can leave a better case. A
 * case's algorithm is the shortest there of those on the user's list (the
 * default one where none is shorter), done as cubecore says it is done (the
 * hold, the turn of the top before and after). A line's length is its turns
 * of faces — turning the whole cube costs none, an algorithm is as long as
 * it is written — with a turn that ends one step and the turn that begins
 * the next as the one turn they are on the cube where they are of the same
 * face (none, where they undo each other: the turns behind them meet then
 * in their turn).
 */

import { FACES, type Face, type Frame, IDENTITY_FRAME, type Move, type State, applyMoves, formatAlg, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { type PocketAlgUse, pocketGoalSolutions, pocketOrientWith, pocketOriented, pocketSolveWith } from "@wodzik/cubecore/solve";
import { type PocketSet, isShortLayerSet } from "./pocketSets";
import { type PocketSetCase, pocketCasesAt, pocketCasesEdits, pocketOrientCases, pocketSetLabel } from "./pocketSolveSteps";

export type PocketMethod = "ortega" | "cll" | "eg" | "tcll" | "ls";
export const POCKET_METHODS: readonly PocketMethod[] = ["ortega", "cll", "eg", "tcll", "ls"];
export const POCKET_METHOD_LABEL: Record<PocketMethod, string> = { ortega: "Ortega", cll: "CLL", eg: "EG", tcll: "TCLL", ls: "LS" };
/** What a method's first step makes (cubecore's goal) and what the step is called. */
const FIRST: Record<PocketMethod, { goal: "face" | "layer" | "twisted" | "short"; label: string }> = {
  ortega: { goal: "face", label: "Face" },
  cll: { goal: "layer", label: "Layer" },
  eg: { goal: "face", label: "Face" },
  tcll: { goal: "twisted", label: "Twisted layer" },
  ls: { goal: "short", label: "Short layer" },
};

export interface PocketLineRow {
  label: string;
  moves: Move[];
  /** The case the row's algorithm is of. */
  case?: PocketSetCase;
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
  /** The colour of the first side (the face of a solved cube that has it); `faces`: every colour it is of, where it makes two sides at once. */
  face: Face;
  faces: Face[];
  rows: PocketLineRow[];
  /** Its turns on the cube (`pocketLineLength` of its rows): the turns that meet between steps as one; a line that couldn't be finished (no case of the sets fits) is not among the lines. */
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
/**
 * How many turns a line of these rows is on the cube. A row's own turns are counted as the cube reports them (a
 * written turn is one; a slice, if there were one, two). Where rows meet — the turn one ends in and the next one's
 * first of one face — the two are one turn, or none where they undo each other; and then the turns behind them
 * meet in their turn (only undone turns let the ones behind meet: what is left of two that met is the later row's
 * own). Turns of one row are never taken as one: an algorithm is as long as it is written. A row with no turn in it
 * is no row to this.
 */
export function pocketLineLength(rows: readonly (readonly Move[])[]): number {
  const left: { family: Move["family"]; quarters: number; row: number }[] = [];
  let frame: Frame = IDENTITY_FRAME;
  for (const [row, moves] of rows.entries()) {
    const told = toFaceTurns(moves, frame, { pocket: true });
    frame = told.frame;
    for (const m of told.moves) {
      const before = left[left.length - 1];
      if (before?.family !== m.family || before.row === row) {
        left.push({ family: m.family, quarters: quarters(m), row });
        continue;
      }
      // (What is left of the two is the later row's: its own next turn doesn't meet it.)
      left.pop();
      const sum = (before.quarters + quarters(m)) % 4;
      if (sum) left.push({ family: m.family, quarters: sum, row });
    }
  }
  return left.length;
}

const AXIS: Partial<Record<Move["family"], number>> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };
/** Written so that no two of its turns can be one on the cube: turns of the six faces, each on another axis than the one before, the cube not turned between them. */
function plain(moves: readonly Move[]): boolean {
  let before: number | undefined;
  let turned = false;
  for (const m of moves) {
    if (isRotation(m)) {
      turned = before !== undefined;
      continue;
    }
    const axis = AXIS[m.family];
    if (axis === undefined || axis === before || turned) return false;
    before = axis;
  }
  return true;
}

/**
 * A way to finish a position: its rows, their turns on the cube (`pocketLineLength` of them), its first turn as the
 * cube reports it, and how many of its rows are by an algorithm that isn't the case's default.
 */
interface Finish {
  rows: PocketLineRow[];
  turns: number;
  /** (Worked out when asked for: a way that follows a row is never asked.) */
  lead: () => Move | undefined;
  others: number;
  /**
   * Ortega's OLL and then a PBL: the OLL (`own`: its turns) with each PBL there is after it (rows not yet marked as
   * meeting; `saved`: the turns saved where the two meet). The PBL of `rows` is the shortest after the OLL alone —
   * where the first side undoes the OLL's turns from its front and a PBL from its back until they meet, another PBL
   * can be shorter on the whole: those are tried then.
   */
  pairs?: { own: number; all: { rows: PocketLineRow[]; saved: number }[] };
}
const NOTHING: Finish = { rows: [], turns: 0, lead: () => undefined, others: 0 };

/** Rows marked where they meet: the turn one ends in and the next one's first of one face, as the cube reports them. */
function marked(rows: readonly PocketLineRow[]): PocketLineRow[] {
  const out = rows.map((r) => ({ ...r }));
  let frame: Frame = IDENTITY_FRAME;
  let last: { turn: Move; row: number } | null = null;
  for (const [k, row] of out.entries()) {
    const told = toFaceTurns(row.moves, frame, { pocket: true });
    frame = told.frame;
    if (!told.moves.length) continue;
    if (last && last.turn.family === told.moves[0]!.family) {
      out[last.row]!.joinsNext = true;
      row.joinsLast = true;
    }
    last = { turn: told.moves[told.moves.length - 1]!, row: k };
  }
  return out;
}
/** A row's first turn as the cube reports it, from a cube held so (a turn of the whole cube before it changes which face that is). */
const leadOf = (row: PocketLineRow, frame: Frame = IDENTITY_FRAME): Move | undefined =>
  toFaceTurns(row.moves.slice(0, row.moves.findIndex((m) => !isRotation(m)) + 1), frame, { pocket: true }).moves[0];
/** A row alone (`count`: its turns on the cube, where they are known). */
function oneRow(row: PocketLineRow, count?: number): Finish {
  let first: Move | undefined | null = null;
  return {
    rows: [row],
    // (Written plain, its turns are the cube's: nothing to ask it.)
    turns: count ?? (plain(row.moves) ? turns(row.moves) : reported(row.moves).length),
    lead: () => (first === null ? (first = leadOf(row)) : first),
    others: row.other ? 1 : 0,
  };
}

/**
 * An algorithm's turns on the cube as it is done somewhere: they are the same however the cube is held for it, so
 * they are counted once for the algorithm and the turns of the top around it.
 */
const counted = new WeakMap<readonly Move[], Map<number, number>>();
function useTurns(alg: readonly Move[], use: PocketAlgUse, moves: readonly Move[]): number {
  if (plain(moves)) return turns(moves);
  let known = counted.get(alg);
  if (!known) counted.set(alg, (known = new Map()));
  const key = (use.top[0]?.amount ?? 0) * 10 + (use.last.find((m) => !isRotation(m))?.amount ?? 0);
  let n = known.get(key);
  if (n === undefined) known.set(key, (n = reported(moves).length));
  return n;
}

/** Do two turns meet — of one face — and what is left of them: "one" turn, or "none" (they undo each other). */
const meeting = (last: Move | undefined, next: Move | undefined): "one" | "none" | null =>
  !last || !next || last.family !== next.family ? null : (quarters(last) + quarters(next)) % 4 === 0 ? "none" : "one";

/**
 * A row (`mine`: as the cube reports it, and how it leaves the cube held; `own`: its turns on the cube) and then a way
 * on from it: do the turn the row ends in and the way's first meet, and how many turns on the cube the two are.
 */
function joined(row: PocketLineRow, mine: { moves: Move[]; frame: Frame }, own: number, rest: Finish): { meets: boolean; turns: number } {
  const next = rest.rows[0];
  if (!next) return { meets: false, turns: own };
  // (The way's first turn from where the row leaves the cube held.)
  const meet = meeting(mine.moves[mine.moves.length - 1], leadOf(next, mine.frame));
  if (!meet) return { meets: false, turns: own + rest.turns };
  // One turn where they meet and nothing more — unless they undo each other, and the turns behind them meet: counted on the whole of it then.
  // (Only undone turns let the ones behind meet: what is left of two that met is the later row's own.)
  if (meet === "one") return { meets: true, turns: own + rest.turns - 1 };
  return { meets: true, turns: pocketLineLength([row.moves, ...rest.rows.map((r) => r.moves)]) };
}

/** What is left of a cube that needs no algorithm: nothing, or one turn. undefined: more than that. */
function lastTurn(state: State): PocketLineRow | null | undefined {
  if (isPocketSolved(state)) return null;
  const turn = LAST_TURNS.find((t) => isPocketSolved(applyMoves(state, t)));
  return turn ? { label: "Last turn", moves: [...turn] } : undefined;
}

/** The ways a position is finished by one algorithm of these sets — each algorithm the user has for a case that fits — or by a last turn. */
function solvings(state: State, sets: readonly PocketSet[], face: Face): Finish[] {
  const left = lastTurn(state);
  if (left !== undefined) return [left ? oneRow(left) : NOTHING];
  const hits = pocketCasesAt(state, sets);
  const across = FACES[(FACES.indexOf(face) + 3) % 6]!;
  const ways = (over: boolean): Finish[] => {
    const out: Finish[] = [];
    for (const hit of hits) {
      // Over the first side; a PBL, which is of both faces, over either. (A layer twisted or a corner short is no side of one colour to hold down: its algorithm is done however it solves the position — over another layer than the line's where the position is such a layer in two colours, or the algorithm fits it from another side.)
      const down = over && !isShortLayerSet(hit.case.set) ? (hit.case.set === "2x2-ortega-pbl" ? [face, across] : [face]) : undefined;
      for (const [i, alg] of hit.algs.entries()) {
        const use = pocketSolveWith(state, pocketAlgCore(alg), down);
        if (!use) continue;
        const moves = whole(use);
        out.push(oneRow({ label: pocketSetLabel(hit.case.set), moves, case: hit.case, ...(i > 0 && { other: true }) }, useTurns(alg, use, moves)));
      }
    }
    return out;
  };
  // (No case over the first side — sets with cases taken out: one over another side, so that the line ends.)
  const over = ways(true);
  return over.length ? over : ways(false);
}

/** A first side (its turns: R, U and F, the cube held as at the start) and then a way: how many turns on the cube, whether the two meet, and whether they undo each other. */
function after(first: readonly Move[], way: Finish): { length: number; meets: boolean; undone: boolean } {
  const meet = meeting(first[first.length - 1], way.lead());
  if (!meet) return { length: first.length + way.turns, meets: false, undone: false };
  // (A way of two rows is counted with its own rows met first: the same number, unless the second row eats the first to its last turn — no list of algorithms does.)
  if (meet === "one") return { length: first.length + way.turns - 1, meets: true, undone: false };
  return { length: pocketLineLength([first, ...way.rows.map((r) => r.moves)]), meets: true, undone: true };
}

/** The best of the ways after a first side: the fewest turns on the cube; of equals the one by default algorithms, then the first. */
function best(ways: readonly Finish[], first: readonly Move[]): Pick | null {
  let out: Pick | null = null;
  const better = (than: Pick | null, way: Finish, length: number) => !than || length < than.length || (length === than.length && way.others < than.way.others);
  for (const way of ways) {
    const { length, meets, undone } = after(first, way);
    if (better(out, way, length)) out = { way, length, meets };
    // The first side undoes the OLL's first turn: its PBLs anew, each on the whole of the line.
    if (!undone || !way.pairs) continue;
    // (Only where the two eat the OLL up between them: no more of its turns go than are saved at either end. This
    // takes it that the first side makes the line's own PBL no longer than it counts alone — so it is with the
    // sets' algorithms: none eats more than its OLL's back half.)
    const { own, all } = way.pairs;
    const front = first.length + own - pocketLineLength([first, way.rows[0]!.moves]);
    for (const { rows, saved } of all) {
      if (front + saved < own - 1) continue;
      const whole = pocketLineLength([first, ...rows.map((r) => r.moves)]);
      const other: Finish = { rows, turns: whole - first.length, lead: way.lead, others: rows.filter((r) => r.other).length };
      if (better(out, other, whole)) out = { way: { ...other, rows: marked(rows) }, length: whole, meets: true };
    }
  }
  return out;
}
interface Pick {
  way: Finish;
  length: number;
  meets: boolean;
}

const SETS_AFTER: Record<Exclude<PocketMethod, "ortega">, readonly PocketSet[]> = {
  cll: ["2x2-cll", "2x2-ortega-pbl"],
  // (LEG-1 after EG-1: of two algorithms as short for a position, EG-1's is the line's.)
  eg: ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-leg1", "2x2-ortega-pbl"],
  tcll: ["2x2-tcll-plus", "2x2-tcll-minus"],
  ls: ["2x2-ls1", "2x2-ls2", "2x2-ls3", "2x2-ls4", "2x2-ls5", "2x2-ls6", "2x2-ls7", "2x2-ls8", "2x2-ls9"],
};

/** The ways the method finishes a position with its first side made (in R, U and F turns: the cube as it was held). */
function finishes(state: State, method: PocketMethod, face: Face): Finish[] {
  // (The top one colour already is no case of CLL or EG: what is left is a PBL.)
  if (method !== "ortega") return solvings(state, SETS_AFTER[method], face);
  if (pocketOriented(state, [face])) return solvings(state, ["2x2-ortega-pbl"], face);
  const out: Finish[] = [];
  for (const oll of orientings(state, face)) {
    const left = applyMoves(state, oll.moves);
    const mine = toFaceTurns(oll.moves, IDENTITY_FRAME, { pocket: true });
    const own = mine.moves.length;
    // The PBL that is shortest after this OLL, the turns that meet counted; of equals the one by its default algorithm.
    let pick: { rest: Finish; meets: boolean; turns: number } | null = null;
    const all: { rows: PocketLineRow[]; saved: number }[] = [];
    for (const rest of solvings(left, ["2x2-ortega-pbl"], face)) {
      const both = joined(oll, mine, own, rest);
      all.push({ rows: [oll, ...rest.rows], saved: own + rest.turns - both.turns });
      if (!pick || both.turns < pick.turns || (both.turns === pick.turns && rest.others < pick.rest.others)) pick = { rest, ...both };
    }
    if (!pick) continue;
    const [next, ...more] = pick.rest.rows;
    const rows = pick.meets ? [{ ...oll, joinsNext: true }, { ...next!, joinsLast: true }, ...more] : [oll, ...pick.rest.rows];
    out.push({ rows, turns: pick.turns, lead: () => mine.moves[0], others: (oll.other ? 1 : 0) + pick.rest.others, ...(all.length > 1 && { pairs: { own, all } }) });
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
const REMEMBERED = 5_000;
function finishesOf(state: State, method: PocketMethod, face: Face): Finish[] {
  if (finishedAt !== pocketCasesEdits()) {
    finished.clear();
    oriented.clear();
    finishedAt = pocketCasesEdits();
  }
  // (Positions are without end, a scramble after a scramble; the ways to orient are a few hundred and stay.)
  if (finished.size > REMEMBERED) finished.clear();
  const key = `${method}|${face}|${pocketFacelets(state)}`;
  let ways = finished.get(key);
  if (!ways) finished.set(key, (ways = finishes(state, method, face)));
  return ways;
}

function linesOf(start: State, method: PocketMethod, face: Face): PocketLine[] {
  const { goal, label } = FIRST[method];
  const out: PocketLine[] = [];
  for (const first of pocketGoalSolutions(start, goal, face, Infinity, POCKET_FIRST_EXTRA)) {
    const pick = best(finishesOf(applyMoves(start, first), method, face), first);
    if (!pick) continue;
    const side: PocketLineRow = { label, moves: first, ...(!first.length && { detail: "made already" }), ...(pick.meets && { joinsNext: true }) };
    const rows = pick.meets ? [side, { ...pick.way.rows[0]!, joinsLast: true }, ...pick.way.rows.slice(1)] : [side, ...pick.way.rows];
    out.push({ method, face, faces: [face], rows, length: pick.length, first: first.length });
  }
  return out;
}

/** A line's own algorithms only: none of its rows is by another than the case's default. */
const byDefaults = (line: PocketLine): boolean => line.rows.every((r) => !r.other);

/**
 * The method's lines for a scramble — one for each first side that can be finished, in every colour it is of —
 * shortest first; of equals the one by default algorithms, then the shorter first side. Throws where the scramble
 * isn't moves.
 */
export function pocketLines(scramble: string, method: PocketMethod): PocketLine[] {
  const start = applyMoves(solvedState(), scramble);
  // (A first side that makes two colours' sides at once, finished the same way, is one line of both colours.)
  const seen = new Map<string, PocketLine>();
  for (const face of FACES)
    for (const line of linesOf(start, method, face)) {
      const moves = `${line.first} ${formatAlg(line.rows.flatMap((r) => r.moves))}`;
      const same = seen.get(moves);
      if (same) same.faces.push(face);
      else seen.set(moves, line);
    }
  return [...seen.values()].sort((a, b) => a.length - b.length || Number(!byDefaults(a)) - Number(!byDefaults(b)) || a.first - b.first);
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
