/**
 * Ortega from every angle (GLOSSARY: Ortega by angle): the two sets
 * `2x2-ortega-oll-angles` and `2x2-ortega-pbl-angles`, made by search.
 *
 * A case of them is a case of Ortega's OLL or PBL as it is met — seen from
 * one side, the top turned as it is — and its algorithms begin from that
 * with no turn of the cube: every face is turned (R U F and L D B, a turn
 * of the top first among them, where turning to the usual algorithm is the
 * cheapest there is), the shortest ways and those a turn longer are all found, and
 * the four that cost the least to execute (logic/algCost, every turn counted, right hand) are
 * kept (`kept`, below): the same turns of the cube held another way are one,
 * the standard set's own turns and one written in R U F alone are among
 * them, and all but the first are written in R U F where they can be.
 * A PBL with the top whole and the bottom to do (the standard cases turned
 * over) is a case too: "Adj down", "Opp down".
 *
 *   bun scripts/ortega-angles.ts          writes src/algs/2x2/ortega-{oll,pbl}-angles.json
 *
 * The standard sets' default algorithms say what the cases are and which
 * view is the first: run after `trim-2x2-algs`.
 */
import { FRAMES, IDENTITY_FRAME, type State, applyMoves, formatAlg, invert, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { readFileSync, writeFileSync } from "node:fs";
import { algCost } from "../src/logic/algCost";
import { canonical } from "../src/logic/turns";

const FACES = ["R", "U", "F", "L", "D", "B"];
const MOVES = FACES.flatMap((f) => [f, `${f}'`, `${f}2`]);
const AXIS: Record<string, number> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };
/** How many turns longer than the shortest an algorithm may be. */
const LONGER = 1;
const KEPT = 4;

interface RawCase { name: string; category: string; algList: { name: string; alg: string; isDefault: boolean }[] }
const standard = (file: string) =>
  (JSON.parse(readFileSync(`src/algs/2x2/${file}.json`, "utf8")) as RawCase[]).map((c) => ({ name: c.name, alg: c.algList.find((v) => v.isDefault)!.alg, algs: c.algList.map((v) => v.alg) }));
const Y: Record<string, string> = { R: "F", F: "L", L: "B", B: "R" };
/**
 * The standard set's algorithms as they are done from every side with no
 * turn of the cube — the faces renamed for the side, a turn of the top
 * before: they are longer than what the search goes to, and may still be
 * the cheapest. (Those written with a turn of the cube in them: not here.)
 */
function usual(algs: readonly string[]): string[] {
  const out: string[] = [];
  for (let alg of algs.filter((a) => !/[xyz()]/.test(a)))
    for (let side = 0; side < 4; side++, alg = alg.replace(/[RFLB]/g, (c) => Y[c]!)) for (const first of ["", "U ", "U2 ", "U' "]) if (!/^[UD]/.test(alg) || !first) out.push(first + alg);
  return out;
}

/**
 * Every way from `start` to the goal in `max` turns at the most: no turn of
 * the top or bottom last (the last turn any 2x2 algorithm ends with — one
 * first is the algorithm's own here, and costs what it costs), no face twice in a row, two faces
 * of one axis in one order only. `far(state, left)`: the goal is further
 * than `left` turns.
 */
function ways(start: State, max: number, far: (s: State, left: number) => boolean, done: (s: State) => boolean): string[] {
  const out: string[] = [];
  const walk = (s: State, path: string[], left: number) => {
    if (far(s, left)) return;
    if (path.length && AXIS[path[path.length - 1]![0]!] !== 1 && done(s)) out.push(path.join(" "));
    if (left === 0) return;
    const last = path[path.length - 1]?.[0];
    for (const m of MOVES) {
      const f = m[0]!;
      if (f === last) continue;
      if (last && AXIS[f] === AXIS[last] && FACES.indexOf(f) < FACES.indexOf(last)) continue;
      walk(applyMoves(s, m), [...path, m], left - 1);
    }
  };
  walk(start, [], max);
  return out;
}

