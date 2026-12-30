import { describe, expect, it } from "bun:test";
import { easterSunday, seasonOn, seasonShown } from "./season";

const day = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h);

describe("season", () => {
  it("goes by the date", () => {
    expect([day(12, 5, 23), day(12, 6, 0), day(12, 28, 23), day(12, 29, 0), day(12, 31), day(1, 1, 23), day(1, 2, 0), day(7, 1)].map(seasonOn)).toEqual([
      null, "christmas", "christmas", "newyear", "newyear", "newyear", null, null,
    ]);
  });
  it("Easter: by the year's Sunday, from Palm Sunday to Easter Monday", () => {
    expect([2024, 2025, 2026, 2027, 2028, 2038].map(easterSunday)).toEqual([[2, 31], [3, 20], [3, 5], [2, 28], [3, 16], [3, 25]]);
    const in2027 = (m: number, d: number, h = 12) => new Date(2027, m - 1, d, h);
    expect([in2027(3, 20, 23), in2027(3, 21, 0), in2027(3, 28), in2027(3, 29, 23), in2027(3, 30, 0), in2027(4, 20)].map(seasonOn)).toEqual([null, "easter", "easter", "easter", null, null]);
    // (Across the month's end, and the night the clocks change.)
    expect([new Date(2024, 2, 23, 12), new Date(2024, 2, 24, 0), new Date(2024, 3, 1, 23), new Date(2024, 3, 2, 0)].map(seasonOn)).toEqual([null, "easter", "easter", null]);
    expect(seasonShown("easter", day(7, 1))).toBe("easter");
  });
  it("a chosen one stays all year; off is off in season", () => {
    expect(seasonShown("christmas", day(7, 1))).toBe("christmas");
    expect(seasonShown("off", day(12, 24))).toBeNull();
    expect(seasonShown("auto", day(12, 24))).toBe("christmas");
  });
});
