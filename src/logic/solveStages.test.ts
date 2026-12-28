import { describe, expect, it } from "bun:test";
import { formatMove, toFaceTurns } from "@wodzik/cubecore/core";
import { healedStages, isStale, solveStagesOf, stagesOf, upToDate } from "./solveStages";
import { cfopStageDetector } from "./stageDetection/cfopStages";
import { lblStageDetector } from "./stageDetection/lblStages";
import { rouxStageDetector } from "./stageDetection/rouxStages";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";
import { ROUX_DETAIL_VERSION } from "./stageDetection/rouxStages";
import "../testSetup";
import { stageTimingsOf, turningMs } from "./handTimes";
import { fluencyPercent, recordFluency } from "./stageDetection/fluency";
import { solveCases } from "./solveCases";
import { insightSolves } from "./insights";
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

describe("reading a solve's stages", () => {
  const saved = record({ ...stagesOf(SCRAMBLE, MOVES) });

  it("its own method's: the stage ids, the boundaries as stored, and their timings", () => {
    const s = solveStagesOf(saved);
    expect(s.stages).toEqual(cfopStageDetector.stages);
    expect(s.boundaries).toBe(saved.cfop);
    expect(s.timings.map((t) => t.stage)).toEqual(cfopStageDetector.stages.filter((id) => saved.cfop.some((b) => b.stage === id)));
    expect(s.timings).toEqual(stageTimingsOf(saved, cfopStageDetector.stages, saved.cfop));
    expect(s.timings.find((t) => t.stage === "oll")!.moveCount).toBeGreaterThan(0);
    // Timed once, however often asked.
    expect(s.timings).toBe(s.timings);
  });

  it("another method's, when asked: a solve is tracked under each", () => {
    expect(solveStagesOf(saved, "Roux").boundaries).toBe(saved.roux);
    expect(solveStagesOf(saved, "Roux").stages).toEqual(rouxStageDetector.stages);
    expect(solveStagesOf(saved, "LBL").boundaries).toBe(saved.lbl);
    expect(solveStagesOf(saved, "LBL").stages).toEqual(lblStageDetector.stages);
  });

  it("a method without stages of its own reads as CFOP", () => {
    const s = solveStagesOf({ ...saved, method: "unknown" });
    expect(s.stages).toEqual(cfopStageDetector.stages);
    expect(s.boundaries).toBe(saved.cfop);
  });

  it("a record from before a method was tracked: no boundaries, no timed stage", () => {
    const old = { ...saved, lbl: undefined } as unknown as SolveRecord;
    const s = solveStagesOf(old, "LBL");
    expect(s.boundaries).toEqual([]);
    expect(s.timings.map((t) => t.moveCount)).toEqual(lblStageDetector.stages.map(() => 0));
  });

  it("as stored: a stale record's stages are read as they are, until it is brought up to date", () => {
    const stale = record({ cfop: [], stagesVersion: STAGES_VERSION - 1 });
    expect(solveStagesOf(stale).boundaries).toEqual([]);
    const now = upToDate(stale);
    expect(now).not.toBe(stale);
    expect(isStale(now)).toBe(false);
    expect(solveStagesOf(now).boundaries).toEqual(saved.cfop);
    // The stored record is left as it was.
    expect(stale.cfop).toEqual([]);
  });

  it("a current record is itself, up to date", () => {
    expect(upToDate(saved)).toBe(saved);
  });
});

describe("readers of a solve's stages, for a method other than CFOP", () => {
  const stages = stagesOf(SCRAMBLE, MOVES);

  it("fluency is of the solve's own method's stages", () => {
    const seen = new Set<string>();
    for (const [method, detector, field] of [["CFOP", cfopStageDetector, "cfop"], ["Roux", rouxStageDetector, "roux"], ["LBL", lblStageDetector, "lbl"]] as const) {
      const r = record({ ...stages, method });
      const timings = stageTimingsOf(r, detector.stages, stages[field]);
      expect(recordFluency(r)).toBe(fluencyPercent(timings, turningMs(r)));
      seen.add(JSON.stringify(timings.map((t) => t.recognitionMs)));
    }
    // (The three methods' stages aren't timed alike here: read at the wrong one, the numbers would differ.)
    expect(seen.size).toBe(3);
  });

  it("a Roux solve's cases are read at its Roux stages when none are given", () => {
    const given = solveCases(record({ ...stages, id: "given", method: "Roux" }), "Roux", stages.roux);
    expect(solveCases(record({ ...stages, id: "own", method: "Roux" }), "Roux")).toEqual(given);
    expect(solveCases(record({ ...stages, id: "at-cfop", method: "Roux" }), "Roux", stages.cfop)).not.toEqual(given);
  });

  it("Insights times a Roux solve by its Roux stages", () => {
    // (Where each stage ended is made up: only that they are the Roux ones matters here.)
    const roux = [["fb", 20], ["sb", 45], ["cmll", 70], ["lse", MOVES.length - 1]].map(([stage, moveIndex]) => ({ stage, moveIndex, timestampMs: (moveIndex as number) * 100 })) as SolveRecord["roux"];
    const r = record({ ...stages, cfop: [], roux, method: "Roux" });
    const found = insightSolves([r], [], "Roux");
    expect(found).toHaveLength(1);
    expect([...found[0].timings.values()]).toEqual(stageTimingsOf(r, rouxStageDetector.stages, roux));
    expect(insightSolves([record({ ...stages })], [], "CFOP")).toHaveLength(1);
  });
});
