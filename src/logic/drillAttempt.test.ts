import { describe, expect, it } from "bun:test";
import "../testSetup";
import { IDENTITY_FRAME, type State, applyMoves, formatAlg, invert, solvedState, toFaceTurns, unreframe } from "@wodzik/cubecore/core";
import { type CaseSetup, type SetupList, setupListOf } from "./caseSetup";
import { attemptOnCube, attemptOnScreen } from "./drillAttempt";
import { PAUSE_MS } from "./caseReview";
import { frameForBottom } from "./trainerCatalog";

const frame = frameForBottom("U");
const quarter = (alg: string): string[] =>
  toFaceTurns(alg, frame).moves.flatMap((m) => (m.amount === 2 ? [formatAlg([{ ...m, amount: 1 }]), formatAlg([{ ...m, amount: 1 }])] : [formatAlg([m])]));
const setupOf = (list: SetupList, state: State): CaseSetup => ({ list, frame, caseState: unreframe(state, frame) });
/** The case `auf` short of `alg`'s own angle. */
const at = (list: SetupList, alg: string, auf = ""): CaseSetup => setupOf(list, applyMoves(solvedState(), invert(toFaceTurns(`${auf} ${alg}`).moves)));
/** The turns, one every 100 ms from `from`. */
const log = (moves: string[], from = 1000) => moves.map((move, i) => ({ move, timestamp: from + i * 100 }));

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const Y = "F R U' R' U' R U R' F' R U R' U' R' F R F'";
const PLL: SetupList = { set: "pll" };
const plain = { weakOn: false, shownAt: null, hinted: false };

describe("an attempt on the cube", () => {
  it("the drilled algorithm after an AUF: its time runs from the algorithm's first move, the AUF is recognition", () => {
    const moves = [...quarter("U2"), ...quarter(T)];
    const moveLog = log(moves);
    const end = moveLog[moveLog.length - 1].timestamp;
    const out = attemptOnCube({ setup: at(PLL, T, "U2"), algs: [Y, T], drilled: 1, pocket: false, moveLog, endTime: end, readyTime: 400 }, plain);
    expect(out.used).toBe(1);
    expect(out.hadErrors).toBe(false);
    // Two U turns first: the algorithm starts at the third move.
    expect(out.executionMs).toBe(end - 1200);
    expect(out.lookedMs).toBe(800);
    // Not drilling weak cases: recognition isn't measured, nor kept.
    expect(out.recognitionMs).toBeNull();
    expect(out.kept).toEqual({ time: (end - 1200) / 1000, hadErrors: false });
  });

  it("another of the case's algorithms than the drilled one gets the time", () => {
    const moveLog = log(quarter(T));
    const out = attemptOnCube({ setup: at(PLL, T), algs: [Y, T], drilled: 0, pocket: false, moveLog, endTime: 5000, readyTime: null }, plain);
    expect(out.used).toBe(1);
    // Not known when the case was ready: nothing looked at.
    expect(out.lookedMs).toBe(0);
  });

  it("none of the case's algorithms (your own way): nobody gets the time", () => {
    // The T case solved with the T perm, where only a Y perm is on the list.
    const moveLog = log(quarter(T));
    const out = attemptOnCube({ setup: at(PLL, T), algs: [Y], drilled: 0, pocket: false, moveLog, endTime: 5000, readyTime: 900 }, plain);
    expect(out.used).toBeNull();
  });

  it("turns after the case was done aren't the attempt's", () => {
    const moves = [...quarter(T), "R", "R'"];
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog: log(moves), endTime: 9000, readyTime: 1000 }, plain);
    expect(out).toMatchObject({ used: 0, hadErrors: false });
  });

  it("drilling weak cases, the case not known beforehand: the recognition is measured and kept — with a hint noted", () => {
    const moveLog = log(quarter(T));
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog, endTime: 5000, readyTime: 250 }, { weakOn: true, shownAt: 250, hinted: true });
    expect(out.recognitionMs).toBe(750);
    expect(out.kept).toEqual({ time: 4, hadErrors: false, recognitionMs: 750, hinted: true });
  });

  it("drilling weak cases, the case known before it was shown: looked at, but no recognition", () => {
    const moveLog = log(quarter(T));
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog, endTime: 5000, readyTime: 250 }, { weakOn: true, shownAt: null, hinted: false });
    expect(out.lookedMs).toBe(750);
    expect(out.recognitionMs).toBeNull();
    expect("recognitionMs" in out.kept).toBe(false);
  });

  it("a recognition longer than a pause is measured, but not kept with the time", () => {
    const moveLog = log(quarter(T), PAUSE_MS + 2000);
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog, endTime: PAUSE_MS + 9000, readyTime: 1000 }, { weakOn: true, shownAt: 1000, hinted: false });
    expect(out.recognitionMs).toBe(PAUSE_MS + 1000);
    expect("recognitionMs" in out.kept).toBe(false);
  });

  it("a hint is only noted when weak cases are drilled", () => {
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog: log(quarter(T)), endTime: 5000, readyTime: 250 }, { weakOn: false, shownAt: 250, hinted: true });
    expect("hinted" in out.kept).toBe(false);
    // …and no recognition is measured then, though the case was shown.
    expect(out.recognitionMs).toBeNull();
    expect("recognitionMs" in out.kept).toBe(false);
  });

  it("a recognition of exactly a pause is still one", () => {
    const moveLog = log(quarter(T), 1000 + PAUSE_MS);
    const out = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog, endTime: PAUSE_MS + 9000, readyTime: 1000 }, { weakOn: true, shownAt: 1000, hinted: false });
    expect(out.kept.recognitionMs).toBe(PAUSE_MS);
  });

  it("the first move before the case was ready, or between two ticks: nothing looked at is never less than nothing, and whole milliseconds", () => {
    const early = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog: log(quarter(T)), endTime: 5000, readyTime: 1300 }, plain);
    expect(early.lookedMs).toBe(0);
    const between = attemptOnCube({ setup: at(PLL, T), algs: [T], drilled: 0, pocket: false, moveLog: log(quarter(T)), endTime: 5000, readyTime: 499.6 }, plain);
    expect(between.lookedMs).toBe(500);
  });

  it("only turns of the top, then turns after the case was done: the time starts within the attempt's own moves", () => {
    // A solved-but-for-the-AUF case: one U does it; what follows isn't the attempt's.
    const setup = at(PLL, "", "U'");
    const moveLog = log([...quarter("U"), ...quarter("R R'")]);
    const out = attemptOnCube({ setup, algs: [T], drilled: 0, pocket: false, moveLog, endTime: 4000, readyTime: 1000 }, plain);
    expect(out.executionMs).toBe(4000 - moveLog[0].timestamp);
  });
});

