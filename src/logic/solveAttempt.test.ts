import { describe, expect, it } from "bun:test";
import { INITIAL_SESSION_STATE, type SessionState } from "../types/session";
import { dnfRecordOf, scrambleReactions, solveRecordOf, type SolveContext } from "./solveAttempt";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";

// R U R' U' solves the scramble U R U' R'.
const SCRAMBLE = "U R U' R'";
const moves = ["R", "U", "R'", "U'"].map((move, i) => ({ move, timestamp: 1100 + i * 250, relativeMs: 100 + i * 250, phase: "active" as const }));

const done = (overrides: Partial<SessionState> = {}): SessionState => ({
  ...INITIAL_SESSION_STATE,
  phase: "done",
  targetNotation: SCRAMBLE,
  moveLog: moves,
  startTime: 1000,
  endTime: 3000,
  startedBy: "spacebar",
  endedBy: "cube-solved",
  ...overrides,
});

const ctx = (overrides: Partial<SolveContext> = {}): SolveContext => ({
  id: "solve-1",
  endedAt: 1_766_000_000_000,
  scramble: SCRAMBLE,
  method: "CFOP",
  sessionId: "main",
  customScramblesSessionId: "custom",
  customScramble: false,
  ...overrides,
});

describe("the solve record of a finished attempt", () => {
  it("timing, moves and stages from the attempt; context from the page", () => {
    const r = solveRecordOf(done(), ctx({ cube: "abc" }))!;
    expect(r).toMatchObject({
      id: "solve-1",
      sessionId: "main",
      method: "CFOP",
      startMethod: "spacebar",
      stopMethod: "cube-solved",
      timerStartedAt: 1000,
      firstMoveAt: 1100,
      timeToFirstMoveMs: 100,
      endedAt: 1_766_000_000_000,
      timeMs: 2000,
      scramble: SCRAMBLE,
      scrambleMoves: ["U", "R", "U'", "R'"],
      moveCount: 4,
      tps: 2,
      isDNF: false,
      cube: "abc",
      stagesVersion: STAGES_VERSION,
    });
    expect(r.moves).toEqual(moves);
    expect(r.reducedMoves).toEqual(["R", "U", "R'", "U'"]);
    expect(r.cfop.length).toBeGreaterThan(0);
  });

  it("the inspection, from the cube scrambled to the start; none after a break", () => {
    expect(solveRecordOf(done({ readyTime: 400, startTime: 1000 }), ctx())!.inspectionMs).toBe(600);
    expect("inspectionMs" in solveRecordOf(done({ readyTime: -90_000 }), ctx())!).toBe(false);
  });

  it("a pasted scramble's solve goes to the Custom Scrambles session", () => {
    expect(solveRecordOf(done(), ctx({ customScramble: true }))!.sessionId).toBe("custom");
  });

  it("which method started / stopped it falls back to the first enabled one", () => {
    const r = solveRecordOf(done({ startedBy: null, endedBy: null, config: { ...INITIAL_SESSION_STATE.config, startMethod: ["timer-device"], stopMethod: ["timer-device"] } }), ctx())!;
    expect(r.startMethod).toBe("timer-device");
    expect(r.stopMethod).toBe("timer-device");
  });

  it("no moves (stopped by the timer before turning): no first move, no TPS", () => {
    const r = solveRecordOf(done({ moveLog: [] }), ctx())!;
    expect(r.firstMoveAt).toBeNull();
    expect(r.timeToFirstMoveMs).toBeNull();
    expect(r.moveCount).toBe(0);
    expect(r.tps).toBe(0);
  });

  it("the gyro's rotations when they were counted", () => {
    const r = solveRecordOf(done(), ctx({ rotations: { startRotation: "y'", rotations: [] } }))!;
    expect(r.startRotation).toBe("y'");
    expect(r.rotations).toEqual([]);
    expect("startRotation" in solveRecordOf(done(), ctx())!).toBe(false);
  });

  it("nothing until the attempt is done and timed", () => {
    expect(solveRecordOf(done({ phase: "active" }), ctx())).toBeNull();
    expect(solveRecordOf(done({ endTime: null }), ctx())).toBeNull();
  });
});

describe("how the scramble reacts to the cube and the attempt", () => {
  const at = (phase: SessionState["phase"], extra: Partial<{ moves: number; hasTarget: boolean; useInspection: boolean }> = {}) => ({
    phase,
    moves: 0,
    hasTarget: true,
    useInspection: false,
    ...extra,
  });

  it("the cube reconnects after a disconnect wiped the attempt: start the next one", () => {
    expect(scrambleReactions("reconnected", at("idle"))).toEqual(["start-next"]);
    expect(scrambleReactions("reconnected", at("setup"))).toEqual([]);
  });

  it("a resync (Mark solved): plan the scramble again from the new state, unless solving", () => {
    expect(scrambleReactions("resync", at("setup", { moves: 5 }))).toEqual(["rearm"]);
    expect(scrambleReactions("resync", at("idle"))).toEqual(["rearm"]);
    expect(scrambleReactions("resync", at("active"))).toEqual([]);
    expect(scrambleReactions("resync", at("ready"))).toEqual([]);
  });

  it("a cube connected while a scramble waits untouched: take it from the cube's state", () => {
    expect(scrambleReactions("cube-connected", at("setup"))).toEqual(["rearm"]);
    expect(scrambleReactions("cube-connected", at("setup", { moves: 1 }))).toEqual([]);
    expect(scrambleReactions("cube-connected", at("setup", { hasTarget: false }))).toEqual([]);
    expect(scrambleReactions("cube-connected", at("idle"))).toEqual([]);
  });

  it("scrambling done: settle the official scramble, then inspection when it's on", () => {
    expect(scrambleReactions("ready", at("ready"))).toEqual(["settle"]);
    expect(scrambleReactions("ready", at("ready", { useInspection: true }))).toEqual(["settle", "inspect"]);
  });
});

describe("a solve given up (Save as DNF)", () => {
  it("is saved as a DNF with the time it ran for and the moves made", () => {
    const r = dnfRecordOf(done({ phase: "active", endTime: null, endedBy: null, moveLog: moves.slice(0, 2) }), ctx(), 5000)!;
    expect(r.isDNF).toBe(true);
    expect(r.timeMs).toBe(4000);
    expect(r.moves.map((m) => m.move)).toEqual(["R", "U"]);
  });
  it("only once the solve has started (no time yet: nothing to save)", () => {
    expect(dnfRecordOf(done({ phase: "ready", startTime: null, endTime: null }), ctx(), 5000)).toBeNull();
  });
});