const turnsOf = (alg: string) => alg.split(" ").length;
/** An L, a D or a B in it: 1, else 0 — of two that cost the same, the one in R U F alone is before. */
const lettered = (alg: string) => (/[LDB]/.test(alg) ? 1 : 0);
/** Two algorithms much the same: as long, and all but two of their turns the same. */
const alike = (a: string, b: string) => {
  const x = a.split(" "), y = b.split(" ");
  return x.length === y.length && x.filter((t, i) => t !== y[i]).length <= 2;
};
/** An algorithm as the cube itself is turned by it: a 2x2's L, D or B is the layer across turned, the cube held on by it — the same turns done with the other hand (and two turns that are then one side's, one). */
const reported = (alg: string) => formatAlg(canonical(toFaceTurns(alg, IDENTITY_FRAME, { pocket: true }).moves));

/**
 * The algorithms kept of those found. The same turns of the cube held
 * another way are one (its cheapest hold the one kept); by cost, each
 * unlike those before it (not all but two turns the same). Among them the
 * standard set's own turns (`known`) and one written in R U F alone — each
 * takes a last place where it is missing, the cheapest of all staying
 * first and neither putting out the other. The first is written in its
 * cheapest hold; the others in R U F alone where their turns can be.
 */
function kept(all: string[], known: readonly string[]): { name: string; alg: string; isDefault: boolean }[] {
  // (A turn of the top before what does the case without it: nothing.)
  const whole = new Set(all);
  const found = [...whole].filter((alg) => !(AXIS[alg[0]!] === 1 && whole.has(alg.slice(alg.indexOf(" ") + 1))));
  const ranked = found.map((alg) => ({ alg, cost: algCost(alg, "whole", "right")! })).sort((a, b) => a.cost - b.cost || lettered(a.alg) - lettered(b.alg) || turnsOf(a.alg) - turnsOf(b.alg) || (a.alg < b.alg ? -1 : a.alg > b.alg ? 1 : 0));
  // The holds of each sequence of turns, the cheapest first; the sequences in the order of their cheapest.
  const holds = new Map<string, string[]>();
  for (const r of ranked) {
    const as = reported(r.alg);
    holds.set(as, [...(holds.get(as) ?? []), r.alg]);
  }
  const order = [...holds.values()];
  const usualOnes = new Set(known);
  const plain = (alg: string) => !lettered(alg);
  // What is shown of a sequence's holds: the cheapest of all as it is — the default; of the others the one in R U F alone, where there is one (the same turns, written as a 2x2's are known).
  const shown = (algs: string[], place: number) => (place === 0 ? algs[0]! : (algs.find(plain) ?? algs[0]!));
  // The two kinds wanted among them: the standard set's own turns (in any hold), and one written in R U F alone.
  const kinds = [(algs: string[], _place: number) => algs.some((a) => usualOnes.has(a)), (algs: string[], place: number) => plain(shown(algs, place))];
  const out: string[][] = [];
  for (const algs of order) if (out.length < KEPT && !out.some((o) => alike(o[0]!, algs[0]!))) out.push(algs);
  for (const kind of kinds) {
    if (out.some(kind)) continue;
    const algs = order.find((a) => !out.includes(a) && kind(a, 1));
    if (!algs) continue;
    if (out.length < KEPT) {
      out.push(algs);
      continue;
    }
    // The last place whose turns are not the only ones of a kind.
    const only = (o: string[], place: number) => kinds.some((k) => k(o, place) && out.filter(k).length === 1);
    let place = out.length - 1;
    while (place > 0 && only(out[place]!, place)) place--;
    if (place > 0) out[place] = algs;
  }
  // After the first, by what they cost as they are written.
  const costOf = (alg: string) => ranked.find((r) => r.alg === alg)!.cost;
  const written = [shown(out[0]!, 0), ...out.slice(1).map((algs) => shown(algs, 1)).sort((a, b) => costOf(a) - costOf(b))];
  return written.map((alg, i) => ({ name: `Alg ${i + 1}`, alg, isDefault: i === 0 }));
}

// ─── OLL: the top one colour over a side of one colour ───

const CORNERS = [0, 2, 6, 8];
const STICKERS = [0, 1, 2, 3, 4, 5].flatMap((f) => CORNERS.map((c) => f * 9 + c));
/** Where the top's and the bottom's colours are, and nothing else: what an OLL case is. */
const shape = (s: State) => STICKERS.map((f) => "uxxdxx"[Math.floor(s[f]! / 9)]).join("");
const SHAPE_DONE = shape(solvedState());

