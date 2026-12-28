import "../testSetup";
import { describe, expect, test } from "bun:test";
import { costRuleOf } from "./algCostRule";

describe("costRuleOf", () => {
  test("the built-in sets", () => {
    for (const id of ["oll", "pll", "coll", "zbll", "cmll", "anti-pll", "edges-of-the-last-layer"]) expect(costRuleOf(id)).toBe("last-layer");
    for (const id of ["f2l", "advanced-f2l", "vls", "winter-variation", "corners-last-slot"]) expect(costRuleOf(id)).toBe("whole");
    for (const id of ["blind-op-corners", "blind-m2"]) expect(costRuleOf(id)).toBe("none");
    // A 2x2's sets: a turn of the top at the ends is the position's, not the algorithm's.
    for (const id of ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"]) expect(costRuleOf(id)).toBe("last-layer");
  });

  test("a group that isn't there has none", () => {
    expect(costRuleOf("no-such-group")).toBe("none");
  });
});
