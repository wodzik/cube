import { describe, expect, it } from "bun:test";
import { decodeSolve } from "./shareLink";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { displayItems, playbackItems, slicedTokens } from "./solveRotations";
import { sliceRotations } from "./sliceReading";

const timed = (text: string) => text.split(" ").map((x) => x.split("@")).map(([move, t]) => ({ move, t: Number(t) }));
const record = (text: string) => ({ moves: timed(text).map((m) => ({ move: m.move, relativeMs: m.t, timestamp: m.t, phase: "active" as const })) });
const shown = (text: string, slices?: string[]) => {
  const r = record(text);
  const tokens = slicedTokens(r, slices && { slices });
  return tokens && displayItems(tokens, 0, r.moves.length).map((i) => i.move).join(" ");
};

describe("slices read without the gyroscope", () => {
  it("two opposite faces at one moment are a slice; apart, two face turns", () => {
    expect(shown("R@0 L'@20")).toBe("M");
    expect(shown("L@0 R'@20")).toBe("M'");
    expect(shown("F'@0 B@10")).toBe("S");
    expect(shown("R@0 L'@200")).toBeNull();
    // The same way round only: R L isn't a slice.
    expect(shown("R@0 L@10")).toBeNull();
  });

  it("the moves after a slice are lettered by where the centres went", () => {
    // M' U M: after the M' the cube calls the top face by another centre.
    const up = shown("R'@0 L@10 F@300 R@600 L'@610");
    expect(up).toBe("M' U M");
  });

  it("a half slice turn: two slices in a row, or four turns in any order", () => {
    expect(shown("R@0 L'@10 R@150 L'@160")).toBe("M2");
    expect(shown("R@0 R@30 L'@60 L'@90")).toBe("M2");
    // As slow as hands turn two faces: an R2 L2.
    expect(shown("R@0 R@80 L@160 L@240 U@500")).toBeNull();
    expect(shown("R@0 R@300 L'@600 L'@900")).toBeNull();
  });

  it("a slice that can't be told (its halves too far apart) and none is read: the moves stay as reported", () => {
    expect(shown("R@0 L'@10 U@300 L@600 R'@680 U@900 F@1200")).toBeNull();
  });

  it("only the slices asked for (an E is as likely U D' and a regrip)", () => {
    expect(shown("U@0 D'@10")).toBeNull();
    expect(shown("U@0 D'@10", ["E"])).toBe("E");
    expect(sliceRotations(timed("R@0 L'@10"), ["S"])).toEqual([]);
  });

  it("a real solve's Z perm, reported as face turns, reads as its algorithm", () => {
    const { record: solve } = decodeSolve(
      "AQLxwAEV6q23yllooBCBW1EhUABLZlKqJ3KqcmOLmmiWhpZ3ZLWmt6Z3a6pSQjNrWqOllVpaoxWhpQUACCsZegckOQcVIQnfAg4OQE0fFxllFQcPFRMYEokCVAsRHEEEEQkQBxEMDxEIElUUFA8NDg8UqAE8AhMTAhIDEBQBDgITHQEWGQgBDQI"
    )!;
    const tokens = slicedTokens(solve)!;
    const pll = displayItems(tokens, 53, 74).map((i) => i.move);
    expect(pll.filter((m) => /^[MS]/.test(m)).length).toBe(5);
    expect(pll.length).toBe(10);
    // Played as read (the replay), the cube ends up solved — in whatever orientation the slices left it.
    const end = applyMoves(solvedState(), `${solve.scramble} ${playbackItems(tokens).map((i) => i.move).join(" ")}`);
    for (let f = 0; f < 6; f++) expect(new Set([...end.slice(f * 9, f * 9 + 9)].map((id) => Math.floor(id / 9))).size).toBe(1);
  });
});
