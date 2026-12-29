import { describe, expect, it } from "bun:test";
import type { StageTiming } from "./stageDetection/stageTiming";
import type { StageCase } from "./solveCases";
import type { DisplayItem } from "./solveRotations";
import "../testSetup";
import { parseAlg } from "@wodzik/cubecore/core";
import type { StepSolution, StepVerdict } from "./stepTags";
import { algCost } from "./algCost";
import { compared, countedVerdict, easiestToOffer, shownTags, freeingMoves, shownSteps, stepMoves } from "./shownSteps";

const timing = { stage: "f2l-2", startMoveIndex: 10 } as StageTiming;
const item = (first: number, last = first, rotation = false): DisplayItem => ({ move: "R", rotation, first, last, t: 0 });
const pair = (after?: number) => ({ kind: "f2l", name: "F2L 5", after }) as StageCase;

describe("freeingMoves", () => {
  it("counts the shown moves made before the case came up, a double turn once", () => {
    // Raw turns 10–13 freed the piece: R, U2 (two turns), R' — three moves on the row.
    const items = [item(10), item(11, 12), item(13), item(14), item(15)];
    expect(freeingMoves(timing, items, pair(4), 5)).toBe(3);
  });

  it("a rotation among them is no move", () => {
    const items = [item(10), { ...item(11, 10, true), after: 11 }, item(11), item(12)];
    expect(freeingMoves(timing, items, pair(2), 3)).toBe(2);
  });

  it("nothing apart without a case after, or when the row counts other than the moves shown", () => {
    const items = [item(10), item(11), item(12)];
    expect(freeingMoves(timing, items, pair(), 3)).toBe(0);
    expect(freeingMoves(timing, items, pair(1), 2)).toBe(0);
    expect(freeingMoves(timing, items, pair(3), 3)).toBe(0);
  });
});

const verdict = (v: Partial<StepVerdict>): StepVerdict => ({ count: 0, preAufTurns: 0, reference: null, moveTag: null, over: 0, timeTags: [], sliceAlg: null, direct: null, easiest: null, ...v });
const way = (alg: string, more: Partial<StepSolution> = {}): StepSolution => {
  const moves = parseAlg(alg);
  return { moves, hold: {} as StepSolution["hold"], length: moves.length, ...more };
};
const step = (stage: string, from: number, to: number, moveCount = to - from + 1) => ({ stage, startMoveIndex: from, endMoveIndex: to, moveCount }) as StageTiming;

describe("a step's moves as counted", () => {
  const t = step("pll", 0, 5);
  it("not shown as made: the verdict's count, which knows an algorithm's slices — else the face turns", () => {
    expect(stepMoves(t, [], verdict({ count: 5 }), false)).toBe(5);
    expect(stepMoves(t, [], undefined, false)).toBe(6);
    // (Whatever is under it: the moves shown aren't what is counted then.)
    expect(stepMoves(t, [item(0), item(1, 2)], undefined, false)).toBe(6);
    expect(stepMoves(t, [item(0), item(1, 2)], verdict({ count: 5 }), false)).toBe(5);
  });

  it("shown as made: the moves under it, rotations out — or the verdict's, when that is lower still", () => {
    const items = [item(0), item(1, 2), { ...item(3, 2, true), after: 3 }, item(3), item(4), item(5)];
    expect(stepMoves(t, items, undefined, true)).toBe(5);
    expect(stepMoves(t, items, verdict({ count: 6 }), true)).toBe(5);
    expect(stepMoves(t, items, verdict({ count: 4 }), true)).toBe(4);
    // No moves to show (a step without its indices): the face turns.
    expect(stepMoves(t, [], undefined, true)).toBe(6);
  });
});

describe("the verdict at the count shown", () => {
  const ref = way("R U R' U' R U R' U'");
  it("the same count, or none: as it was", () => {
    const v = verdict({ count: 12, over: 4, moveTag: "detour", reference: ref });
    expect(countedVerdict(v, 12)).toBe(v);
    expect(countedVerdict(v, 13)).toBe(v);
    expect(countedVerdict(undefined, 3)).toBeUndefined();
  });

  it("fewer moves shown: over comes down with them, and a detour under four over is none", () => {
    const v = verdict({ count: 13, over: 5, moveTag: "detour", reference: ref });
    expect(countedVerdict(v, 12)).toMatchObject({ count: 12, over: 4, moveTag: "detour" });
    expect(countedVerdict(v, 11)).toMatchObject({ count: 11, over: 3, moveTag: null });
  });

  it("down to the reference: clean", () => {
    expect(countedVerdict(verdict({ count: 10, over: 2, moveTag: null, reference: ref }), 8)).toMatchObject({ over: 0, moveTag: "clean" });
    // (Never below nothing over.)
    expect(countedVerdict(verdict({ count: 10, over: 2, moveTag: null, reference: ref }), 7)).toMatchObject({ over: 0, moveTag: "clean" });
  });

  it("nothing was over: only the count changes — brilliant stays brilliant", () => {
    expect(countedVerdict(verdict({ count: 7, over: 0, moveTag: "brilliant", reference: ref }), 6)).toMatchObject({ count: 6, over: 0, moveTag: "brilliant" });
  });

  it("a step the next pair went in with is never clean by its count: what the pair is worth isn't in 'over'", () => {
    const v = verdict({ count: 30, over: 22, moveTag: "detour", reference: ref, taken: 1 });
    expect(countedVerdict(v, 8)).toMatchObject({ over: 0, moveTag: null });
    expect(countedVerdict({ ...v, moveTag: null, over: 2 }, 8)).toMatchObject({ over: 0, moveTag: null });
  });
});

