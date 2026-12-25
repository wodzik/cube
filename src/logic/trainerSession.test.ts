import { describe, expect, it } from "bun:test";
import { parseAlg, solvedState, applyMoves, encodeState, pocketNormal, statesEqual } from "@wodzik/cubecore/core";
import { pocketGoalDistance } from "@wodzik/cubecore/solve";
import { doneLocally, trainerById, frameForBottom, pocketColour } from "./trainerCatalog";
import { LADDER_WINDOW, drawCase, earnsLevelUp, judgeAttempt, solutionsFrom, type TrainerCase, type TrainerSolver } from "./trainerSession";
import type { TrainerAttempt } from "../types/trainer";

const cross = trainerById("cross")!;
const frame = frameForBottom("D");

/** A solver that answers from scripts and records what it was asked. */
function fakeSolver(script: { distances?: number[]; scrambleMoves?: string; noCase?: boolean } = {}) {
  const calls: string[] = [];
  const distances = [...(script.distances ?? [])];
  const scramble = parseAlg(script.scrambleMoves ?? "R U F");
  const solver: TrainerSolver = {
    solveBetween: async () => (calls.push("solveBetween"), scramble),
    randomScramble: async () => (calls.push("randomScramble"), { state: applyMoves(solvedState(), scramble), moves: scramble }),
    stageScramble: async (o) => (calls.push(`stageScramble:${o.length}`), script.noCase ? null : { state: applyMoves(solvedState(), scramble), moves: scramble }),
    stageSolve: async () => (calls.push("stageSolve"), [parseAlg("F' U' R'")]),
    stageDistance: async () => distances.shift() ?? 0,
  };
  return { solver, calls };
}

const trainerCase = (overrides: Partial<TrainerCase> = {}): TrainerCase => ({
  def: cross,
  variant: "",
  slots: ["FR"],
  frame,
  bottom: "D",
  level: 3,
  caseState: applyMoves(solvedState(), parseAlg("R U F")),
  scramble: parseAlg("R U F"),
  virtual: false,
  ...overrides,
});

const moves = (alg: string) => alg.split(" ").map((move, i) => ({ move, timestamp: i * 300, relativeMs: i * 300, phase: "active" as const }));

describe("drawing a case", () => {
  it("a stage trainer: a scramble at the level's optimal length", async () => {
    const { solver, calls } = fakeSolver();
    const c = await drawCase({ def: cross, variant: "", slots: ["FR"], level: 5, frame, virtual: false }, solvedState(), solver);
    expect(calls).toEqual(["stageScramble:5"]);
    expect(c.scramble.length).toBe(3);
    expect(c.bottom).toBe(frame.face.D);
  });

  it("case mode: the case without a scramble", async () => {
    const { solver } = fakeSolver();
    const c = await drawCase({ def: cross, variant: "", slots: ["FR"], level: 5, frame, virtual: true }, solvedState(), solver);
    expect(c.scramble).toEqual([]);
  });

  it("a past case again: its state, scrambled to from the cube", async () => {
    const { solver, calls } = fakeSolver();
    const past = applyMoves(solvedState(), parseAlg("F2 D"));
    const c = await drawCase({ def: cross, variant: "", slots: ["FR"], level: 2, frame, virtual: false, retry: { caseState: past } }, solvedState(), solver);
    expect(calls).toEqual(["solveBetween"]);
    expect(c.caseState).toBe(past);
  });

  it("no case at that length: an error naming the trainer", async () => {
    const { solver } = fakeSolver({ noCase: true });
    await expect(drawCase({ def: cross, variant: "", slots: ["FR"], level: 9, frame, virtual: false }, solvedState(), solver)).rejects.toThrow(/9 moves/);
  });

  it("F2L: a case with the pair in already is drawn again", async () => {
    const { solver, calls } = fakeSolver();
    const draws = ["U", "U2", "R U R'"];
    const c = await drawCase({ def: trainerById("f2l")!, variant: "solved", slots: ["FR"], level: null, frame, virtual: true }, solvedState(), {
      ...solver,
      randomScramble: async () => {
        const m = parseAlg(draws.shift()!);
        calls.push("draw");
        return { state: applyMoves(solvedState(), m), moves: m };
      },
    });
    expect(calls).toEqual(["draw", "draw", "draw"]);
    expect(c.caseState).toEqual(applyMoves(solvedState(), parseAlg("R U R'")));
  });
});

