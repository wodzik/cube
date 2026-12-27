import { describe, expect, it } from "bun:test";
import { applyMoves, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, seededRandom } from "@wodzik/cubecore/solve";
import { invertSequence } from "./moveParser";
import { SUNE, SWAP } from "../data/pocketAcademy";
import { type Attempt, MIN_TURNS, NOT_THERE, SCRAMBLE_STOP_MS, attemptAfter, pocketStageDone, pocketStageReady } from "./pocketAcademy";

const plain = (alg: string) => alg.replace(/[()]/g, "");
const before = (alg: string, lead = "") => applyMoves(solvedState(), `${lead} ${invertSequence(plain(alg).split(/\s+/)).join(" ")}`);

describe("the 2x2's first solve on a cube", () => {
  it("a solved cube has every stage done, none to begin", () => {
    for (const stage of ["layer", "top", "corners"] as const) {
      expect(pocketStageDone(stage, solvedState())).toBe(true);
      expect(pocketStageReady(stage, solvedState())).toBe(false);
    }
  });

  it("one turn from solved leaves a layer made: not a scramble", () => {
    const s = applyMoves(solvedState(), "R");
    expect(pocketStageDone("layer", s)).toBe(true);
    expect(pocketStageReady("layer", s)).toBe(false);
    // …and it is no case of the last stage either.
    expect(pocketStageReady("corners", s)).toBe(false);
  });

  it("scrambles have no layer, mostly: the first stage can begin", () => {
    const random = seededRandom(5);
    let ready = 0;
    for (let i = 0; i < 100; i++) if (pocketStageReady("layer", pocketScramble({ random }).state)) ready++;
    expect(ready).toBeGreaterThan(80);
  });

  it("before Sune: a layer, the top not one colour — the second stage's case, however the cube is held", () => {
    for (const hold of ["", "z2", "x", "z' y"]) {
      const s = before(SUNE, hold);
      expect(pocketStageDone("layer", s)).toBe(true);
      expect(pocketStageReady("top", s)).toBe(true);
      expect(pocketStageReady("corners", s)).toBe(false);
      const after = applyMoves(s, SUNE);
      expect(pocketStageDone("top", after)).toBe(true);
    }
  });

  it("before A + B: the top one colour, the corners not home — the last stage's case", () => {
    const s = before(SWAP, "z2");
    expect(pocketStageDone("top", s)).toBe(true);
    expect(pocketStageReady("corners", s)).toBe(true);
    expect(pocketStageDone("corners", applyMoves(s, plain(SWAP)))).toBe(true);
    // With the top turned as well, still its case.
    expect(pocketStageReady("corners", applyMoves(s, "D"))).toBe(true);
  });

  it("a side of one colour whose corners are in each other's places is not a layer", () => {
    // Both layers with two corners changed (Ortega's last step): every side one colour up and down, no layer made.
    const s = before("R2 F2 R2");
    expect(pocketStageDone("layer", s)).toBe(false);
    expect(pocketStageReady("layer", s)).toBe(true);
    expect(pocketStageDone("top", s)).toBe(false);
  });

  it("the middle of an algorithm is neither the step's start nor its end", () => {
    const s = applyMoves(before(SUNE, "z2"), "R U R'");
    expect(pocketStageReady("top", s)).toBe(false);
    expect(pocketStageDone("top", s)).toBe(false);
  });
});