describe("what is compared", () => {
  it("the step's moves and the reference's — a pre-AUF out of both", () => {
    expect(compared(verdict({ count: 9, reference: way("R U R' U'") }))).toEqual({ moves: 9, ref: 4 });
    expect(compared(verdict({ count: 9, preAufTurns: 1, reference: way("U R U R' U'", { preAufTurns: 1 }) }))).toEqual({ moves: 8, ref: 4 });
    expect(compared(verdict({ count: 9 }))).toEqual({ moves: 9, ref: undefined });
    // The step had no pre-AUF of its own: the reference's whole length is what it's held against.
    expect(compared(verdict({ count: 9, reference: way("U R U R' U'", { preAufTurns: 1 }) }))).toEqual({ moves: 9, ref: 5 });
  });
});

describe("the easiest way, when it is worth a word", () => {
  const SUNE = "R U R' U R U2 R'";
  const oll = (done?: string) => ({ kind: "oll", name: "OLL 27", ...(done ? { done: { alg: done } } : {}) }) as StageCase;
  const easy = way("R U R' U'", { cost: 1, of: "x" });

  it("no case: no cost of what was done, the easiest by the moves alone; no easiest: nothing", () => {
    expect(easiestToOffer(verdict({ easiest: easy, over: 3 }), undefined, "right")).toEqual({ doneCost: null, easiest: easy });
    expect(easiestToOffer(verdict({ over: 3 }), oll(SUNE), "right").easiest).toBeNull();
    expect(easiestToOffer(undefined, oll(), "right")).toEqual({ doneCost: null, easiest: null });
  });

  it("last layer, the algorithm done known: offered when it is a tenth easier to turn or more, whatever the moves", () => {
    const { doneCost } = easiestToOffer(verdict({}), oll(SUNE), "right");
    expect(doneCost).toBeGreaterThan(0);
    const cheaper = way("R U R' U'", { cost: doneCost! * 0.9, of: "x" });
    const aboutTheSame = way("R U R' U'", { cost: doneCost! * 0.91, of: "x" });
    expect(easiestToOffer(verdict({ easiest: cheaper }), oll(SUNE), "right").easiest).toBe(cheaper);
    expect(easiestToOffer(verdict({ easiest: aboutTheSame, over: 5 }), oll(SUNE), "right").easiest).toBeNull();
  });

  it("a PLL as an OLL; the cost of what was done is the last layer's — without its AUF", () => {
    const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const pll = (done: string) => ({ kind: "pll", name: "T", done: { alg: done } }) as StageCase;
    const { doneCost } = easiestToOffer(verdict({}), pll(T), "right");
    expect(doneCost).toBe(algCost(T, "last-layer", "right"));
    expect(easiestToOffer(verdict({}), pll(`U ${T}`), "right").doneCost).toBe(doneCost);
    const cheaper = way("R U R' U'", { cost: doneCost! - 2, of: "x" });
    expect(easiestToOffer(verdict({ easiest: cheaper }), pll(T), "right").easiest).toBe(cheaper);
    // A pair's is of the whole of it.
    const pairCase = { kind: "f2l", name: "F2L 1", done: { alg: "U R U' R'" } } as StageCase;
    expect(easiestToOffer(verdict({}), pairCase, "right").doneCost).toBe(algCost("U R U' R'", "whole", "right"));
  });

  it("a skip is no case: what it was 'done' with has no cost", () => {
    const skip = { kind: "oll", name: "skip", done: { alg: SUNE } } as StageCase;
    expect(easiestToOffer(verdict({}), skip, "right").doneCost).toBeNull();
  });

  it("the algorithm done not known (or a pair): offered when the step took more moves than the shortest", () => {
    expect(easiestToOffer(verdict({ easiest: easy, over: 2 }), oll(), "right").easiest).toBe(easy);
    expect(easiestToOffer(verdict({ easiest: easy, over: 0 }), oll(), "right").easiest).toBeNull();
    const pairCase = { kind: "f2l", name: "F2L 1", done: { alg: "U R U' R'" } } as StageCase;
    expect(easiestToOffer(verdict({ easiest: easy, over: 2 }), pairCase, "right").easiest).toBe(easy);
    expect(easiestToOffer(verdict({ easiest: easy, over: 0 }), pairCase, "right").easiest).toBeNull();
  });

  it("done with the easiest already: nothing to say", () => {
    const itself = way(SUNE, { cost: 0 });
    expect(easiestToOffer(verdict({ easiest: itself, over: 3 }), oll(SUNE), "right").easiest).toBeNull();
  });
});

