import { describe, it, expect } from "bun:test";
import { ao5, attemptsForSource, best, computeVariantStatsForSource, formatShortDate, formatTimeMs, mean, seriesTimeMs } from "./statistics";
import type { AlgorithmAttempt } from "../types/algorithm";

describe("attemptsForSource / computeVariantStatsForSource", () => {
  it("keeps Training and Attack attempts of the same variant separate", () => {
    const attempts: AlgorithmAttempt[] = [
      { time: 5, hadErrors: false, source: "training" },
      { time: 3, hadErrors: false, source: "attack" },
      { time: 4, hadErrors: false, source: "training" },
      { time: 2, hadErrors: false, source: "attack" },
    ];

    const training = computeVariantStatsForSource(attempts, "training");
    expect(training.count).toBe(2);
    expect(training.bestTime).toBe(4);
    expect(training.mean).toBe(4.5);

    const attack = computeVariantStatsForSource(attempts, "attack");
    expect(attack.count).toBe(2);
    expect(attack.bestTime).toBe(2);
    expect(attack.mean).toBe(2.5);
  });

  it("treats attempts recorded before `source` existed as training", () => {
    const attempts: AlgorithmAttempt[] = [{ time: 9, hadErrors: false }];
    expect(attemptsForSource(attempts, "training")).toHaveLength(1);
    expect(attemptsForSource(attempts, "attack")).toHaveLength(0);
  });

  it("a case never attempted in a given mode has count 0 and all-null stats", () => {
    const attempts: AlgorithmAttempt[] = [{ time: 5, hadErrors: false, source: "training" }];
    const attack = computeVariantStatsForSource(attempts, "attack");
    expect(attack.count).toBe(0);
    expect(attack.bestTime).toBeNull();
    expect(attack.mean).toBeNull();
    expect(attack.ao5).toBeNull();
  });
});

describe("formatShortDate", () => {
  const now = new Date(2026, 11, 21).getTime();
  it("this year: no year", () => {
    expect(formatShortDate(new Date(2026, 0, 2).getTime(), now)).not.toMatch(/2026/);
  });
  it("an earlier year: with the year", () => {
    expect(formatShortDate(new Date(2025, 0, 2).getTime(), now)).toMatch(/2025/);
  });
});

describe("DNF (a solve given up: its time is Infinity in a series)", () => {
  it("one DNF in an Ao5 is the trimmed worst; two make the average a DNF", () => {
    expect(ao5([10, 11, 12, 13, Infinity])).toBe(12);
    expect(ao5([10, 11, 12, Infinity, Infinity])).toBe(Infinity);
  });
  it("best and mean go over the finished solves only", () => {
    expect(best([12, Infinity, 10])).toBe(10);
    expect(best([Infinity])).toBeNull();
    expect(mean([10, Infinity, 20])).toBe(15);
    expect(mean([Infinity])).toBeNull();
  });
  it("a DNF time reads DNF", () => {
    expect(formatTimeMs(Infinity)).toBe("DNF");
    expect(seriesTimeMs({ timeMs: 12_345, isDNF: true })).toBe(Infinity);
    expect(seriesTimeMs({ timeMs: 12_345, isDNF: false })).toBe(12_345);
  });
});