describe("an attempt at a stage, turn by turn", () => {
  /** The turns made one after another, `gap` ms apart, from `from`. */
  function run(stage: "layer" | "top" | "corners", from: string, turns: string, gap = 300, was: Attempt = NOT_THERE) {
    let state = applyMoves(solvedState(), from);
    let at = attemptAfter(was, stage, state, false, 0, Infinity);
    let now = 0;
    for (const t of turns.split(/\s+/).filter(Boolean)) {
      state = applyMoves(state, t);
      now += gap;
      at = attemptAfter(at, stage, state, true, now, gap);
    }
    return { at, state };
  }
  const undone = (alg: string) => invertSequence(plain(alg).split(/\s+/)).join(" ");

  it("a turn and its undo is no first layer; nor is one on a solved cube", () => {
    expect(run("layer", "", "R U U'").at).toEqual(NOT_THERE);
    expect(run("layer", "", "R R'").at.end).toBeNull();
  });

  it("the A + B hold, a turn and back, is no top done", () => {
    const { at } = run("top", `z2 ${undone(SWAP)}`, "R R'");
    expect(at.end).toBeNull();
  });

  it("Sune from its case is the top done, timed from its first turn", () => {
    const { at } = run("top", `z2 ${undone(SUNE)}`, SUNE);
    // (Not a turn early, where the left layer is whole and the right side one colour: the top is the first layer's.)
    expect(at.end).toBe(7 * 300);
    expect(at.start).toBe(300);
    expect(at.turns).toBeGreaterThanOrEqual(MIN_TURNS.top);
  });

  it("the first layer: the clock waits for a stop in the turning, then starts", () => {
    // Scrambled without a stop, then solved straight on: all of it is the scramble's, and no step done.
    const scramble = "R U F R' U2 F' R U'";
    const straight = run("layer", "", `${scramble} ${undone(scramble)}`);
    expect(straight.at).toEqual(NOT_THERE);
    // A layer that comes up in the scramble is no first layer either.
    expect(run("layer", "", "R U R U' F' U'").at.end).toBeNull();
    // With a stop after the scramble: timed from the turn after it.
    const scrambled = run("layer", "", scramble);
    expect(scrambled.at).toMatchObject({ ready: true, start: null, end: null });
    let state = scrambled.state;
    let at = scrambled.at;
    let now = 10_000;
    let gap = SCRAMBLE_STOP_MS + 1;
    for (const t of undone(scramble).split(" ")) {
      state = applyMoves(state, t);
      at = attemptAfter(at, "layer", state, true, now, gap);
      if (at.end === null) expect(at.start).toBe(10_000);
      now += 200;
      gap = 200;
    }
    expect(at.end).not.toBeNull();
    expect(at.start).toBe(10_000);
  });

  it("done stays done: what is turned after it starts nothing", () => {
    const first = run("top", `z2 ${undone(SUNE)}`, SUNE);
    const after = run("top", "", "", 300, first.at);
    expect(after.at).toEqual(first.at);
    // The cube marked solved, or resynced, in the middle of one: no step done.
    const mid = run("top", `z2 ${undone(SUNE)}`, "R U R'");
    expect(attemptAfter(mid.at, "top", solvedState(), false, 5000, 100)).toEqual(NOT_THERE);
  });

  it("a side layer made by chance, across from a side of one colour, is no top done", () => {
    // Every way of two Sunes with turns of the top around them: where the attempt ends, the top is one colour.
    const tops = ["", "U", "U2", "U'"];
    let ended = 0;
    for (const a of tops) for (const b of tops) for (const c of tops) {
      const turns = [a, SUNE, b, SUNE, c].filter(Boolean).join(" ").split(" ");
      for (const setup of [`z2 ${undone(SUNE)}`, `z2 ${undone(SUNE)} U ${undone(SUNE)}`, `z2 ${undone(SUNE)} U2 ${undone(SUNE)}`]) {
        let state = applyMoves(solvedState(), setup);
        let at = attemptAfter(NOT_THERE, "top", state, false, 0, Infinity);
        for (const t of turns) {
          state = applyMoves(state, t);
          const was = at;
          at = attemptAfter(at, "top", state, true, 0, 300);
          const top = pocketFacelets(state).slice(0, 4);
          if (at.end !== null && was.end === null) (ended++, expect(new Set(top).size).toBe(1));
        }
      }
    }
    expect(ended).toBeGreaterThan(20);
  });

  it("the stage's start found without a turn (Again pressed on a cube made ready) is the attempt's start", () => {
    const from = applyMoves(solvedState(), `z2 ${undone(SUNE)}`);
    const at = attemptAfter(NOT_THERE, "top", from, false, 0, Infinity);
    expect(at.ready).toBe(true);
    expect(run("top", `z2 ${undone(SUNE)}`, SUNE, 300, at).at.end).not.toBeNull();
  });
});
