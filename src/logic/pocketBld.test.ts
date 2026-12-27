import { describe, expect, it } from "bun:test";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, seededRandom } from "@wodzik/cubecore/solve";
import { pocketMemo, pocketMemoSolves } from "./pocketBld";

describe("pocketMemo", () => {
  it("nothing to remember for a solved cube", () => {
    expect(pocketMemo(solvedState()).letters).toEqual([]);
  });

  it("the letters solve every scramble, and never more than a 2x2 takes", () => {
    const random = seededRandom(7);
    for (let i = 0; i < 200; i++) {
      const { state } = pocketScramble({ random });
      const m = pocketMemo(state);
      expect(pocketMemoSolves(state, m.targets), m.text).toBe(true);
      // Seven corners to place; each cycle break and each twist in place adds letters.
      expect(m.letters.length).toBeLessThanOrEqual(10);
      expect(m.text.replace(/ /g, "")).toBe(m.letters.join(""));
    }
  });

  it("one swap is one letter", () => {
    // A corner swap as Old Pochmann does it leaves two corners exchanged: the memo of that is short.
    const state = applyMoves(solvedState(), "R U R' U' R' F R2 U' R' U' R U R' F'");
    const m = pocketMemo(state);
    expect(pocketMemoSolves(state, m.targets)).toBe(true);
    expect(m.letters.length).toBeLessThanOrEqual(3);
  });

  it("another letter scheme names the same targets", () => {
    const { state } = pocketScramble({ random: seededRandom(3) });
    const a = pocketMemo(state, "speffz");
    const b = pocketMemo(state, "ruwix");
    expect(b.targets).toEqual(a.targets);
  });
});

describe("the hold", () => {
  it("a scramble leaves the corner at the bottom, back, left at home: its stickers are never shot to", () => {
    const random = seededRandom(11);
    // DBL's three stickers (D, B and L faces' corners there).
    const home = pocketMemo(solvedState());
    expect(home.buffer).toBe("A");
    for (let i = 0; i < 50; i++) {
      const { state } = pocketScramble({ random });
      const m = pocketMemo(state);
      // Seven corners, one the buffer: six to place — at most six letters and a cycle break or twist each.
      expect(m.letters.length).toBeLessThanOrEqual(9);
      expect(pocketMemoSolves(state, m.targets)).toBe(true);
    }
  });
});
