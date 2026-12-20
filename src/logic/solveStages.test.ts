import { describe, expect, it } from "bun:test";
import { formatMove, toFaceTurns } from "@wodzik/cubecore/core";
import { healedStages, isStale, stagesOf } from "./solveStages";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";
import { ROUX_DETAIL_VERSION } from "./stageDetection/rouxStages";
import type { SolveRecord } from "../types/solve";

// A real solve (a red cross; its OLL starts at move 75, PLL at 92).
const SCRAMBLE = "B L' F' L2 B L' U D F U2 L2 U' R2 L2 U' B2 U' B2 D' B2 U'";
const HELD =
  "x' y' F' l' F B' L' D' B y' D' x' y' R R' y F2 D' z F2 L L' F L2 F2 L' L F F' L' F L F' L' F' R F R' F' D F D' z F D F2 D' z F L F' L' F' L' F L F' L' F L F D F' D' F' D F' D' F D F' D' z' F2 D U' B R B' D' U F' l' F R F' x' F B R' F' R B' F R2 F R' F R F' R F' l' R' U";
const MOVES = toFaceTurns(HELD).moves.map((m, i) => ({ move: formatMove(m), relativeMs: i * 100, timestamp: i * 100, phase: "active" as const }));

const record = (overrides: Partial<SolveRecord>): SolveRecord => ({
  id: "x",
  sessionId: "s1",
  method: "CFOP",
  startMethod: "cube-move",
  stopMethod: "cube-solved",
  timerStartedAt: 0,
  firstMoveAt: 0,
  timeToFirstMoveMs: 0,
  endedAt: 1000,
  timeMs: 1000,
  scramble: SCRAMBLE,
  scrambleMoves: [],
  moves: MOVES,
  reducedMoves: [],
  moveCount: 0,
  tps: 0,
  cfop: [],
  roux: [],
  lbl: [],
  isDNF: false,
  ...overrides,
});

describe("a solve's stages", () => {
  it("every method's boundaries from the scramble and the moves, stamped with the current versions", () => {
    const s = stagesOf(SCRAMBLE, MOVES);
    expect(s.cfop.find((b) => b.stage === "oll")?.moveIndex).toBe(75);
    expect(s.cfop.find((b) => b.stage === "pll")?.moveIndex).toBe(92);
    expect(s.cfop.find((b) => b.stage === "cross")?.detail).toBeDefined();
    expect(s.lbl.length).toBeGreaterThan(0);
    expect(s.roux.length).toBeGreaterThan(0);
    expect(s.stagesVersion).toBe(STAGES_VERSION);
    expect(s.rouxDetailVersion).toBe(ROUX_DETAIL_VERSION);
  });

  it("no moves: no boundaries", () => {
    expect(stagesOf(SCRAMBLE, [])).toMatchObject({ cfop: [], lbl: [], roux: [] });
  });
});

describe("when a stored solve's stages are stale", () => {
  const fresh = record(stagesOf(SCRAMBLE, MOVES));

  it("a solve saved now is current", () => {
    expect(isStale(fresh)).toBe(false);
  });

  it("an older detection version", () => {
    expect(isStale({ ...fresh, stagesVersion: STAGES_VERSION - 1 })).toBe(true);
    expect(isStale({ ...fresh, stagesVersion: undefined })).toBe(true);
  });

  it("an older Roux detail encoding", () => {
    expect(isStale({ ...fresh, rouxDetailVersion: ROUX_DETAIL_VERSION - 1 })).toBe(true);
  });

  it("saved before LBL was tracked, or with a cross without its colour: by their older stamp", () => {
    expect(isStale({ ...fresh, lbl: undefined as unknown as SolveRecord["lbl"], stagesVersion: undefined })).toBe(true);
    const noColour = fresh.cfop.map((b) => (b.stage === "cross" ? { ...b, detail: undefined } : b));
    expect(isStale({ ...fresh, cfop: noColour, stagesVersion: 1 })).toBe(true);
  });

  it("current once stamped, even when the detection found no cross colour — else it's healed on every start", () => {
    const noColour = fresh.cfop.map((b) => (b.stage === "cross" ? { ...b, detail: undefined } : b));
    expect(isStale({ ...fresh, cfop: noColour })).toBe(false);
  });

  it("a solve without moves (typed in, timer only) is current once stamped, whatever its boundaries", () => {
    const typed = record({ moves: [], cfop: [{ stage: "cross", moveIndex: 3, timestampMs: 300 }], stagesVersion: STAGES_VERSION });
    expect(isStale(typed)).toBe(false);
    expect(isStale({ ...typed, stagesVersion: 1 })).toBe(true);
  });
});

describe("healing a stored solve", () => {
  it("recomputes from its moves", () => {
    const old = record({ cfop: [{ stage: "oll", moveIndex: 93, timestampMs: 9300 }], stagesVersion: 1 });
    const patch = healedStages(old);
    expect(patch.cfop?.find((b) => b.stage === "oll")?.moveIndex).toBe(75);
    expect(isStale({ ...old, ...patch })).toBe(false);
  });

  it("a solve without moves keeps its boundaries and is only stamped", () => {
    const typed = record({ moves: [], cfop: [{ stage: "cross", moveIndex: 3, timestampMs: 300 }] });
    const patch = healedStages(typed);
    expect(patch).toEqual({ stagesVersion: STAGES_VERSION });
    expect(isStale({ ...typed, ...patch })).toBe(false);
  });
});
