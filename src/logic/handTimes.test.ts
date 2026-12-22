import { describe, expect, it } from "bun:test";
import type { SolveRecord } from "../types/solve";
import { handTimes, inspectionMsOf, stageTimingsOf, turningMs } from "./handTimes";
import { fluencyPercent } from "./stageDetection/fluency";

const at = [700, 900, 1500, 2000];
const record = (o: Partial<SolveRecord> = {}) =>
  ({ startMethod: "spacebar", stopMethod: "timer-device", isDNF: false, timeMs: 2400, moves: at.map((relativeMs) => ({ move: "R", relativeMs })), ...o }) as unknown as SolveRecord;
const boundaries = [
  { stage: "cross", moveIndex: 1, timestampMs: 900 },
  { stage: "f2l-1", moveIndex: 3, timestampMs: 2000 },
];

describe("handTimes", () => {
  it("a timer worked by hand: up to the first turn, and from the last", () => {
    expect(handTimes(record())).toEqual({ pickupMs: 700, putDownMs: 400 });
    expect(turningMs(record())).toBe(1300);
  });

  it("the cube starts and stops it: none", () => {
    expect(handTimes(record({ startMethod: "cube-move", stopMethod: "cube-solved" }))).toEqual({ pickupMs: null, putDownMs: null });
  });

  it("no turns recorded: none; given up: no put-down; clocks a little apart: never below 0", () => {
    expect(handTimes(record({ moves: [] }))).toEqual({ pickupMs: null, putDownMs: null });
    expect(handTimes(record({ isDNF: true })).putDownMs).toBeNull();
    expect(handTimes(record({ timeMs: 1990 })).putDownMs).toBe(0);
  });

  it("the first stage starts with the first turn, and everything adds up to the time", () => {
    const t = stageTimingsOf(record(), ["cross", "f2l-1"], boundaries);
    expect(t[0]).toMatchObject({ recognitionMs: 0, executionMs: 200, totalMs: 200 });
    expect(t[1]).toMatchObject({ recognitionMs: 600, executionMs: 500, totalMs: 1100 });
    expect(700 + 200 + 1100 + 400).toBe(2400);
    expect(fluencyPercent(t, turningMs(record()))).toBe(54);
  });

  it("given up: the wait before saving isn't turning", () => {
    expect(turningMs(record({ isDNF: true, timeMs: 40_000 }))).toBe(1300);
  });

  it("a stage done before the first turn takes no time, and the next one still starts after the pickup", () => {
    const t = stageTimingsOf(record(), ["cross", "f2l-1"], [{ stage: "cross", moveIndex: -1, timestampMs: 0 }, boundaries[1]]);
    expect(t[0].totalMs).toBe(0);
    expect(t[1]).toMatchObject({ recognitionMs: 0, totalMs: 1300 });
  });

  it("the inspection: up to a minute; longer is a break", () => {
    expect(inspectionMsOf(1000, 12_200.4)).toBe(11_200);
    expect(inspectionMsOf(1000, 61_001)).toBeUndefined();
    expect(inspectionMsOf(null, 5)).toBeUndefined();
  });
});