describe("the verdict", () => {
  it("optimal at the level: no overhead", async () => {
    const { solver } = fakeSolver({ distances: [3, 2, 1, 0] });
    const v = await judgeAttempt(trainerCase(), { id: "a", endedAt: 1, timeMs: 900, moves: moves("F' U' R'"), hintUsed: false }, solver, 8);
    expect(v.attempt).toMatchObject({ type: "cross", targetLength: 3, moveCount: 3, optimalLength: 3, overhead: 0, wastedMoveCount: 0, frameId: frame.id });
    expect(v.attempt.hintUsed).toBeUndefined();
    expect(v.optimalSolutions.length).toBe(1);
  });

  it("a move that doesn't bring the step closer is wasted", async () => {
    // F' brings it to 2, D stays at 2 (wasted), D' back to 2 (wasted), U' R' finish.
    const { solver } = fakeSolver({ distances: [3, 2, 2, 2, 1, 0] });
    const v = await judgeAttempt(trainerCase(), { id: "a", endedAt: 1, timeMs: 900, moves: moves("F' D D' U' R'"), hintUsed: true }, solver, 8);
    expect(v.analysis.map((x) => x.wasted)).toEqual([false, true, true, false, false]);
    expect(v.attempt.wastedMoveCount).toBe(2);
    expect(v.attempt.overhead).toBe(2);
    expect(v.attempt.hintUsed).toBe(true);
  });

  it("R R counts as one move (R2)", async () => {
    const { solver } = fakeSolver({ distances: [3, 2, 1, 0] });
    const v = await judgeAttempt(trainerCase(), { id: "a", endedAt: 1, timeMs: 900, moves: moves("R R U F"), hintUsed: false }, solver, 8);
    expect(v.attempt.moveCount).toBe(3);
  });
});

describe("the ladder", () => {
  const at = (level: number, overhead: number): TrainerAttempt => ({ type: "cross", targetLength: level, overhead }) as TrainerAttempt;

  it(`levels up after ${LADDER_WINDOW} attempts at the level, 80% optimal`, () => {
    const history = [...Array(8).fill(at(4, 0)), at(4, 2), at(4, 1)];
    expect(earnsLevelUp(history, "cross", 4, 8)).toBe(true);
  });

  it("not below 80%, nor before the window is full", () => {
    expect(earnsLevelUp([...Array(7).fill(at(4, 0)), at(4, 1), at(4, 1), at(4, 1)], "cross", 4, 8)).toBe(false);
    expect(earnsLevelUp(Array(9).fill(at(4, 0)), "cross", 4, 8)).toBe(false);
  });

  it("only the last window at this level and trainer counts", () => {
    const old = Array(10).fill(at(4, 3));
    expect(earnsLevelUp([...old, ...Array(10).fill(at(4, 0))], "cross", 4, 8)).toBe(true);
    expect(earnsLevelUp([...Array(10).fill(at(3, 0))], "cross", 4, 8)).toBe(false);
    expect(earnsLevelUp([...Array(10).fill({ ...at(4, 0), type: "xcross" })], "cross", 4, 8)).toBe(false);
  });

  it("not past the top level", () => {
    expect(earnsLevelUp(Array(10).fill(at(8, 0)), "cross", 8, 8)).toBe(false);
  });
});


