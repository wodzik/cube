import { describe, expect, it } from "bun:test";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import type { StageCase } from "../logic/solveCases";
import type { DisplayItem } from "../logic/solveRotations";
import { freeingMoves } from "./SolveSteps";

const timing = { stage: "f2l-2", startMoveIndex: 10 } as StageTiming;
const item = (first: number, last = first, rotation = false): DisplayItem => ({ move: "R", rotation, first, last, t: 0 });
const pair = (after?: number) => ({ kind: "f2l", name: "F2L 5", after }) as StageCase;

describe("freeingMoves", () => {
  it("counts the shown moves made before the case came up, a double turn once", () => {
    // Raw turns 10–13 freed the piece: R, U2 (two turns), R' — three moves on the row.
    const items = [item(10), item(11, 12), item(13), item(14), item(15)];
    expect(freeingMoves(timing, items, pair(4), 5)).toBe(3);
  });

  it("a rotation among them is no move", () => {
    const items = [item(10), { ...item(11, 10, true), after: 11 }, item(11), item(12)];
    expect(freeingMoves(timing, items, pair(2), 3)).toBe(2);
  });

  it("nothing apart without a case after, or when the row counts other than the moves shown", () => {
    const items = [item(10), item(11), item(12)];
    expect(freeingMoves(timing, items, pair(), 3)).toBe(0);
    expect(freeingMoves(timing, items, pair(1), 2)).toBe(0);
    expect(freeingMoves(timing, items, pair(3), 3)).toBe(0);
  });
});
