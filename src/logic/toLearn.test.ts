import { describe, expect, it } from "bun:test";
import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { type Move, formatAlg, invert, parseAlg, toFaceTurns } from "@wodzik/cubecore/core";
import "../testSetup";
import type { MoveRecord } from "../types/session";
import type { SolveRecord } from "../types/solve";
import { caseUsesOf } from "./solveDetours";
import { type LearnEntry, noteAttempt, noteUse, putOn } from "./toLearn";

const uses = (flags: string, from?: LearnEntry) => {
  let entry = from;
  const steps = [...flags].map((f) => {
    const step = noteUse(entry, f === "D");
    entry = step.entry;
    return step;
  });
  return { entry, steps, last: steps[steps.length - 1] };
};

describe("noteUse", () => {
  it("three detours in the last five uses put a case on the list", () => {
    expect(uses("DD").entry).toEqual({ recent: [true, true] });
    expect(uses("DcDcD").last).toMatchObject({ added: true, entry: { on: true } });
    // The first detour is six uses back by now.
    expect(uses("DcccDD").last.added).toBe(false);
  });

  it("uses without a detour keep nothing", () => {
    expect(uses("ccc").entry).toBeUndefined();
  });

  it("on the list: three uses in a row without a detour take it off, and what was counted is forgotten", () => {
    const on = uses("DDD").entry;
    expect(uses("cc", on).last).toMatchObject({ left: false, entry: { on: true } });
    expect(uses("cDcc", on).last.left).toBe(false);
    expect(uses("ccc", on).last).toEqual({ entry: undefined, added: false, left: true });
  });

  it("put on by hand, it stays through a use without a detour", () => {
    // The uses from before aren't counted: two of them without a detour don't make the next one the third.
    const on = putOn(uses("Dcc").entry);
    expect(on).toEqual({ recent: [], on: true });
    expect(uses("c", on).last).toMatchObject({ left: false, added: false });
    expect(uses("cc", on).last.left).toBe(false);
    expect(uses("ccc", on).last.left).toBe(true);
  });
});

describe("noteAttempt", () => {
  it("three attempts from memory in a row finish it; a miss starts the row over", () => {
    const on: LearnEntry = { recent: [true, true, true], on: true };
    const one = noteAttempt(on, true);
    expect(one).toMatchObject({ streak: 1, finished: false });
    expect(noteAttempt(one.entry!, false)).toMatchObject({ streak: 0, finished: false });
    const two = noteAttempt(one.entry!, true);
    expect(noteAttempt(two.entry!, true)).toEqual({ entry: undefined, streak: 3, finished: true });
  });
});

