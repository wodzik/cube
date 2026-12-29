import { describe, expect, it } from "bun:test";
import { solvedState } from "@wodzik/cubecore/core";
import { sequenceProgress, sequenceTarget, targetFor } from "./cubecoreSequence";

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
