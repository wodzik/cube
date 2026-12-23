import { describe, expect, it } from "bun:test";
import { seasonOn, seasonShown } from "./season";

const day = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h);

describe("season", () => {
  it("goes by the date", () => {
    expect([day(12, 5, 23), day(12, 6, 0), day(12, 28, 23), day(12, 29, 0), day(12, 31), day(1, 1, 23), day(1, 2, 0), day(7, 1)].map(seasonOn)).toEqual([
      null, "christmas", "christmas", "newyear", "newyear", "newyear", null, null,
    ]);
  });
  it("a chosen one stays all year; off is off in season", () => {
    expect(seasonShown("christmas", day(7, 1))).toBe("christmas");
    expect(seasonShown("off", day(12, 24))).toBeNull();
    expect(seasonShown("auto", day(12, 24))).toBe("christmas");
  });
});
