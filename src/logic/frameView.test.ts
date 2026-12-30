import { describe, expect, it } from "bun:test";
import { type Quaternion, beforeRotations, heldBefore, quaternionProduct } from "./frameView";

const S = Math.SQRT1_2;
const close = (a: Quaternion | null, b: Quaternion) => {
  expect(a).not.toBeNull();
  // (q and −q are one turn.)
  const sign = a!.w * b.w + a!.x * b.x + a!.y * b.y + a!.z * b.z < 0 ? -1 : 1;
  for (const k of ["x", "y", "z", "w"] as const) expect(a![k] * sign).toBeCloseTo(b[k], 10);
};
/** A vector turned by q. */
const turned = (q: Quaternion, v: [number, number, number]) => {
  const r = quaternionProduct(quaternionProduct(q, { x: v[0], y: v[1], z: v[2], w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return [r.x, r.y, r.z].map((n) => Math.round(n));
};

describe("beforeRotations", () => {
  it("undoes the holder's rotation: with the cube held after it, the picture is as drawn", () => {
    // The holder's x (with R: the front comes up) is −90° about the axis out of the right.
    const heldAfterX: Quaternion = { x: -S, y: 0, z: 0, w: S };
    expect(turned(heldAfterX, [0, 0, 1])).toEqual([0, 1, 0]); // front → up
    close(quaternionProduct(beforeRotations("x")!, heldAfterX), { x: 0, y: 0, z: 0, w: 1 });
    // Held as before it, the picture is turned the other way: what is drawn on top faces the holder.
    expect(turned(beforeRotations("x")!, [0, 1, 0])).toEqual([0, 0, 1]);
    // y is with U: the front goes to the left.
    expect(turned(beforeRotations("y'")!, [0, 0, 1])).toEqual([-1, 0, 0]);
  });

  it("several rotations, each about the holder's own axes; a pair that cancels is no turn", () => {
    close(beforeRotations("x x'"), { x: 0, y: 0, z: 0, w: 1 });
    close(beforeRotations("y2"), { x: 0, y: 1, z: 0, w: 0 });
    // x then y: undone as y' then x'.
    const xy = beforeRotations("x y")!;
    close(xy, quaternionProduct(beforeRotations("x")!, beforeRotations("y")!));
    expect(beforeRotations("")).toBeNull();
    expect(beforeRotations("R U")).toBeNull();
  });
});

describe("heldBefore", () => {
  const ONE: Quaternion = { x: 0, y: 0, z: 0, w: 1 };
  const about = (axis: "x" | "y" | "z", degrees: number): Quaternion => ({ ...{ x: 0, y: 0, z: 0 }, [axis]: Math.sin((degrees * Math.PI) / 360), w: Math.cos((degrees * Math.PI) / 360) }) as Quaternion;
  const y = about("y", -90); // the holder's y, as a turn of the cube

  it("held square: before the rotation; the rotation made: as drawn", () => {
    close(heldBefore(ONE, beforeRotations("y")!, null), beforeRotations("y")!);
    close(heldBefore(y, beforeRotations("y")!, null), ONE);
  });

  it("a tilt of the cube is the same tilt of the picture, before the rotation and after it", () => {
    const tilt = about("x", 30);
    close(heldBefore(quaternionProduct(tilt, y), beforeRotations("y")!, null), tilt);
    close(heldBefore(tilt, beforeRotations("y")!, null), quaternionProduct(tilt, beforeRotations("y")!));
  });

  it("in a view held another way (white down): the same, about that view", () => {
    const base = about("z", 180);
    const before = beforeRotations("y")!;
    close(heldBefore(base, before, base), quaternionProduct(before, base));
    close(heldBefore(quaternionProduct(y, base), before, base), base);
    const tilt = about("x", 30);
    close(heldBefore(quaternionProduct(tilt, quaternionProduct(y, base)), before, base), quaternionProduct(tilt, base));
  });
});
