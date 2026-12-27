import { describe, expect, it } from "bun:test";
import { CORNER_FACELETS, applyMoves, pocketState, solvedState } from "@wodzik/cubecore/core";
import { swapToTarget } from "@wodzik/cubecore/bld";
import { pocketScramble, seededRandom } from "@wodzik/cubecore/solve";
import { pocketMemo, pocketMemoSolves } from "./pocketBld";

describe("pocketMemo", () => {
  it("nothing to remember for a solved cube", () => {
    expect(pocketMemo(solvedState()).letters).toEqual([]);
  });

  it("the letters solve every scramble", () => {
    const random = seededRandom(7);
    for (let i = 0; i < 300; i++) {
      const { state } = pocketScramble({ random });
      const m = pocketMemo(state);
      expect(pocketMemoSolves(state, m.targets), m.text).toBe(true);
      expect(m.text.replace(/ /g, "")).toBe(m.letters.join(""));
    }
  });

  it("one swap with the buffer is one letter: the sticker shot to", () => {
    const buffer = new Set(CORNER_FACELETS[2]);
    for (const corner of CORNER_FACELETS)
      for (const t of corner) {
        if (buffer.has(t)) continue;
        expect(pocketMemo(swapToTarget(solvedState(), "corner", t)).targets).toEqual([t]);
      }
  });

  it("another letter scheme names the same targets", () => {
    const { state } = pocketScramble({ random: seededRandom(3) });
    expect(pocketMemo(state, "ruwix").targets).toEqual(pocketMemo(state, "speffz").targets);
  });

  it("the letters are the picture's: a state's centres don't turn them", () => {
    // A whole-cube turn changes the picture, so the letters; they still solve what is shown.
    const turned = applyMoves(solvedState(), "R U x");
    const m = pocketMemo(turned);
    expect(m.targets).toEqual(pocketMemo(pocketState(turned)).targets);
    expect(pocketMemoSolves(pocketState(turned), m.targets)).toBe(true);
  });
});

describe("the hold", () => {
  it("a scramble leaves the corner at the bottom, back, left at home: it and the buffer's piece are never shot to", () => {
    const random = seededRandom(11);
    expect(pocketMemo(solvedState()).buffer).toBe("A");
    for (let i = 0; i < 300; i++) {
      const { state } = pocketScramble({ random });
      const { targets } = pocketMemo(state);
      expect(CORNER_FACELETS[6].every((f) => state[f] === f)).toBe(true);
      expect(targets.some((t) => CORNER_FACELETS[6].includes(t) || CORNER_FACELETS[2].includes(t))).toBe(false);
    }
  });
});
