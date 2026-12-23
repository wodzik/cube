import { describe, expect, it } from "bun:test";
import { type ChartMetric, chartExtent, chartPoints, indexTicks } from "./chartSeries";
import { ao100, ao12, ao5, seriesMoves } from "./statistics";

const ALL: Record<ChartMetric, boolean> = { single: true, ao5: true, ao12: true, ao100: true, best: true };
const series = Array.from({ length: 150 }, (_, i) => 12_000 + ((i * 7919) % 3000));

describe("chartPoints", () => {
  it("the last ones, numbered and averaged as in the whole series", () => {
    const points = chartPoints(series, 25);
    expect(points.map((p) => p.index)).toEqual(Array.from({ length: 25 }, (_, i) => 126 + i));
    for (const p of points) {
      const until = series.slice(0, p.index);
      expect([p.ao5, p.ao12, p.ao100]).toEqual([ao5(until)!, ao12(until)!, ao100(until)!]);
      expect(p.best).toBe(Math.min(...until));
    }
    expect(chartPoints(series, "all")).toHaveLength(150);
    expect(chartPoints(series.slice(0, 10), 25)).toHaveLength(10);
  });
  it("a new best: beats one before it, drawn or not; the first solve isn't one", () => {
    expect(chartPoints([10, 12, 9, 9, 8], "all").map((p) => p.newBest)).toEqual([false, false, true, false, true]);
  });
  it("a DNF has no point and no best of its own", () => {
    const points = chartPoints([Infinity, 10, Infinity, 9], "all");
    expect(points.map((p) => p.single)).toEqual([undefined, 10, undefined, 9]);
    expect(points.map((p) => p.best)).toEqual([undefined, 10, 10, 9]);
    expect(points.map((p) => p.newBest)).toEqual([false, false, false, true]);
  });
});

describe("chartExtent", () => {
  const usual = [12, 13, 14, 15, 13, 14, 12, 15, 14, 13];
  it("one very slow solve doesn't press the others flat", () => {
    expect(chartExtent(chartPoints([...usual, 60], "all"), { ...ALL, ao5: false, ao12: false })).toEqual({ min: 12, max: 15 });
    expect(chartExtent(chartPoints([12, 13, 60], "all"), ALL)).toEqual({ min: 12, max: 60 }); // too few to tell
  });
  it("a far better best from before the solves drawn is left out, one among them isn't", () => {
    const before = chartPoints([2, ...Array.from({ length: 3 }, () => usual).flat()], 25);
    expect(chartExtent(before, ALL)!.min).toBe(12);
    expect(chartExtent(chartPoints([...usual, 2], "all"), ALL)!.min).toBe(2);
  });
  it("only what's switched on; nothing: null", () => {
    expect(chartExtent(chartPoints(usual, "all"), { ...ALL, single: false, best: false })!.min).toBeGreaterThan(12);
    expect(chartExtent(chartPoints([Infinity], "all"), ALL)).toBeNull();
  });
});

it("indexTicks: round numbers within the range", () => {
  expect(indexTicks(301, 400)).toEqual([320, 340, 360, 380, 400]);
  expect(indexTicks(1, 4)).toEqual([1, 2, 3, 4]);
  expect(indexTicks(1, 1)).toEqual([1]);
});

it("moves: a DNF or a solve without recorded moves is no new best", () => {
  const solves = [{ moveCount: 60, isDNF: false }, { moveCount: 12, isDNF: true }, { moveCount: 0, isDNF: false }, { moveCount: 58, isDNF: false }];
  expect(chartPoints(solves.map(seriesMoves), "all").map((p) => p.newBest)).toEqual([false, false, false, true]);
});
