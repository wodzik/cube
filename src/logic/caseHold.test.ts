import { describe, expect, it } from "bun:test";
import { FRAMES, type Frame, applyMoves, solvedState, statesEqual, toFaceTurns, formatMove } from "@wodzik/cubecore/core";
import { CaseHold, uprightHold } from "./caseHold";
import { blocksHomeFrame } from "./edgeView";
import { type Quaternion, beforeRotations, frameQuaternion, heldAsPictured, quaternionProduct } from "./frameView";
import { frameForBottom } from "./trainerCatalog";

const reported = (alg: string, held: Frame) => toFaceTurns(alg, held).moves.map(formatMove);
/** Case positions with the blocks built and the centres about anywhere. */
const CASES = ["M U M' U2", "M U2 M U", "U M2 U' M'", "M2 U M2"];
const same = (a: Quaternion, b: Quaternion) => expect(Math.abs(a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z)).toBeCloseTo(1, 5);
const conj = (q: Quaternion): Quaternion => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

describe("CaseHold", () => {
  for (const bottom of ["D", "U", "F"] as const) {
    const frame = frameForBottom(bottom);
    it(`case after case, the turn made is the case's layer in the same place (${bottom} down)`, () => {
      const hold = new CaseHold(frame);
      let cube = frame; // how the cube is really held
      for (const [i, scramble] of CASES.entries()) {
        let state = applyMoves(solvedState(), reported(scramble, frame).join(" "));
        const { cube: from, picture } = hold.begin(state);
        expect(from).toBe(cube);
        expect(picture).toBe(blocksHomeFrame(state, frame));
        const alg = ["M' U M", "U M U'", "M U2 M", "U' M' U"][i];
        const want = applyMoves(state, reported(alg, picture).join(" "));
        for (const m of reported(alg, cube)) state = applyMoves(state, hold.turn(m));
        expect(statesEqual(state, want)).toBe(true);
        cube = toFaceTurns(alg, cube).frame;
        expect(hold.cube).toBe(cube);
      }
      expect(cube).not.toBe(frame);
    });
  }

  it("the gyroscope's reading, as the pictured cube's: blocks down at the start, and on through the M slices", () => {
    const frame = frameForBottom("D");
    const cube = toFaceTurns("M'", frame).frame;
    const picture = toFaceTurns("M", frame).frame;
    const as = heldAsPictured({ cube, picture });
    same(quaternionProduct(frameQuaternion(cube), as), frameQuaternion(picture));
    // An M turns the core by x' in the room.
    const x = conj(beforeRotations("x'")!);
    same(quaternionProduct(quaternionProduct(x, frameQuaternion(cube)), as), frameQuaternion(toFaceTurns("M", picture).frame));
  });

  it("is told how the cube is held only before the case's first turn", () => {
    const frame = frameForBottom("D");
    const hold = new CaseHold(frame);
    hold.begin(solvedState());
    const other = toFaceTurns("M", frame).frame;
    expect(hold.seen(null)).toBe(false);
    expect(hold.seen(frame)).toBe(false);
    expect(hold.seen(other)).toBe(true);
    expect(hold.start.cube).toBe(other);
    expect(hold.start.followed).toBe(frame);
    // Calibrated anew: by its turns again.
    expect(hold.unseen()).toBe(true);
    expect(hold.start.cube).toBe(frame);
    expect(hold.unseen()).toBe(false);
    hold.turn("R");
    expect(hold.seen(other)).toBe(false);
  });
});

describe("uprightHold", () => {
  const turn = (axis: "x" | "y" | "z", degrees: number): Quaternion => ({ x: 0, y: 0, z: 0, w: Math.cos((degrees * Math.PI) / 360), [axis]: Math.sin((degrees * Math.PI) / 360) }) as Quaternion;
  it("finds the hold by which way is up, tilted and turned about as it is held", () => {
    for (const frame of FRAMES)
      for (const m of ["", "M", "M2", "M'"]) {
        const held = toFaceTurns(m, frame).frame;
        const q = quaternionProduct(turn("y", 40), quaternionProduct(turn("x", 25), frameQuaternion(held)));
        expect(uprightHold(q, frame)).toBe(held);
      }
  });
  it("says nothing between two of them, or on its side", () => {
    const frame = frameForBottom("D");
    expect(uprightHold(turn("x", 45), frame)).toBeNull();
    expect(uprightHold(turn("z", 90), frame)).toBeNull();
  });
});
