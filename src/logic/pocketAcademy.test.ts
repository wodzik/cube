import { describe, expect, it } from "bun:test";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, seededRandom } from "@wodzik/cubecore/solve";
import { invertSequence } from "./moveParser";
import { SUNE, SWAP } from "../data/pocketAcademy";
import { pocketStageDone, pocketStageReady } from "./pocketAcademy";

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