function ollCases(): RawCase[] {
  // How far every shape is from done.
  const dist = new Map<string, number>([[SHAPE_DONE, 0]]);
  for (let frontier = [solvedState()], d = 1; frontier.length; d++) {
    const next: State[] = [];
    for (const s of frontier)
      for (const m of MOVES) {
        const n = applyMoves(s, m);
        const k = shape(n);
        if (!dist.has(k)) (dist.set(k, d), next.push(n));
      }
    frontier = next;
  }
  const out: RawCase[] = [];
  for (const c of standard("ortega-oll")) {
    const seen = new Set<string>();
    for (const view of ["", "y", "y2", "y'"]) {
      // The case as its standard algorithm begins, the cube turned: the colours stay where they are for the search (a turn of the cube after, undone).
      const centred = applyMoves(solvedState(), formatAlg(invert(parseAlg(`${view} ${c.alg}`.trim()))));
      const k = shape(centred);
      if (seen.has(k)) continue;
      seen.add(k);
      const found = ways(centred, dist.get(k)! + LONGER, (s, left) => dist.get(shape(s))! > left, (s) => shape(s) === SHAPE_DONE)
        // (As a 2x2 reports itself the side made stays its bottom: the step is told done by that — logic/caseSetup.)
        .concat(usual(c.algs).filter((alg) => shape(applyMoves(centred, alg)) === SHAPE_DONE))
        .filter((alg) => toFaceTurns(alg, IDENTITY_FRAME, { pocket: true }).frame.face.D === "D");
      out.push({ name: view ? `${c.name} · ${view}` : c.name, category: c.name, algList: kept(found, usual(c.algs)) });
    }
  }
  return out;
}

// ─── PBL: both layers' corners home, up to a last turn ───

const TABLE = 7;
const BAR = { F: "front", R: "right", B: "back", L: "left" } as const;
/** A layer as it is seen: whole, a bar on one side, or none (two corners across to swap). Facelets U R F D L B, four each. */
export function layer(f: string, top: boolean): string {
  const pair = (side: number) => (top ? [side * 4, side * 4 + 1] : [side * 4 + 2, side * 4 + 3]);
  const bars = ([["R", 1], ["F", 2], ["L", 4], ["B", 5]] as const).filter(([, side]) => f[pair(side)[0]!] === f[pair(side)[1]!]).map(([face]) => face);
  return bars.length === 4 ? "whole" : bars.length === 1 ? BAR[bars[0]!] : "none";
}

/** The 24 ways a cube is held, and what a turn named in each is to the cube itself (cubecore's report of a 2x2: its DBL corner never moves). */
const TURN = FRAMES.map((frame) =>
  MOVES.map((m) => {
    const told = toFaceTurns(m, frame, { pocket: true });
    return { move: told.moves, frame: told.frame.id };
  }),
);
/** The six colours renamed so that the corner a 2x2 keeps in place is the solved cube's: every position reached from `start` is then told from the one solved cube. */
function plain(start: State): (facelets: string) => string {
  const at = pocketFacelets(start);
  for (const frame of FRAMES) {
    const turned = pocketFacelets(view(solvedState(), frame));
    // (D's third sticker, L's third and B's fourth: the corner at the back, down on the left.)
    if ([14, 18, 23].every((i) => turned[i] === at[i])) {
      const name = new Map([0, 1, 2, 3, 4, 5].map((side) => [turned[side * 4]!, "URFDLB"[side]!]));
      return (facelets) => [...facelets].map((c) => name.get(c)!).join("");
    }
  }
  throw new Error("no such corner");
}

