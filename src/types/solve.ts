/**
 * Data model for a completed speed solve — see plan.md §7.1.
 * Designed so CFOP and Roux progress are stored side by side, independently
 * (never one overwriting the other), and so display move-counting
 * (reducedMoves) is clearly separate from sequence-tracking reduction.
 */

import type { InputMethod, MoveRecord, StartMethod, StopMethod } from "./session";
import type { StageBoundary } from "../logic/stageDetection/types";
import type { Puzzle } from "../logic/puzzle";

export type SolveMethod = "CFOP" | "Roux" | "LBL" | "unknown";

export interface SolveRecord {
  id: string;
  sessionId: string;
  /** Which smart cube (services/cubeRegistry short id), when one was connected. */
  cube?: string;
  /** The puzzle solved (GLOSSARY: Puzzle). Unset: a 3x3. A 2x2 has no method and no stages. */
  puzzle?: Puzzle;

  // Context
  method: SolveMethod;
  startMethod: StartMethod;
  stopMethod: StopMethod;

  // Timing
  timerStartedAt: number;
  firstMoveAt: number | null;
  /** firstMoveAt - timerStartedAt — reaction/pick-up time. */
  timeToFirstMoveMs: number | null;
  /** The inspection: scrambled → timer started (logic/handTimes). Unset: not recorded (older solves), or a break longer than an inspection. */
  inspectionMs?: number;
  endedAt: number;
  timeMs: number;

  // Scramble — starting state
  scramble: string;
  scrambleMoves: string[];

  // Moves
  /** Full raw log, one entry per physical quarter-turn, timestamped. */
  moves: MoveRecord[];
  /** Via collapseIdenticalMoves — for display + counting (R,R -> R2; R,R' stays separate). */
  reducedMoves: string[];
  moveCount: number;
  tps: number;

  // Method tracking — all three always present, independent (see logic/stageDetection).
  cfop: StageBoundary[];
  roux: StageBoundary[];
  lbl: StageBoundary[];
  /** Which version of rouxStageDetector's stageDetail encoding `roux` was computed with — see ROUX_DETAIL_VERSION (rouxStages.ts) and SolveAnalysis's self-heal effect. Missing on any record older than this field itself. */
  rouxDetailVersion?: number;
  /** Which version of the CFOP / LBL detection `cfop` / `lbl` were computed with — see STAGES_VERSION (lastLayerShared.ts). Missing: older than 2. */
  stagesVersion?: number;

  isDNF: boolean;

  // Cube rotations (gyroscope, when counting them is on — logic/solveRotations).
  /** How the cube was held at the start, as a rotation from white top / green front ("" = held so, "y'" = orange in front). Unset: not recorded. */
  startRotation?: string;
  /** How it was held through most of the scramble, by the gyro — really white top / green front, whatever the gyro says ("" = it says so too). Only tells F2L slots apart (ADR 11). Unset: not recorded. */
  scrambleGrip?: string;
  /** Rotations during the solve (moves stay the physical faces). */
  rotations?: RotationRecord[];
}

/** A cube rotation during a solve. */
export interface RotationRecord {
  /** How many raw moves (record.moves) came before it. */
  after: number;
  /** Ms after the timer started. */
  t: number;
  /** "x", "y'", "z2", or two: "x y". */
  move: string;
}

/**
 * How much of the solve a session's attempts start from. "scratch" is a
 * normal full scramble; the rest are for practicing a specific end segment
 * (e.g. "f2l" = manually set up a solved F2L, then time OLL -> PLL) — see
 * ActionType.MANUAL_SETUP_DONE, the mechanism that lets a hand-set-up
 * partial state become the attempt's frozen "scramble".
 */
export type StartingStage = "scratch" | "cross" | "f2l" | "oll" | "pll";

/** User-created speed solve session — each carries its own input method, starting stage, solving method, and inspection rule. */
export interface StoredSession {
  id: string;
  name: string;
  /** The puzzle its solves are of (GLOSSARY: Puzzle). Unset: a 3x3. A 2x2's starting stage and method don't apply. */
  puzzle?: Puzzle;
  /** "wca" = official 15s countdown; "custom" = countdown of customInspectionSeconds; "unlimited" = no countdown, inspect freely. */
  inspectionMode: "wca" | "custom" | "unlimited";
  /** Countdown length for inspectionMode "custom" — ignored by the other modes. */
  customInspectionSeconds: number;
  inputMethod: InputMethod;
  startingStage: StartingStage;
  /**
   * Which StageDetector drives the live progress bar and gets recorded as
   * record.method — chosen by the user here rather than auto-detected.
   * Real auto-detection (or a "detected X, but this session is set to Y —
   * switch?" suggestion) is future work; see
   * logic/stageDetection/methodResolvers.ts's doc comment for how it would
   * plug in without touching this field's meaning.
   */
  solveMethod: Exclude<SolveMethod, "unknown">;
  /**
   * Hides solve times everywhere this session is displayed (timer, last-solve
   * result, history table, analysis) and shows move count in their place.
   * Purely a display setting — timing is still recorded on every SolveRecord
   * regardless, so turning this off later doesn't lose anything.
   */
  moveCountOnly: boolean;
}