describe("an attempt on a 2x2, its moves not told to be an algorithm", () => {
  const SUNE = "R U R' U R U2 R'"; // 7 turns
  const setup = (): CaseSetup => ({ list: setupListOf("2x2-cll", null)!, frame: IDENTITY_FRAME, caseState: applyMoves(solvedState(), invert(toFaceTurns(SUNE).moves)) });
  const turns = (n: number) => log(Array.from({ length: n }, (_, i) => "RF"[i % 2]!));
  const made = (n: number, pocket = true) => attemptOnCube({ setup: setup(), algs: [SUNE], drilled: 0, pocket, moveLog: turns(n), endTime: 9000, readyTime: 500 }, plain);

  it("about as many turns as the drilled algorithm has: its time, clean", () => {
    expect(made(7)).toMatchObject({ used: 0, hadErrors: false });
  });

  it("far more turns: its time, slipped", () => {
    expect(made(12)).toMatchObject({ used: 0, hadErrors: true });
  });

  it("far fewer: another way — nobody's time", () => {
    expect(made(4).used).toBeNull();
  });

  it("the drilled algorithm is the one its turns are counted against", () => {
    // Twelve turns: far more than a Sune's seven, far fewer than the fifteen of two Sunes with a turn between.
    const LONG = `${SUNE} U ${SUNE}`;
    const drilled = (i: number) => attemptOnCube({ setup: setup(), algs: [SUNE, LONG], drilled: i, pocket: true, moveLog: turns(12), endTime: 9000, readyTime: 500 }, plain);
    expect(drilled(0)).toMatchObject({ used: 0, hadErrors: true });
    expect(drilled(1).used).toBeNull();
  });

  it("an algorithm that was followed is itself, slips and all — not judged by its turns", () => {
    // The Sune in the cube's own turns, three stray F F' in the middle: they cancel out, so counted by its turns alone it would pass as clean.
    const followed = log("R U R' F F' F F' F F' U R U U R'".split(" "));
    const out = attemptOnCube({ setup: setup(), algs: [SUNE], drilled: 0, pocket: true, moveLog: followed, endTime: 9000, readyTime: 500 }, plain);
    expect(out).toMatchObject({ used: 0, hadErrors: true });
  });

  it("a 3x3's moves are told apart: no algorithm followed is nobody's time, however many turns", () => {
    expect(made(7, false).used).toBeNull();
  });
});

describe("an attempt followed on the screen", () => {
  it("the drilled algorithm's, from its first turn to its last", () => {
    const out = attemptOnScreen(2, true, 3000, 7500, plain);
    expect(out).toEqual({ used: 2, executionMs: 4500, recognitionMs: null, lookedMs: null, hadErrors: true, kept: { time: 4.5, hadErrors: true } });
  });

  it("drilling weak cases: recognition from the case shown to the first turn", () => {
    const out = attemptOnScreen(0, false, 3000.4, 7500.4, { weakOn: true, shownAt: 1800, hinted: false });
    expect(out.recognitionMs).toBe(1200);
    expect(out.kept).toEqual({ time: 4.5, hadErrors: false, recognitionMs: 1200 });
  });

  it("turned before it was shown (moves held from the case before): known, not recognised", () => {
    expect(attemptOnScreen(0, false, 3000, 7500, { weakOn: true, shownAt: null, hinted: false }).recognitionMs).toBeNull();
    // The first turn before the case was shown: no recognition either.
    expect(attemptOnScreen(0, false, 3000, 7500, { weakOn: true, shownAt: 3100, hinted: false }).recognitionMs).toBeNull();
    // Shown at the very moment of the first turn: recognised in no time.
    expect(attemptOnScreen(0, false, 3000, 7500, { weakOn: true, shownAt: 3000, hinted: false }).recognitionMs).toBe(0);
  });

  it("not drilling weak cases: no recognition, though the case was shown", () => {
    const out = attemptOnScreen(0, false, 3000, 7500, { weakOn: false, shownAt: 1800, hinted: false });
    expect(out.recognitionMs).toBeNull();
    expect(out.kept).toEqual({ time: 4.5, hadErrors: false });
  });

  it("a recognition longer than a pause isn't kept; a hint is", () => {
    const out = attemptOnScreen(0, false, PAUSE_MS + 500, PAUSE_MS + 4500, { weakOn: true, shownAt: 0, hinted: true });
    expect(out.recognitionMs).toBe(PAUSE_MS + 500);
    expect(out.kept).toEqual({ time: 4, hadErrors: false, hinted: true });
  });
});
