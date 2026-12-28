import { describe, expect, it } from "bun:test";
import "../testSetup";
import { formatMove, toFaceTurns } from "@wodzik/cubecore/core";
import { collectCaseStats } from "./caseStats";
import { stagesOf, upToDate } from "./solveStages";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";
import type { SolveRecord } from "../types/solve";

// A real solve (a red cross; its OLL starts at move 75, PLL at 92) — the one of solveStages.test.ts.
const SCRAMBLE = "B L' F' L2 B L' U D F U2 L2 U' R2 L2 U' B2 U' B2 D' B2 U'";
const HELD =
  "x' y' F' l' F B' L' D' B y' D' x' y' R R' y F2 D' z F2 L L' F L2 F2 L' L F F' L' F L F' L' F' R F R' F' D F D' z F D F2 D' z F L F' L' F' L' F L F' L' F L F D F' D' F' D F' D' F D F' D' z' F2 D U' B R B' D' U F' l' F R F' x' F B R' F' R B' F R2 F R' F R F' R F' l' R' U";
const MOVES = toFaceTurns(HELD).moves.map((m, i) => ({ move: formatMove(m), relativeMs: i * 100, timestamp: i * 100, phase: "active" as const }));

const record = (overrides: Partial<SolveRecord>): SolveRecord => ({
  id: crypto.randomUUID(),
  sessionId: "s1",
  method: "CFOP",
  startMethod: "cube-move",
  stopMethod: "cube-solved",
  timerStartedAt: 0,
  firstMoveAt: 0,
  timeToFirstMoveMs: 0,
  endedAt: 1000,
  timeMs: MOVES.length * 100,
  scramble: SCRAMBLE,
  scrambleMoves: [],
  moves: MOVES,
  reducedMoves: [],
  moveCount: MOVES.length,
  tps: 0,
  cfop: [],
  roux: [],
  lbl: [],
  isDNF: false,
  ...overrides,
});

describe("the cases in your solves", () => {
  const saved = () => record({ ...stagesOf(SCRAMBLE, MOVES) });

  it("a CFOP solve: its pairs and last-layer cases, each seen once", () => {
    const { cases, solves } = collectCaseStats([saved()]);
    expect(solves).toBe(1);
    const kinds = [...cases.values()].map((c) => c.kind);
    expect(kinds).toContain("oll");
    expect(kinds).toContain("pll");
    for (const c of cases.values()) expect(c.count).toBe(1);
  });

  it("a solve given up, or of a method without algorithm stages, isn't counted", () => {
    expect(collectCaseStats([{ ...saved(), isDNF: true }]).solves).toBe(0);
    expect(collectCaseStats([{ ...saved(), method: "LBL" }]).solves).toBe(0);
  });

  it("stages as stored: a stale record without boundaries waits for the background heal, and counts once up to date", () => {
    const stale = record({ stagesVersion: STAGES_VERSION - 1 });
    expect(collectCaseStats([stale]).solves).toBe(0);
    expect(collectCaseStats([upToDate(stale)]).solves).toBe(1);
  });
});