describe("caseUsesOf", () => {
  const SUNE = "R U R' U R U2 R'";
  const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
  const PAIR = F2L_CASES[0].algs.FR;
  /** A solve of `segments` as a smart cube reports it, from the scramble that undoes them. */
  function solveOf(segments: string[]): SolveRecord {
    let t = 0;
    const all: Move[] = [];
    const moves: MoveRecord[] = [];
    for (const s of segments)
      for (const m of toFaceTurns(s).moves) {
        all.push(m);
        const quarter = { ...m, amount: m.amount === 2 ? 1 : m.amount } as Move;
        for (let k = 0; k < (m.amount === 2 ? 2 : 1); k++) moves.push({ move: formatAlg([quarter]), relativeMs: (t += 100) } as MoveRecord);
      }
    return { id: `t-${Math.random()}`, scramble: formatAlg(invert(all)), moves, method: "CFOP", tps: (all.length * 1000) / t } as unknown as SolveRecord;
  }

  it("a solve's cases, where they're kept, and whether each was a detour", () => {
    const clean = caseUsesOf(solveOf([PAIR, SUNE, T_PERM]));
    expect(clean.map((u) => [u.group, u.detour])).toEqual([["f2l", false], ["oll", false], ["pll", false]]);
    // The hold isn't known: a pair is filed under the front-right slot, wherever on the cube it went.
    expect(clean[0].subgroup).toBe("front-right");
    const left = caseUsesOf(solveOf([F2L_CASES[0].algs.FL, SUNE, T_PERM]));
    expect(left[0]).toMatchObject({ group: "f2l", subgroup: "front-right" });
    // Sune in three goes: the OLL by a much longer way of its own.
    const long = caseUsesOf(solveOf([PAIR, `${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM]));
    expect(long.find((u) => u.group === "oll")).toMatchObject({ kind: "oll", detour: true });
    expect(long.find((u) => u.group === "pll")?.detour).toBe(false);
  });

  it("slices in the middle of the algorithm, read or not: the algorithm was still done — more moves, no detour", () => {
    // The cube reports a slice as two opposite faces turned at one moment (an M2: four).
    const before = "R U", after = "R' U R U2 R'";
    const all = toFaceTurns(`${PAIR} ${before} M M2 M ${after} ${T_PERM}`).moves;
    const quarters = (alg: string) => toFaceTurns(alg).moves.reduce((n, m) => n + (m.amount === 2 ? 2 : 1), 0);
    const first = quarters(`${PAIR} ${before}`);
    let t = 0;
    const moves: MoveRecord[] = [];
    for (const m of all)
      for (let k = 0; k < (m.amount === 2 ? 2 : 1); k++) {
        const i = moves.length - first;
        // (Each slice's turns within a few ms; a pause between slices.)
        t += i > 0 && i < 8 && i !== 2 && i !== 6 ? 5 : i >= 0 && i <= 8 ? 300 : 100;
        moves.push({ move: formatAlg([{ ...m, amount: m.amount === 2 ? 1 : m.amount } as Move]), relativeMs: t } as MoveRecord);
      }
    const record = { id: "slices", scramble: formatAlg(invert(all)), moves, method: "CFOP", tps: (moves.length * 1000) / t } as unknown as SolveRecord;
    const cases = (uses: ReturnType<typeof caseUsesOf>) => uses.map((u) => [u.group, u.name, u.detour]);
    expect(cases(caseUsesOf(record))).toEqual([["f2l", "F2L 1", false], ["oll", "OLL 27", false], ["pll", "T", false]]);
    expect(cases(caseUsesOf(record, { wide: [], slices: [] }))).toEqual(cases(caseUsesOf(record)));
  });

  it("as the solve's analysis counts it: a pair by a way of its own with slices — its face turns are a detour, the moves made aren't", () => {
    const moves: MoveRecord[] = [];
    const all: Move[] = [];
    let t = 0;
    let frame = toFaceTurns([]).frame;
    for (const m of parseAlg(`M U M' U2 M U M' R U' R' ${SUNE} ${T_PERM}`)) {
      const r = toFaceTurns([m], frame);
      frame = r.frame;
      // (A slice's two face turns 5 ms apart, as a cube reports them.)
      t += 300;
      for (const turn of r.moves)
        for (let k = 0; k < (turn.amount === 2 ? 2 : 1); k++) {
          const q = { ...turn, amount: turn.amount === 2 ? 1 : turn.amount } as Move;
          all.push(q);
          moves.push({ move: formatAlg([q]), relativeMs: (t += 5) } as MoveRecord);
        }
    }
    // (Its own id: a solve's cases are remembered by it.)
    const record = { id: "own-way-with-slices", scramble: formatAlg(invert(all)), moves, method: "CFOP", tps: (moves.length * 1000) / t } as unknown as SolveRecord;
    expect(caseUsesOf(record).map((u) => [u.name, u.detour])).toEqual([["F2L 9", false], ["OLL 27", false], ["T", false]]);
    // The slices not read (Settings → Smart cube): the face turns are what was made.
    expect(caseUsesOf(record, { wide: [], slices: [] }).map((u) => [u.name, u.detour])).toEqual([["F2L 9", true], ["OLL 27", false], ["T", false]]);
  });

  it("nothing from a DNF (a 2x2's too) or another method", () => {
    const s = solveOf([PAIR, SUNE, T_PERM]);
    expect(caseUsesOf({ ...s, isDNF: true })).toEqual([]);
    expect(caseUsesOf({ ...s, method: "Roux" } as SolveRecord)).toEqual([]);
    expect(caseUsesOf({ ...s, puzzle: "2x2", isDNF: true } as SolveRecord)).toEqual([]);
  });
});