describe("a solve's steps as shown", () => {
  const moves = (n: number) => Array.from({ length: n }, () => ({})) as never;
  const itemsOf = (t: StageTiming) => Array.from({ length: t.endMoveIndex! - t.startMoveIndex! + 1 }, (_, i) => item(t.startMoveIndex! + i));

  it("each step at its count, its verdict brought to it; the solve's moves are their sum", () => {
    const timings = [step("cross", 0, 5), step("oll", 6, 15)];
    // The OLL was done with an algorithm with a slice: the verdict counts 9, the cube reported 10.
    const verdicts = { oll: verdict({ count: 9, over: 0, moveTag: "clean", reference: way("R U R' U' R U R' U' R") }) };
    const { steps, totalMoves } = shownSteps({ moves: moves(16), moveCount: 16 }, timings, itemsOf, verdicts, {}, false);
    expect(steps.map((s) => s.count)).toEqual([6, 9]);
    expect(steps[0].verdict).toBeUndefined();
    expect(steps[1].verdict).toBe(verdicts.oll);
    expect(steps[1].items).toHaveLength(10);
    expect(totalMoves).toBe(15);
  });

  it("shown as made, fewer moves than the verdict counted: its tag follows the row's count", () => {
    const timings = [step("f2l-1", 0, 11, 13)];
    const verdicts = { "f2l-1": verdict({ count: 13, over: 5, moveTag: "detour", reference: way("R U R' U' R U R' U'") }) };
    const { steps } = shownSteps({ moves: moves(12), moveCount: 13 }, timings, (t) => itemsOf(t).slice(0, 11), verdicts, {}, true);
    expect(steps[0]).toMatchObject({ count: 11, verdict: { count: 11, over: 3, moveTag: null } });
  });

  it("steps that aren't the whole solve (one given up before the end): the solve's count, less what the rows count lower", () => {
    const timings = [step("cross", 0, 5), step("oll", 6, 15)];
    const verdicts = { oll: verdict({ count: 9 }) };
    expect(shownSteps({ moves: moves(20), moveCount: 19 }, timings, itemsOf, verdicts, {}, false).totalMoves).toBe(18);
  });

  it("the steps are the whole solve, a run split by a step's end: counted in both, as the rows show it — not the solve's own count", () => {
    // Twelve face turns, the solve counted at 11 (an R2 across the two steps' edge is one move to it, one to each row).
    const timings = [step("cross", 0, 5), step("oll", 6, 11)];
    expect(shownSteps({ moves: moves(12), moveCount: 11 }, timings, itemsOf, {}, {}, false).totalMoves).toBe(12);
    // One step short of the whole solve: the solve's count again.
    expect(shownSteps({ moves: moves(13), moveCount: 11 }, timings, itemsOf, {}, {}, false).totalMoves).toBe(11);
  });

  it("a pair's freeing moves are told from the row's count, not the face turns", () => {
    // Six face turns, a double among them: five moves on the row, two of them freeing.
    const timings = [step("f2l-2", 10, 15, 6)];
    const items = () => [item(10), item(11), item(12, 13), item(14), item(15)];
    const { steps } = shownSteps({ moves: moves(16), moveCount: 16 }, timings, items, {}, { "f2l-2": pair(2) }, true);
    expect(steps[0]).toMatchObject({ count: 5, freeing: 2 });
  });

  it("a pair's freeing moves are apart on its row", () => {
    const timings = [step("f2l-2", 10, 14)];
    const { steps } = shownSteps({ moves: moves(15), moveCount: 15 }, timings, itemsOf, {}, { "f2l-2": pair(2) }, true);
    expect(steps[0].freeing).toBe(2);
  });
});

describe("the tags on a step's row", () => {
  it("the rare move tags by name — clean is none — then how it went in time, when times are shown", () => {
    expect(shownTags(verdict({ moveTag: "detour", timeTags: ["no-pause", "stumble"] }), true, false)).toEqual(["detour", "no-pause", "stumble"]);
    expect(shownTags(verdict({ moveTag: "clean", timeTags: ["stumble"] }), true, false)).toEqual(["stumble"]);
    expect(shownTags(verdict({ moveTag: "brilliant", timeTags: ["no-pause"] }), false, false)).toEqual(["brilliant"]);
    expect(shownTags(verdict({ moveTag: null, timeTags: [] }), true, false)).toEqual([]);
  });

  it("the solver still looking for the step's reference: no stumble yet (it may be brilliant) — the rest as it is", () => {
    expect(shownTags(verdict({ moveTag: null, timeTags: ["no-pause", "stumble"] }), true, true)).toEqual(["no-pause"]);
    expect(shownTags(verdict({ moveTag: "detour", timeTags: ["stumble"] }), true, true)).toEqual(["detour"]);
  });
});
