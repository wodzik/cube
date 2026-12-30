import { describe, expect, it } from "bun:test";
import { solvedState } from "@wodzik/cubecore/core";
import { applyMoves } from "@wodzik/cubecore/core";
import { sequenceProgress, sequenceTarget, slipChange, targetAtFirstMove, targetFor } from "./cubecoreSequence";

describe("a target as the cube that follows it reports", () => {
  it("a smart 2x2's: by its reported turns; any other's, or none: as written — the same target where it is so already", () => {
    const written = sequenceTarget(solvedState());
    expect(written.pocket).toBeUndefined();
    expect(targetFor(written, 3)).toBe(written);
    expect(targetFor(written, undefined)).toBe(written);
    const reported = targetFor(written, 2);
    expect(reported).toEqual({ ...written, pocket: true });
    expect(targetFor(reported, 2)).toBe(reported);
    expect(targetFor(reported, 3)).toEqual(written);
    expect(sequenceTarget(solvedState(), undefined, true)).toEqual(reported);
  });

  it("is followed accordingly", () => {
    const written = sequenceTarget(solvedState());
    const turns = ["R", "U'", "R'", "F", "R'", "F'", "R"];
    expect(sequenceProgress("R U' L' U R' U' L", targetFor(written, 2), turns)).toMatchObject({ complete: true, hadErrors: false });
    expect(sequenceProgress("R U' L' U R' U' L", written, turns)).toMatchObject({ complete: false, hadErrors: true });
  });
});

describe("a target at its first move", () => {
  const set = sequenceTarget(solvedState());
  const earlier = applyMoves(solvedState(), "R'");

  it("is as set for the cube it was set for, with no move replayed: nothing to change", () => {
    expect(targetAtFirstMove(set, 3, null)).toBeNull();
    expect(targetAtFirstMove(set, undefined, undefined)).toBeNull();
    expect(targetAtFirstMove(targetFor(set, 2), 2, null)).toBeNull();
  });

  it("is followed as a 2x2 reports where one connected after it was set", () => {
    expect(targetAtFirstMove(set, 2, null)).toEqual({ ...set, pocket: true });
  });

  it("starts where the cube was before a move replayed — for either cube, both at once too", () => {
    expect(targetAtFirstMove(set, 3, earlier)).toEqual({ ...set, start: earlier });
    expect(targetAtFirstMove(set, 2, earlier)).toEqual({ ...set, start: earlier, pocket: true });
    expect(targetAtFirstMove(targetFor(set, 2), 3, earlier)).toEqual({ ...set, start: earlier });
  });
});

describe("the slip, for a picture that follows the written moves", () => {
  const after = (alg: string, ...moves: string[]) => sequenceProgress(alg, sequenceTarget(), moves)!.slip;
  it("is the wrong turns as made, and none on track or once undone", () => {
    expect(after("R U R'", "R")).toEqual([]);
    expect(after("R U R'", "R", "F")).toEqual(["F"]);
    expect(after("R U R'", "R", "U'")).toEqual(["U'"]);
    expect(after("R U R'", "R", "F", "F'")).toEqual([]);
    expect(after("R U R'", "R", "F", "D'")).toEqual(["F", "D'"]);
  });
  it("is in the letters of the hold: after a wide move the cube's own faces are other layers", () => {
    // r = the cube's L, and the cube turned as x: its F centre is now on top.
    expect(after("r U R'", "L")).toEqual([]);
    expect(after("r U R'", "L", "F")).toEqual([]);
    expect(after("r U R'", "L", "U")).toEqual(["B"]);
    // After y the cube's R is at the back.
    expect(after("R y U R", "R", "F")).toEqual(["L"]);
  });
  it("stays empty after the last move", () => {
    expect(after("R U", "R", "U", "F")).toEqual([]);
  });
});

describe("slipChange", () => {
  it("turns only what differs", () => {
    expect(slipChange([], ["F"])).toEqual(["F"]);
    expect(slipChange(["F"], [])).toEqual(["F'"]);
    expect(slipChange(["F"], ["F", "D'"])).toEqual(["D'"]);
    expect(slipChange(["F", "D'"], ["F"])).toEqual(["D"]);
    expect(slipChange(["R"], ["R2"])).toEqual(["R"]);
    expect(slipChange(["F", "D"], ["L"])).toEqual(["D'", "F'", "L"]);
    expect(slipChange(["F"], ["F"])).toEqual([]);
  });
});
