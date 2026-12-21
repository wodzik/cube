import { describe, expect, it } from "bun:test";
import { countdownAt } from "./useCountdown";

describe("countdownAt", () => {
  it("whole seconds left, rounded up, and when that changes", () => {
    expect(countdownAt(1000, 15, 1000)).toEqual({ left: 15, changesInMs: 1000 });
    expect(countdownAt(1000, 15, 1800)).toEqual({ left: 15, changesInMs: 200 });
    expect(countdownAt(1000, 15, 2000)).toEqual({ left: 14, changesInMs: 1000 });
  });
  it("reaches 0 at the end, then counts overtime down", () => {
    expect(countdownAt(0, 15, 15_000).left).toBe(0);
    expect(countdownAt(0, 15, 14_999).left).toBe(1);
    expect(countdownAt(0, 15, 16_500).left).toBe(-1);
  });
  it("crosses each WCA threshold (8, 7, 3, 0) exactly when the exact time does", () => {
    for (const k of [8, 7, 3, 0]) {
      const at = 15_000 - k * 1000;
      expect(countdownAt(0, 15, at - 1).left).toBeGreaterThan(k);
      expect(countdownAt(0, 15, at).left).toBeLessThanOrEqual(k);
    }
  });
});
