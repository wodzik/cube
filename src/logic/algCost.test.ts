import { describe, expect, test } from "bun:test";
import { algCost, byCost, formatCost, DEFAULT_COST_WEIGHTS, setCostWeights } from "./algCost";
import "../testSetup";
import { readCostWeights } from "../hooks/useCostWeights";

describe("algCost", () => {
  test("an AUF is left out in a last-layer set, counted elsewhere", () => {
    expect(algCost("U R U R' U'", "last-layer", "right")).toBe(algCost("R U R'", "last-layer", "right"));
    expect(algCost("R U R' U'", "whole", "right")!).toBeGreaterThan(algCost("R U R'", "whole", "right")!);
  });

  test("the hand changes it", () => {
    expect(algCost("F R U R' U' F'", "last-layer", "left")).not.toBe(algCost("F R U R' U' F'", "last-layer", "right"));
    expect(algCost("L' U' L U", "whole", "left")).toBe(algCost("R U R' U'", "whole", "right"));
  });

  test("none where the set has none, or for what isn't an algorithm", () => {
    expect(algCost("R U R'", "none", "right")).toBeNull();
    expect(algCost("R Q", "last-layer", "right")).toBeNull();
    expect(formatCost(null)).toBe("—");
    expect(formatCost(3)).toBe("3.0");
  });
});

describe("byCost", () => {
  const v = (alg: string, isDefault = false) => ({ alg, isDefault });

  test("the default first, then the easiest; those without a cost last, shortest first", () => {
    const list = [v("R Q R Q"), v("B B B B"), v("R U R' U'"), v("F B F B", true), v("R Q")];
    expect(byCost(list, "whole", "right").map((x) => x.alg)).toEqual(["F B F B", "R U R' U'", "B B B B", "R Q", "R Q R Q"]);
  });

  test("with none marked, the first is the default", () => {
    expect(byCost([{ alg: "F B F B" }, { alg: "R U R'" }], "whole", "right").map((x) => x.alg)).toEqual(["F B F B", "R U R'"]);
  });

  test("ties keep their order, and the list given isn't changed", () => {
    const list = [v("R U R'"), v("R U R'")];
    const sorted = byCost(list, "whole", "right");
    expect(sorted[0]).toBe(list[0]);
    expect(sorted).not.toBe(list);
  });
});

describe("the user's own weights", () => {
  test("change every cost from then on, and go back with none", () => {
    const sexy = "R U R' U'";
    const before = algCost(sexy, "whole", "right")!;
    try {
      setCostWeights({ wrist: 5 });
      expect(algCost(sexy, "whole", "right")!).toBeGreaterThan(before);
    } finally {
      setCostWeights({}); // other files' costs are the model's
    }
    expect(algCost(sexy, "whole", "right")).toBe(before);
  });

  test("only what is a weight is read from storage, and the model's own values aren't kept", () => {
    localStorage.setItem("nact_cost_weights", JSON.stringify({ wrist: 1.2, push: DEFAULT_COST_WEIGHTS.push, ring: -1, double: "2", rotation: 500, other: 3, moveBlock: 2 }));
    expect(readCostWeights()).toEqual({ wrist: 1.2 });
    // The weights that came with cubecore 0.2.4: kept where they differ from the model's (a discount of 0, a multiplier of 1).
    localStorage.setItem("nact_cost_weights", JSON.stringify({ trigger: 0, twoGen: 1, offHand: 1.5, wide: 1, back: 0 }));
    expect(readCostWeights()).toEqual({ offHand: 1.5, back: 0 });
    localStorage.setItem("nact_cost_weights", JSON.stringify({ trigger: 0.5, twoGen: 0.9 }));
    expect(readCostWeights()).toEqual({ trigger: 0.5, twoGen: 0.9 });
    localStorage.setItem("nact_cost_weights", "[1]");
    expect(readCostWeights()).toEqual({});
    localStorage.removeItem("nact_cost_weights");
  });
});
