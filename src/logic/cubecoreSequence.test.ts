import { describe, expect, it } from "bun:test";
import { parseAlg, solvedState, turnArrow } from "@wodzik/cubecore/core";
import { applyMoves, formatMove } from "@wodzik/cubecore/core";
import { heldArrow, leftHeld, pictureRotations, pictureTurns, sequenceProgress, sequenceTarget, pictureChange, targetAtFirstMove, targetFor } from "./cubecoreSequence";

import { finalOrientationAfterAlg, identityOrientation } from "./moveParser";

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

describe("pictureChange", () => {
  it("turns only what differs", () => {
    expect(pictureChange([], ["F"])).toEqual(["F"]);
    expect(pictureChange(["F"], [])).toEqual(["F'"]);
    expect(pictureChange(["F"], ["F", "D'"])).toEqual(["D'"]);
    expect(pictureChange(["F", "D'"], ["F"])).toEqual(["D"]);
    expect(pictureChange(["R"], ["R2"])).toEqual(["R"]);
    expect(pictureChange(["F", "D"], ["L"])).toEqual(["D'", "F'", "L"]);
    expect(pictureChange(["F"], ["F"])).toEqual([]);
  });
});

describe("pictureTurns: what a picture following the written moves shows", () => {
  const shown = (alg: string, moves: string[], from = 0) => pictureTurns(sequenceProgress(alg, sequenceTarget(), moves)!, alg.split(" "), from);
  it("is the moves done in order, then the slip", () => {
    expect(shown("R U R' U'", ["R"])).toEqual(["R"]);
    expect(shown("R U R' U'", ["R", "F"])).toEqual(["R", "F"]);
    expect(shown("R U R' U'", ["R", "F", "F'", "U"])).toEqual(["R", "U"]);
    expect(shown("(R U) R'", ["R", "U"])).toEqual(["R", "U"]);
  });
  it("leaves out the rotations it begins with, and a move done before an earlier one", () => {
    // (After y the holder's R is the cube's B.)
    expect(shown("y R U", ["B"], 1)).toEqual(["R"]);
    expect(shown("y R U", ["B", "B'"], 1)).toEqual([]);
    expect(shown("R2 L2 U", ["L", "L"])).toEqual([]);
    expect(shown("R2 L2 U", ["L", "L", "R", "R"])).toEqual(["R2", "L2"]);
  });
  it("a slip undone together with the next move: the picture ends on the path", () => {
    let drawn: string[] = [];
    const picture: string[] = [];
    for (const moves of [["R"], ["R", "F"], ["R", "F", "F'", "U"]]) {
      const wanted = shown("R U R' U'", moves);
      picture.push(...pictureChange(drawn, wanted));
      drawn = wanted;
    }
    expect(picture).toEqual(["R", "F", "F'", "U"]);
  });
});

describe("pictureChange with written forms", () => {
  it("takes back a wide move, a rotation and the long spellings", () => {
    expect(pictureChange(["r"], [])).toEqual(["r'"]);
    expect(pictureChange(["R", "y"], ["R"])).toEqual(["y'"]);
    expect(pictureChange(["M2"], [])).toEqual(["M2"]);
    for (const turn of ["R3", "R2'", "Rw"]) expect(pictureChange([turn], []).length).toBe(1);
  });
  it("a done wide move taken back leaves the picture's turns without it", () => {
    const alg = "r U R";
    const shown = (moves: string[]) => pictureTurns(sequenceProgress(alg, sequenceTarget(), moves)!, alg.split(" "));
    expect(shown(["L"])).toEqual(["r"]);
    expect(shown(["L", "L'"])).toEqual([]);
  });
});

describe("heldArrow: the cube's own arrow on a picture that follows the written moves", () => {
  const cube = (move: string) => turnArrow(parseAlg(move)[0]);
  const heldAfter = (alg: string, ...moves: string[]) => sequenceProgress(alg, sequenceTarget(), moves)!.held;
  it("is the same arrow while the cube is held as it started", () => {
    expect(heldArrow(cube("R"), heldAfter("R U R'"))).toEqual(cube("R"));
  });
  it("after the x an algorithm begins with, the cube's D is the holder's F and its F the holder's U", () => {
    const held = heldAfter("x R' U R'");
    expect(heldArrow(cube("D"), held)).toEqual(cube("F"));
    expect(heldArrow(cube("F'"), held)).toEqual(cube("U'"));
    expect(heldArrow(cube("R2"), held)).toEqual(cube("R2"));
  });
  it("after a wide move, and for the next move as cubecore gives it", () => {
    // r done (the cube's L): the next written U is the cube's F, drawn on the picture's top.
    const p = sequenceProgress("r U R'", sequenceTarget(), ["L"])!;
    expect(heldArrow(turnArrow(parseAlg("U")[0], p.held), p.held)).toEqual(cube("U"));
    expect(heldArrow(cube("F"), p.held)).toEqual(cube("U"));
  });
  it("in the algorithm window held another way, the picture's faces are the cube's own at the start", () => {
    const start = sequenceProgress("R U", sequenceTarget(), [])!.held;
    expect(heldArrow(cube("U"), start, start)).toEqual(cube("U"));
  });
});

describe("a slip in a sequence with slices", () => {
  const alg = "U M' U2";
  const tokens = alg.split(" ");
  // The cube's U, then an M in place of the M' (R' L to the cube: its core goes with the slice).
  const at = (...moves: string[]) => sequenceProgress(alg, sequenceTarget(), moves)!;
  it("is drawn as the slice, taken back as the slice, and turns the core", () => {
    const p = at("U", "L'", "R");
    expect(p.slip).toEqual(["M"]);
    expect(p.undoHeld.map(formatMove)).toEqual(["M'"]);
    expect(pictureTurns(p, tokens)).toEqual(["U", "M"]);
    expect(pictureRotations(tokens, p)).toBe("x'");
  });
  it("the core's turns are those of the moves drawn, from the rotations it begins with on", () => {
    expect(pictureRotations(["y", ...tokens], null)).toBe("y");
    expect(pictureRotations(tokens, at("U"))).toBe("");
    expect(pictureRotations(tokens, at("U", "L", "R'"))).toBe("x");
  });
  it("after an M' the way back is in the letters of the hold: the U turned too far is a U, not the cube's F or B", () => {
    const p = at("U", "L", "R'", "D");
    expect(p.undoHeld.map((m) => m.family)).not.toEqual(["D"]);
    expect(p.slip).toHaveLength(1);
  });
});

describe("leftHeld: how an attempt given up leaves the cube held", () => {
  const start = identityOrientation();
  const left = (alg: string, ...moves: string[]) => leftHeld(alg.split(" "), sequenceProgress(alg, sequenceTarget(), moves)!, start);
  it("a rotation counts once a move after it is done, not before", () => {
    expect(left("y' R U R'", "D")).toEqual(start);
    expect(left("R y U R'", "R")).toEqual(start);
    expect(left("R y U R'", "R", "U")).toEqual(finalOrientationAfterAlg("y"));
  });
  it("with the slices and wide moves done, and the slip's", () => {
    expect(left("U M' U2", "U", "L", "R'")).toEqual(finalOrientationAfterAlg("M'"));
    expect(left("U M' U2", "U", "L'", "R")).toEqual(finalOrientationAfterAlg("M"));
    expect(left("r U R'", "L")).toEqual(finalOrientationAfterAlg("r"));
    expect(left("U M' U2")).toEqual(start);
  });
});
