import { describe, expect, test } from "bun:test";
import { stepVerdict } from "./stepVerdict";

describe("stepVerdict", () => {
  test("optimal at the shortest, or under it", () => {
    expect(stepVerdict(0, 6)).toBe("optimal");
    expect(stepVerdict(-1, 6)).toBe("optimal");
  });

  test("over up to three more, whatever the step", () => {
    for (const optimal of [1, 5, 8, 14]) for (const over of [1, 2, 3]) expect(stepVerdict(over, optimal)).toBe("over");
  });

  test("far over from four more on a short step, from half as many again on a long one", () => {
    expect(stepVerdict(4, 5)).toBe("far-over");
    expect(stepVerdict(4, 8)).toBe("far-over");
    expect(stepVerdict(4, 9)).toBe("over");
    expect(stepVerdict(5, 9)).toBe("far-over");
    expect(stepVerdict(6, 14)).toBe("over");
    expect(stepVerdict(7, 14)).toBe("far-over");
  });

  test("a step solved by a method is far over later", () => {
    expect(stepVerdict(5, 7, "f2l")).toBe("over");
    expect(stepVerdict(6, 7, "f2l")).toBe("far-over");
    expect(stepVerdict(8, 12, "f2l")).toBe("over");
    expect(stepVerdict(9, 12, "f2l")).toBe("far-over");
    // A 2x2 by layer and last layer: about twenty turns is the method, not a detour.
    expect(stepVerdict(14, 6, "2x2-solve")).toBe("far-over");
    expect(stepVerdict(11, 6, "2x2-solve")).toBe("over");
    expect(stepVerdict(15, 9, "2x2-solve")).toBe("over");
    expect(stepVerdict(18, 9, "2x2-solve")).toBe("far-over");
    expect(stepVerdict(4, 7, "cross")).toBe("far-over");
  });
});