function pblCases(): RawCase[] {
  // How far a position is from solved but for a last turn, up to TABLE turns (further: not in it), the cube's own corner in place.
  const dist = new Map<string, number>();
  const NINE = MOVES.slice(0, 9).map((m) => parseAlg(m));
  let frontier: State[] = ["", ...MOVES.slice(0, 9)].map((t) => applyMoves(solvedState(), t));
  for (const s of frontier) dist.set(pocketFacelets(s), 0);
  for (let d = 1; d <= TABLE; d++) {
    const next: State[] = [];
    for (const s of frontier)
      for (const m of NINE) {
        const n = applyMoves(s, m);
        const k = pocketFacelets(n);
        if (!dist.has(k)) (dist.set(k, d), next.push(n));
      }
    frontier = next;
  }
  /** Solved but for a turn of the top or the bottom, both whole as the cube is held. */
  const done = (s: State) => /^(.)\1{3}.{8}(.)\2{3}/.test(pocketFacelets(s)) && ["", "U", "U2", "U'", "D", "D2", "D'"].some((t) => isPocketSolved(applyMoves(s, t)));
  /** As `ways` (above), the cube followed as it reports itself: its position is looked up as it is. */
  function found(start: State, max: number): string[] {
    const name = plain(start);
    const out: string[] = [];
    const walk = (s: State, frame: number, path: string[], left: number) => {
      const d = left <= TABLE + 1 ? (dist.get(name(pocketFacelets(s))) ?? TABLE + 1) : 0;
      if (d > left) return;
      if (d === 0 && path.length && AXIS[path[path.length - 1]![0]!] !== 1 && done(applyMoves(start, path.join(" ")))) out.push(path.join(" "));
      if (left === 0) return;
      const last = path[path.length - 1]?.[0];
      MOVES.forEach((m, i) => {
        const f = m[0]!;
        if (f === last) return;
        if (last && AXIS[f] === AXIS[last] && FACES.indexOf(f) < FACES.indexOf(last)) return;
        const turn = TURN[frame]![i]!;
        walk(applyMoves(s, turn.move), turn.frame, [...path, m], left - 1);
      });
    };
    walk(start, IDENTITY_FRAME.id, [], max);
    return out;
  }
  const out: RawCase[] = [];
  // (With the standard cases that have the bottom whole, turned over: the top whole and the bottom to do — met as often, and no standard case.)
  const over = (alg: string) => alg.replace(/[RLUD]/g, (c) => ({ R: "L", L: "R", U: "D", D: "U" })[c]!);
  const cases = standard("ortega-pbl").flatMap((c) => (c.name === "Adj" || c.name === "Opp" ? [c, { name: `${c.name} down`, alg: over(c.alg), algs: c.algs.map(over) }] : [c]));
  for (const c of cases) {
    // A case as it is seen: where each layer's bar is. How the layers' colours then meet (four ways) is not looked at: an algorithm of the case does all four.
    const seen = new Map<string, State[]>();
    for (const top of ["", "U", "U2", "U'"])
      for (const bottom of ["", "D", "D2", "D'"]) {
        const start = applyMoves(solvedState(), formatAlg(invert(parseAlg(`${top} ${bottom} ${c.alg}`.trim()))));
        const f = pocketFacelets(start);
        const [above, below] = [layer(f, true), layer(f, false)];
        const where = [above !== "whole" && above !== "none" ? `top ${above}` : "", below !== "whole" && below !== "none" ? `bottom ${below}` : ""].filter(Boolean).join(", ");
        const name = where ? `${c.name} · ${where}` : c.name;
        seen.set(name, [...(seen.get(name) ?? []), start]);
      }
    for (const [name, starts] of seen) {
      const shortest = starts.map((start) => {
        for (let max = 1; ; max++) if (found(start, max).length) return max;
      });
      let all: string[] = [];
      for (let max = Math.max(...shortest) + LONGER; !all.length; max++) {
        const each = starts.map((start) => new Set(found(start, max)));
        all = [...each[0]!].filter((alg) => each.every((set) => set.has(alg)));
      }
      all.push(...usual(c.algs).filter((alg) => starts.every((start) => done(applyMoves(start, alg)))));
      // Top and bottom left where they were: an algorithm that leaves the cube on its side (an L or a B not undone) would have its case pictured from no side in particular. (What turns R, U and F alone never does.)
      all = all.filter((alg) => /^UUUU.{8}DDDD/.test(pocketFacelets(applyMoves(starts[0]!, alg))));
      out.push({ name, category: c.name, algList: kept(all, usual(c.algs)) });
      console.log(name.padEnd(40), starts.length, all.length, out[out.length - 1]!.algList.map((v) => v.alg).join(" ; "));
    }
  }
  return out;
}

const write = (file: string, cases: RawCase[]) => {
  const names = new Set(cases.map((c) => c.name));
  if (names.size !== cases.length) throw new Error(`${file}: two cases of one name`);
  writeFileSync(`src/algs/2x2/${file}.json`, `[\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
  console.log(`${file}: ${cases.length} cases, ${cases.reduce((n, c) => n + c.algList.length, 0)} algorithms`);
};

if (import.meta.main) {
  write("ortega-oll-angles", ollCases());
  write("ortega-pbl-angles", pblCases());
}