describe("2x2 steps", () => {
  const { solver } = fakeSolver();
  const facts = (alg: string) => ({ id: "a", endedAt: 1, timeMs: 2000, moves: moves(alg), hintUsed: false });

  it("draws a case of the level in the colour, scrambled from wherever the cube is", async () => {
    for (const [id, variant, bottom, level] of [["2x2-face", "colour", "U", 4], ["2x2-layer", "colour", "F", 5], ["2x2-layer", "any", "U", 3], ["2x2-solve", "", "U", 7]] as const) {
      const def = trainerById(id)!;
      const f = frameForBottom(bottom);
      const from = applyMoves(solvedState(), "R U' F2 L D");
      const c = await drawCase({ def, variant, slots: [], level, frame: f, virtual: false }, from, solver);
      expect(statesEqual(applyMoves(from, c.scramble), c.caseState)).toBe(true);
      expect(pocketGoalDistance(c.caseState, def.pocket!, pocketColour(variant, f)), id).toBe(level);
      expect(doneLocally(def, c.caseState, f, variant)).toBe(false);
      // The solutions shown: that long, and they make the step in that colour.
      const ways = await solutionsFrom(c, c.caseState, 4, solver);
      expect(ways.length).toBeGreaterThan(0);
      for (const way of ways) {
        expect(way.split(" ").length).toBe(level);
        expect(doneLocally(def, applyMoves(c.caseState, way), f, variant)).toBe(true);
      }
      // On the screen: no scramble.
      const shown = await drawCase({ def, variant, slots: [], level, frame: f, virtual: true }, solvedState(), solver);
      expect(shown.scramble).toEqual([]);
      // Every case shown can be kept with its attempt (for Retry).
      for (let n = 0; n < 20; n++) expect(encodeState((await drawCase({ def, variant, slots: [], level, frame: f, virtual: true }, solvedState(), solver)).caseState)).not.toBeNull();
      expect(pocketGoalDistance(shown.caseState, def.pocket!, pocketColour(variant, f))).toBe(level);
      // Again: the same cube, from where it is now.
      const again = await drawCase({ def, variant, slots: [], level, frame: f, virtual: false, retry: { caseState: c.caseState } }, applyMoves(solvedState(), "F R"), solver);
      expect(statesEqual(pocketNormal(again.caseState), pocketNormal(c.caseState))).toBe(true);
    }
  });

  it("a white layer is not done by a layer of another colour — any colour is", () => {
    const layer = trainerById("2x2-layer")!;
    const sune = applyMoves(solvedState(), "R U R' U R U2 R'"); // the yellow (D) layer only
    expect(doneLocally(layer, sune, frameForBottom("D"), "colour")).toBe(true);
    expect(doneLocally(layer, sune, frameForBottom("U"), "colour")).toBe(false);
    expect(doneLocally(layer, sune, frameForBottom("U"), "any")).toBe(true);
  });

  it("judges an attempt turn by turn against the optimum", async () => {
    const def = trainerById("2x2-solve")!;
    const c = trainerCase({ def, variant: "", level: 3, caseState: applyMoves(solvedState(), "R U F"), scramble: parseAlg("R U F") });
    const { attempt, analysis, optimalSolutions } = await judgeAttempt(c, facts("U U' F' U' R'"), solver, 3);
    expect(optimalSolutions).toEqual(["F' U' R'"]);
    expect(attempt.type).toBe("2x2-solve");
    expect(attempt.optimalLength).toBe(3);
    expect(attempt.moveCount).toBe(5);
    expect(attempt.overhead).toBe(2);
    expect(analysis.map((a) => [a.move, a.distBefore, a.distAfter, a.wasted])).toEqual([
      ["U", 3, 4, true],
      ["U'", 4, 3, false],
      ["F'", 3, 2, false],
      ["U'", 2, 1, false],
      ["R'", 1, 0, false],
    ]);
    expect(attempt.wastedMoveCount).toBe(1);
  });

  it("the ladder counts a colour mode's own attempts", () => {
    const at = (slot: string) => ({ type: "2x2-layer", targetLength: 4, overhead: 0, slot }) as TrainerAttempt;
    const history = Array(LADDER_WINDOW).fill(at("any"));
    expect(earnsLevelUp(history, "2x2-layer", 4, 7, "any")).toBe(true);
    expect(earnsLevelUp(history, "2x2-layer", 4, 7, "colour")).toBe(false);
  });
});
