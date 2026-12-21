import { describe, expect, it } from "bun:test";
import { valueAxis } from "./chartAxis";

describe("valueAxis", () => {
  it("times: round second ticks, short labels", () => {
    const a = valueAxis(8_765, 17_300, true);
    expect(a.ticks).toEqual([8_000, 10_000, 12_000, 14_000, 16_000, 18_000]);
    expect(a.domain).toEqual([8_000, 18_000]);
    expect(a.ticks.map(a.label)).toEqual(["8", "10", "12", "14", "16", "18"]);
  });
  it("times over a minute: m:ss", () => {
    const a = valueAxis(850, 3_725_004, true);
    expect(a.ticks.every((t) => t % 900_000 === 0)).toBe(true);
    expect(a.label(3_600_000)).toBe("60:00");
    expect(a.label(900_000)).toBe("15:00");
  });
  it("half-second steps keep one decimal", () => {
    const a = valueAxis(12_100, 13_900, true);
    expect(a.label(12_500)).toBe("12.5");
    expect(a.label(60_500)).toBe("1:00.5");
  });
  it("one value: a band around it, not a zero-height axis", () => {
    const a = valueAxis(14_230, 14_230, true);
    expect(a.domain[0]).toBeLessThan(14_230);
    expect(a.domain[1]).toBeGreaterThan(14_230);
    expect(a.ticks.length).toBeGreaterThan(1);
  });
  it("counts: 1/2/5 steps, never below zero", () => {
    const a = valueAxis(3, 61, false);
    expect(a.ticks).toEqual([0, 20, 40, 60, 80]);
    expect(a.ticks.map(a.label)[1]).toBe("20");
    expect(valueAxis(0, 0, false).domain[0]).toBe(0);
  });
});
