import { describe, expect, it } from "bun:test";
import { applyMoves, isPocketSolved, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, seededRandom } from "@wodzik/cubecore/solve";
import { invertSequence } from "./moveParser";
import { SUNE, SWAP } from "../data/pocketAcademy";
import { type Attempt, attemptAfter, beginAttempt, pocketStageDone, pocketStageReady } from "./pocketAcademy";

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
  const undone = (alg: string) => invertSequence(plain(alg).split(/\s+/)).join(" ");
  /** An attempt begun at `from`, then these quarter turns, 300 ms apart. */
  function run(stage: "layer" | "top" | "corners", from: string, turns: string) {
    let state = applyMoves(solvedState(), from);
    let at = beginAttempt(stage, state)!;
    expect(at).not.toBeNull();
    let now = 0;
    const seen: Attempt[] = [];
    for (const t of quarters(turns)) {
      state = applyMoves(state, t);
      now += 300;
      at = attemptAfter(at, stage, state, now);
      seen.push(at);
    }
    return { at, state, seen };
  }
  /** As the cube reports them: a half turn is two. */
  const quarters = (alg: string) => plain(alg).split(/\s+/).filter(Boolean).flatMap((t) => (t.endsWith("2") ? [t[0], t[0]] : [t]));

  it("begins only where the stage can: not done, what comes before it there, and more than a turn away", () => {
    expect(beginAttempt("layer", solvedState())).toBeNull();
    expect(beginAttempt("layer", applyMoves(solvedState(), "R"))).toBeNull();
    expect(beginAttempt("layer", applyMoves(solvedState(), "R U F R' U2 F'"))).not.toBeNull();
    expect(beginAttempt("top", applyMoves(solvedState(), "R U F R' U2 F'"))).toBeNull();
    expect(beginAttempt("top", before(SUNE, "z2"))).not.toBeNull();
    expect(beginAttempt("corners", applyMoves(solvedState(), "U"))).toBeNull();
    expect(beginAttempt("corners", before(SWAP))).not.toBeNull();
    // A half turn away is a turn away; and a layer a turn away is no layer to make.
    expect(beginAttempt("corners", applyMoves(solvedState(), "U2"))).toBeNull();
    const nearLayer = applyMoves(solvedState(), `${invertSequence(plain(SUNE).split(/\s+/)).join(" ")} R2`);
    expect(pocketStageDone("layer", nearLayer)).toBe(false);
    expect(beginAttempt("layer", nearLayer)).toBeNull();
  });

  it("Sune from its case is the top done on its last turn, timed from its first", () => {
    const { at, seen } = run("top", `z2 ${undone(SUNE)}`, SUNE);
    // (Not a turn early, where the left layer is whole and the right side one colour: the top is the first layer's.)
    expect(seen.filter((a) => a.end !== null).length).toBe(1);
    expect(at).toMatchObject({ turns: 8, start: 300, end: 8 * 300 });
  });

  it("a turn and its undo is no step done", () => {
    expect(run("top", `z2 ${undone(SUNE)}`, "R R' U U'").at.end).toBeNull();
    expect(run("layer", "R U F R' U2 F'", "R R' F F'").at.end).toBeNull();
    expect(run("corners", undone(SWAP), "R R'").at.end).toBeNull();
  });

  it("the first layer is done when a layer stands, and the corners when the cube is solved", () => {
    const scramble = "R U F R' U2 F' R U'";
    const layer = run("layer", scramble, undone(scramble));
    expect(layer.at.end).not.toBeNull();
    expect(layer.at.start).toBe(300);
    const corners = run("corners", undone(SWAP), SWAP);
    expect(corners.at.end).toBe(quarters(SWAP).length * 300);
    expect(isPocketSolved(corners.state)).toBe(true);
  });

  it("done stays done: what is turned after it starts nothing", () => {
    const first = run("top", `z2 ${undone(SUNE)}`, SUNE);
    expect(attemptAfter(first.at, "top", applyMoves(first.state, "R"), 9000)).toEqual(first.at);
  });

  it("the top is done only when it is one colour, whatever turns of the top go between two Sunes", () => {
    const tops = ["", "U", "U2", "U'"];
    let ended = 0;
    for (const a of tops) for (const b of tops) for (const c of tops) {
      for (const setup of [`z2 ${undone(SUNE)}`, `z2 ${undone(SUNE)} U ${undone(SUNE)}`, `z2 ${undone(SUNE)} U2 ${undone(SUNE)}`]) {
        let state = applyMoves(solvedState(), setup);
        let at = beginAttempt("top", state)!;
        for (const t of quarters([a, SUNE, b, SUNE, c].join(" "))) {
          state = applyMoves(state, t);
          const was = at;
          at = attemptAfter(at, "top", state, 0);
          const oneTop = new Set(pocketFacelets(state).slice(0, 4)).size === 1;
          if (at.end !== null && was.end === null) (ended++, expect(oneTop).toBe(true));
        }
      }
    }
    expect(ended).toBeGreaterThan(20);
  });
});
