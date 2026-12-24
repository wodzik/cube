/**
 * A solve attempt in Solve mode, outside React: the SolveRecord a finished
 * attempt becomes, and how the scramble reacts to what the cube and the
 * attempt do (reconnect, resync, a cube connected, scrambling done).
 * SolvePage wires these to its state and effects.
 */

import type { RotationRecord, SolveMethod, SolveRecord } from "../types/solve";
import type { Phase, SessionState } from "../types/session";
import { selectMoveCount, selectSolveTimeMs, selectTPS } from "../state/sessionSelectors";
import { inspectionMsOf } from "./handTimes";
import { collapseIdenticalMoves } from "./moveReduction";
import { stagesOf } from "./solveStages";
import type { Puzzle } from "./puzzle";

/** What the attempt state doesn't know: from the page, the session and the cube. */
export interface SolveContext {
  id: string;
  /** A date (Date.now()) — the attempt's timestamps are the page clock. */
  endedAt: number;
  /** The scramble solved from: the official one, or the target when there's none. */
  scramble: string;
  /** The session's configured method (not detected). */
  method: SolveMethod;
  /** The puzzle solved; unset: a 3x3. */
  puzzle?: Puzzle;
  sessionId: string;
  customScramblesSessionId: string;
  /** A pasted / reused scramble: the solve goes to the Custom Scrambles session. */
  customScramble: boolean;
  /** Which smart cube (cubeRegistry short id), when one was connected. */
  cube?: string;
  /** The gyro's rotations during the solve, when they were counted. */
  rotations?: { startRotation?: string; scrambleGrip?: string; rotations?: RotationRecord[] } | null;
}

/** The record a done attempt is saved as; null until the attempt is done and timed. */
export function solveRecordOf(state: SessionState, ctx: SolveContext): SolveRecord | null {
  const timeMs = selectSolveTimeMs(state);
  if (state.phase !== "done" || timeMs === null || state.startTime === null) return null;
  const first = state.moveLog[0];
  const record: SolveRecord = {
    id: ctx.id,
    sessionId: ctx.customScramble ? ctx.customScramblesSessionId : ctx.sessionId,
    method: ctx.method,
    // Which of the enabled methods started / stopped THIS attempt (the reducer sets them).
    startMethod: state.startedBy ?? state.config.startMethod[0] ?? "cube-move",
    stopMethod: state.endedBy ?? state.config.stopMethod[0] ?? "cube-solved",
    timerStartedAt: state.startTime,
    firstMoveAt: first?.timestamp ?? null,
    timeToFirstMoveMs: first ? first.timestamp - state.startTime : null,
    endedAt: ctx.endedAt,
    timeMs,
    scramble: ctx.scramble,
    scrambleMoves: ctx.scramble.trim().split(/\s+/).filter(Boolean),
    moves: state.moveLog,
    reducedMoves: collapseIdenticalMoves(state.moveLog.map((m) => m.move)),
    moveCount: selectMoveCount(state),
    tps: selectTPS(state) ?? 0,
    // Every method's stages from the exact moves saved — not the live view,
    // which tracks only the session's method and once lagged a render behind
    // a fast trailing AUF, dropping the last stage.
    // (A 2x2 has none of the 3x3 methods' stages.)
    ...(ctx.puzzle === "2x2" ? { puzzle: ctx.puzzle, cfop: [], roux: [], lbl: [] } : stagesOf(ctx.scramble, state.moveLog)),
    isDNF: false,
    cube: ctx.cube,
  };
  const inspectionMs = inspectionMsOf(state.readyTime, state.startTime);
  if (inspectionMs !== undefined) record.inspectionMs = inspectionMs;
  if (ctx.rotations) Object.assign(record, ctx.rotations);
  return record;
}

/**
 * The record of a solve given up (Save as DNF): a DNF with the time it ran for until `now` and
 * the moves made. Null before the solve started (no time: there's nothing to save).
 */
export function dnfRecordOf(state: SessionState, ctx: SolveContext, now: number): SolveRecord | null {
  if (state.phase !== "active" || state.startTime === null) return null;
  const record = solveRecordOf({ ...state, phase: "done", endTime: now }, ctx);
  return record && { ...record, isDNF: true };
}

/** Something that happened which may change the scramble. */
export type ScrambleEvent =
  /** The cube came back after a disconnect (which reset the attempt to idle). */
  | "reconnected"
  /** The cube's state changed other than by a move: Mark solved, the state reported after connecting. */
  | "resync"
  /** A cube connection started (a new one, or the first). */
  | "cube-connected"
  /** The scramble was completed (phase ready). */
  | "ready";

export type ScrambleReaction =
  /** Start the next attempt (a new scramble). */
  | "start-next"
  /** Plan the same scramble again from the cube's current state. */
  | "rearm"
  /** Find the official scramble for the state the cube is in. */
  | "settle"
  /** Start WCA inspection. */
  | "inspect";

export interface AttemptSnapshot {
  phase: Phase;
  /** Moves in the attempt's log (scrambling moves during setup). */
  moves: number;
  hasTarget: boolean;
  useInspection: boolean;
}

export function scrambleReactions(event: ScrambleEvent, at: AttemptSnapshot): ScrambleReaction[] {
  switch (event) {
    case "reconnected":
      // Only when nothing else claimed idle in the meantime.
      return at.phase === "idle" ? ["start-next"] : [];
    case "resync":
      return at.phase === "setup" || at.phase === "idle" ? ["rearm"] : [];
    case "cube-connected":
      // The waiting scramble was set up for a solved cube.
      return at.phase === "setup" && at.moves === 0 && at.hasTarget ? ["rearm"] : [];
    case "ready":
      return at.useInspection ? ["settle", "inspect"] : ["settle"];
  }
}
