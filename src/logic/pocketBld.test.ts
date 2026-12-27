import { describe, expect, it } from "bun:test";
import { CORNER_FACELETS, applyMoves, solvedState } from "@wodzik/cubecore/core";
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

  it("a solved cube turned as a whole has nothing to shoot", () => {
    expect(pocketMemo(applyMoves(solvedState(), "x")).letters).toEqual([]);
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
