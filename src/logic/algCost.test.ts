import { describe, expect, test } from "bun:test";
import { algCost, byCost, formatCost } from "./algCost";

describe("algCost", () => {
  test("an AUF is left out in a last-layer set, counted elsewhere", () => {
    expect(algCost("U R U R' U'", "oll", "right")).toBe(algCost("R U R'", "oll", "right"));
    expect(algCost("R U R' U'", "f2l", "right")!).toBeGreaterThan(algCost("R U R'", "f2l", "right")!);
  });

  test("the hand changes it", () => {
    expect(algCost("F R U R' U' F'", "oll", "left")).not.toBe(algCost("F R U R' U' F'", "oll", "right"));
    expect(algCost("L' U' L U", "f2l", "left")).toBe(algCost("R U R' U'", "f2l", "right"));
  });

  test("none for another puzzle's sets, the blind ones, or what isn't an algorithm", () => {
    expect(algCost("R U R'", "2x2-cll", "right")).toBeNull();
    expect(algCost("R U R'", "blind-op-corners", "right")).toBeNull();
    expect(algCost("R Q", "oll", "right")).toBeNull();
    expect(formatCost(null)).toBe("—");
    expect(formatCost(3)).toBe("3.0");
  });
});

describe("byCost", () => {
  const v = (alg: string, isDefault = false) => ({ alg, isDefault });

  test("the default first, then the easiest; those without a cost last, shortest first", () => {
    const list = [v("R Q R Q"), v("B B B B"), v("R U R' U'"), v("F B F B", true), v("R Q")];
    expect(byCost(list, "f2l", "right").map((x) => x.alg)).toEqual(["F B F B", "R U R' U'", "B B B B", "R Q", "R Q R Q"]);
  });

  test("ties keep their order, and the list given isn't changed", () => {
    const list = [v("R U R'"), v("R U R'")];
    const sorted = byCost(list, "f2l", "right");
    expect(sorted[0]).toBe(list[0]);
    expect(sorted).not.toBe(list);
  });
});
