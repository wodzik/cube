/**
 * Insights (GLOSSARY): the average **stage split** of your latest full solves
 * with one method, against **goal splits**, the one thing to work on, and the
 * average turning speed along the solve. PURE FUNCTIONS.
 *
 * Solves timed from the first turn to the last: the hand times are apart.
 */

import type { SolveRecord, StoredSession } from "../types/solve";
import type { TrainerType } from "../types/trainer";
import type { StageTiming } from "./stageDetection/stageTiming";
import { handTimes } from "./handTimes";
import { solveStagesOf } from "./solveStages";
import { solveEndedAt } from "../services/solveStore";
import { isShortLayerSet } from "./pocketSets";
import { type PocketStepSet, pocketSetLabel, pocketSolveSteps } from "./pocketSolveSteps";
import { type Puzzle, puzzleOf } from "./puzzle";

/**
 * A 3x3's method; a 2x2's way of going, told from the solve's steps (no
 * method is kept with a 2x2 solve): Ortega — a side, the top one colour,
 * the corners home — or One look — a side, the rest by one algorithm.
 */
export type InsightMethod = "CFOP" | "Roux" | "Ortega" | "One look";
export const INSIGHT_METHODS: readonly InsightMethod[] = ["CFOP", "Roux"];
export const POCKET_INSIGHT_METHODS: readonly InsightMethod[] = ["Ortega", "One look"];
export const insightMethods = (puzzle: Puzzle): readonly InsightMethod[] => (puzzle === "2x2" ? POCKET_INSIGHT_METHODS : INSIGHT_METHODS);
const isPocket = (method: InsightMethod): boolean => POCKET_INSIGHT_METHODS.includes(method);

/** The latest solves looked at, and how many it takes to say anything. */
export const INSIGHT_SOLVES = 50;
export const MIN_INSIGHT_SOLVES = 12;
/** An automatic goal: this much of your average. */
const AUTO_GOAL = 0.9;
/** A stage this far over is worth a word; under it the split is balanced. */
const NOTABLE = 0.1;

export interface SplitStage {
  id: string;
  label: string;
  /** Its parts, each a list of the method's stages timed as one (the F2L pairs; PLL with its AUF). */
  parts: readonly (readonly string[])[];
  /** Its usual share of a solve (examples given by solvers, not a rule). */
  share: number;
  /** Where to practise it: a trainer, or the weakest cases of an algorithm set. */
  train: { trainer: TrainerType } | { weakest: "oll" | "pll" | "cmll" | PocketStepSet };
  /** The set's name, where it isn't the stage's ("Weakest CLL cases" for The rest). */
  trainLabel?: string;
}

export const SPLIT_STAGES: Record<InsightMethod, readonly SplitStage[]> = {
  CFOP: [
    { id: "cross", label: "Cross", parts: [["cross"]], share: 0.12, train: { trainer: "cross" } },
    { id: "f2l", label: "F2L", parts: [["f2l-1"], ["f2l-2"], ["f2l-3"], ["f2l-4"]], share: 0.52, train: { trainer: "f2l" } },
    { id: "oll", label: "OLL", parts: [["oll"]], share: 0.17, train: { weakest: "oll" } },
    { id: "pll", label: "PLL", parts: [["pll", "auf"]], share: 0.19, train: { weakest: "pll" } },
  ],
  Roux: [
    { id: "fb", label: "FB", parts: [["fb"]], share: 0.2, train: { trainer: "fb" } },
    { id: "sb", label: "SB", parts: [["sb"]], share: 0.3, train: { trainer: "ss" } },
    { id: "cmll", label: "CMLL", parts: [["cmll"]], share: 0.2, train: { weakest: "cmll" } },
    { id: "lse", label: "LSE", parts: [["lse"]], share: 0.3, train: { trainer: "lse" } },
  ],
  // (A 2x2's shares are a first guess, not solvers' figures: the goal can be typed over.)
  Ortega: [
    { id: "side", label: "First side", parts: [["side"]], share: 0.3, train: { trainer: "2x2-face" } },
    { id: "orient", label: "OLL", parts: [["orient"]], share: 0.3, train: { weakest: "2x2-ortega-oll" } },
    { id: "permute", label: "PBL", parts: [["permute"]], share: 0.4, train: { weakest: "2x2-ortega-pbl" } },
  ],
  "One look": [
    { id: "side", label: "First side", parts: [["side"]], share: 0.4, train: { trainer: "2x2-layer" } },
    { id: "last", label: "The rest", parts: [["last"]], share: 0.6, train: { weakest: "2x2-cll" }, trainLabel: "CLL" },
  ],
};

// ─── the solves ───

export interface InsightSolve {
  record: SolveRecord;
  timings: ReadonlyMap<string, StageTiming>;
}

/** The solve with its stages (as stored: outdated ones are brought up to date in the background, services/stageHeal) timed; null: not a full solve of the method. */
function fullSolve(record: SolveRecord, method: InsightMethod): InsightSolve | null {
  if (record.isDNF || record.method !== method || record.moves.length === 0) return null;
  const staged = solveStagesOf(record, method);
  const { stages } = staged;
  const done = new Map(staged.boundaries.map((b) => [b.stage, b]));
  // Its first stage was there before a turn was made: it started partway.
  if ((done.get(stages[0])?.moveIndex ?? -1) < 0) return null;
  if (stages.some((s) => s !== "auf" && !done.has(s))) return null;
  return { record, timings: new Map(staged.timings.map((t) => [t.stage, t])) };
}

/** The latest 2x2 solves looked through for a way of going: enough to find 50 of one, and no walk through years of them. */
const POCKET_LOOKED_AT = 400;

/**
 * The way a 2x2 solve went, by its steps: Ortega's (the top one colour,
 * then the corners home), one look (the rest by one algorithm that Ortega's
 * OLL alone wouldn't do) — or either, where a skip makes them the same
 * moves: Ortega with its OLL or its PBL skipped is one look at a PBL or at
 * an OLL's position, and one turn left is both. null: no solve to split.
 */
type PocketWay = "Ortega" | "One look" | "either" | null;
function pocketWay(record: SolveRecord): PocketWay {
  if (record.isDNF || puzzleOf(record) !== "2x2" || record.moves.length === 0) return null;
  const told = pocketSolveSteps(record);
  if (!told?.solved) return null;
  const step = (id: string) => told.steps.find((s) => s.id === id && s.to > s.from);
  const last = step("last");
  if (last) return last.alsoOrient || (!last.case && last.moves <= 1) ? "either" : "One look";
  if (!step("permute")) return null;
  return step("orient") ? "Ortega" : "either";
}

/** The way most of the latest of these solves (newest first) went, of those that say: where the ones that could be either belong. The latest only: a solver changes way. */
function usualWay(records: readonly SolveRecord[]): InsightMethod {
  let ortega = 0;
  let oneLook = 0;
  for (const r of records) {
    const way = pocketWay(r);
    if (way === "Ortega") ortega++;
    else if (way === "One look") oneLook++;
    if (ortega + oneLook === INSIGHT_SOLVES) break;
  }
  return ortega > oneLook ? "Ortega" : "One look";
}

/**
 * A 2x2 solve with its steps timed as stages; null: not finished, or gone the
 * other way (`usual`: the way one that could be either is taken as). As a
 * 3x3's, from the first turn: the time before it is the hand's, and a step
 * that was there already takes none.
 */
function pocketSolve(record: SolveRecord, method: InsightMethod, usual: InsightMethod): InsightSolve | null {
  const way = pocketWay(record);
  if (way === null || (way === "either" ? usual : way) !== method) return null;
  const told = pocketSolveSteps(record)!;
  const at = (i: number) => record.moves[i]!.relativeMs;
  const timings = new Map<string, StageTiming>();
  for (const s of told.steps) {
    if (s.to <= s.from) continue;
    // A step read the other way: Ortega's OLL with the PBL skipped, its PBL with the OLL skipped — or one look's rest.
    const stage = s.id === "side" ? "side" : method === "One look" ? "last" : s.id === "last" ? (s.alsoOrient ? "orient" : "permute") : s.id;
    const began = Math.max(at(0), s.from > 0 ? at(s.from - 1) : 0);
    const first = Math.max(began, at(s.from));
    const end = Math.max(first, at(s.to - 1));
    timings.set(stage, { stage, moveCount: s.moves, moves: [], recognitionMs: first - began, executionMs: end - first, totalMs: end - began, startMoveIndex: s.from, endMoveIndex: s.to - 1 });
  }
  return { record, timings };
}

/** The set whose cases The rest was, most often, in these solves: where to practise it. */
export function pocketRestSet(solves: readonly InsightSolve[]): PocketStepSet {
  const seen = new Map<PocketStepSet, number>();
  for (const { record } of solves) {
    const set = pocketSolveSteps(record)?.steps.find((s) => s.id === "last")?.case?.set;
    // (A PBL as the rest is no set to learn the rest in.)
    if (set && set !== "2x2-ortega-pbl") seen.set(set, (seen.get(set) ?? 0) + 1);
  }
  return [...seen].reduce<[PocketStepSet, number]>((best, entry) => (entry[1] > best[1] ? entry : best), ["2x2-cll", 0])[0];
}

/** When it ended; 0 for solves of older builds, which kept no date. */
const endedAt = (r: SolveRecord) => solveEndedAt(r) ?? 0;

/**
 * The latest full solves with a method, newest first (undated ones last, as
 * stored): all sessions, or one. Whether one is full its own stages say: the
 * session's starting stage may have been changed since.
 */
export function insightSolves(solves: readonly SolveRecord[], sessions: readonly StoredSession[], method: InsightMethod, sessionId: string | null = null): InsightSolve[] {
  const sessionOf = new Map(sessions.map((s) => [s.id, s]));
  const found: InsightSolve[] = [];
  const newest = solves
    .filter((r) => (isPocket(method) ? puzzleOf(r) === "2x2" : r.method === method) && !r.isDNF && (sessionId === null || r.sessionId === sessionId))
    .reverse()
    .sort((a, b) => endedAt(b) - endedAt(a));
  const pocket = isPocket(method);
  const looked = pocket ? newest.filter((r) => !sessionOf.get(r.sessionId)?.moveCountOnly).slice(0, POCKET_LOOKED_AT) : newest;
  const usual = pocket ? usualWay(looked) : method;
  for (const record of looked) {
    if (sessionOf.get(record.sessionId)?.moveCountOnly) continue;
    const solve = pocket ? pocketSolve(record, method, usual) : fullSolve(record, method);
    if (solve) found.push(solve);
    if (found.length === INSIGHT_SOLVES) break;
  }
  return found;
}

/** The method to open on: that of your latest solve, among those with enough of them (else the one closest to it). */
export function mainMethod(found: Partial<Record<InsightMethod, readonly InsightSolve[]>>, methods: readonly InsightMethod[] = INSIGHT_METHODS): InsightMethod {
  const of = (m: InsightMethod) => found[m] ?? [];
  const enough = methods.filter((m) => of(m).length >= MIN_INSIGHT_SOLVES);
  const by = (m: InsightMethod) => (enough.length ? endedAt(of(m)[0].record) : of(m).length);
  return (enough.length ? enough : methods).reduce((a, b) => (by(b) > by(a) ? b : a));
}

/** A 2x2's way to open on: the one with more solves (its latest solve may be an odd one out); as many of each: that of the latest. */
export function pocketMainMethod(found: Partial<Record<InsightMethod, readonly InsightSolve[]>>): InsightMethod {
  const [a, b] = POCKET_INSIGHT_METHODS.map((m) => found[m]?.length ?? 0);
  return a === b ? mainMethod(found, POCKET_INSIGHT_METHODS) : a > b ? "Ortega" : "One look";
}

// ─── the split ───

export interface PartTime {
  totalMs: number;
  recognitionMs: number;
  executionMs: number;
}

const ZERO: PartTime = { totalMs: 0, recognitionMs: 0, executionMs: 0 };
const add = (a: PartTime, b: PartTime): PartTime => ({
  totalMs: a.totalMs + b.totalMs,
  recognitionMs: a.recognitionMs + b.recognitionMs,
  executionMs: a.executionMs + b.executionMs,
});

const partTime = (solve: InsightSolve, part: readonly string[]): PartTime => part.map((s) => solve.timings.get(s) ?? ZERO).reduce<PartTime>(add, ZERO);
const stageTime = (solve: InsightSolve, stage: SplitStage): PartTime => stage.parts.map((p) => partTime(solve, p)).reduce(add, ZERO);

function meanTime(times: readonly PartTime[]): PartTime {
  const sum = times.reduce(add, ZERO);
  const n = times.length || 1;
  return { totalMs: sum.totalMs / n, recognitionMs: sum.recognitionMs / n, executionMs: sum.executionMs / n };
}

export interface StageAverage extends PartTime {
  stage: SplitStage;
  /** The same per part, where it has several (the F2L pairs). */
  parts: PartTime[];
}

export interface AverageSplit {
  stages: StageAverage[];
  /** From the first turn to the last: the stages together. */
  total: PartTime;
  /** Timer started → first turn, last turn → timer stopped: averages of the solves that have them; null: none does (the cube timed them). */
  pickupMs: number | null;
  putDownMs: number | null;
}

/** A skipped stage counts as 0 s, so the stages add up to the solve. */
export function averageSplit(solves: readonly InsightSolve[], method: InsightMethod): AverageSplit {
  const stages = SPLIT_STAGES[method].map((stage) => ({
    stage,
    ...meanTime(solves.map((s) => stageTime(s, stage))),
    parts: stage.parts.length > 1 ? stage.parts.map((p) => meanTime(solves.map((s) => partTime(s, p)))) : [],
  }));
  const hands = solves.map((s) => handTimes(s.record));
  const mean = (times: (number | null)[]) => {
    const had = times.filter((t) => t !== null);
    return had.length ? had.reduce((a, b) => a + b, 0) / had.length : null;
  };
  return {
    stages,
    total: stages.reduce<PartTime>(add, ZERO),
    pickupMs: mean(hands.map((h) => h.pickupMs)),
    putDownMs: mean(hands.map((h) => h.putDownMs)),
  };
}

// ─── the goal ───

/** Stage id → goal, ms. */
export type GoalSplit = Record<string, number>;

export const goalTotal = (goal: GoalSplit): number => Object.values(goal).reduce((a, b) => a + b, 0);

/** 10% under your average, shared out the usual way. */
export const autoGoal = (method: InsightMethod, averageMs: number): GoalSplit =>
  Object.fromEntries(SPLIT_STAGES[method].map((s) => [s.id, averageMs * AUTO_GOAL * s.share]));

/** The goals you typed in, and the automatic ones of the other stages. */
export const goalOf = (method: InsightMethod, averageMs: number, typed: GoalSplit): GoalSplit => ({ ...autoGoal(method, averageMs), ...typed });

/** The goal with another total: every stage in proportion. */
export function scaleGoal(goal: GoalSplit, totalMs: number): GoalSplit {
  const before = goalTotal(goal);
  return Object.fromEntries(Object.entries(goal).map(([id, ms]) => [id, before > 0 ? (ms * totalMs) / before : totalMs / Object.keys(goal).length]));
}

/** A time typed in, in ms: "12.5", "12,5", "1:02.3". Null: not a time (or none at all). */
export function parseGoalTime(text: string): number | null {
  const m = /^(?:(\d{1,2}):(?=\d{2}(?:\.|$)))?(\d{1,3}(?:\.\d*)?|\.\d+)$/.exec(text.trim().replace(",", "."));
  if (!m) return null;
  const seconds = Number(m[2]);
  if (m[1] !== undefined && seconds >= 60) return null;
  const ms = Math.round((Number(m[1] ?? 0) * 60 + seconds) * 1000);
  return ms > 0 ? ms : null;
}

// ─── the advice ───

export interface Advice {
  stage: SplitStage;
  /** Its average, and its goal. */
  meanMs: number;
  goalMs: number;
  /** The goal was typed in (else automatic). */
  typed: boolean;
  /** Its share of your solve. */
  share: number;
  /** What sets your usual solves apart from your fastest ones at this stage; null: neither. */
  because: { what: "recognition" | "execution"; meanMs: number; fastMs: number } | null;
}

/**
 * The stage furthest over its goal, by more than 10%; null: balanced. An
 * automatic goal is itself 10% under the average, so against it a stage counts
 * as over only by what it takes beyond its usual share of the solve.
 */
export function adviceFor(solves: readonly InsightSolve[], split: AverageSplit, method: InsightMethod, typed: GoalSplit): Advice | null {
  const goal = goalOf(method, split.total.totalMs, typed);
  let worst: { average: StageAverage; over: number } | null = null;
  for (const average of split.stages) {
    const goalMs = goal[average.stage.id];
    if (!(goalMs > 0)) continue;
    const even = average.stage.id in typed ? 1 : 1 / AUTO_GOAL;
    const over = average.totalMs / goalMs / even - 1;
    if (over > NOTABLE && (!worst || over > worst.over)) worst = { average, over };
  }
  if (!worst) return null;
  const { average } = worst;
  // The rest is practised in the set its cases were of; one look's first side by what that set starts from (EG: a face; TCLL and LS: a layer but for a corner — the layer's trainer is the nearest there is).
  const rest = method === "One look" ? pocketRestSet(solves) : null;
  const stage: SplitStage = !rest
    ? average.stage
    : average.stage.id === "last"
      ? { ...average.stage, train: { weakest: rest }, trainLabel: pocketSetLabel(rest) }
      : { ...average.stage, train: { trainer: rest === "2x2-cll" || isShortLayerSet(rest) ? "2x2-layer" : "2x2-face" } };
  return {
    stage,
    meanMs: average.totalMs,
    goalMs: goal[average.stage.id],
    typed: average.stage.id in typed,
    share: average.totalMs / split.total.totalMs,
    because: slowPart(solves, average.stage),
  };
}

/** Recognition or execution: which one your fastest quarter of the stage saves more on (skips left out). */
function slowPart(solves: readonly InsightSolve[], stage: SplitStage): Advice["because"] {
  // (An AUF alone is still a skipped PLL.)
  const solved = stage.parts.map((p) => p.filter((s) => s !== "auf"));
  const times = solves
    .filter((s) => solved.some((p) => partTime(s, p).totalMs > 0))
    .map((s) => stageTime(s, stage))
    .sort((a, b) => a.totalMs - b.totalMs);
  const mean = meanTime(times);
  const fast = meanTime(times.slice(0, Math.max(1, Math.round(times.length / 4))));
  const recognition = mean.recognitionMs - fast.recognitionMs;
  const execution = mean.executionMs - fast.executionMs;
  if (Math.max(recognition, execution) < 1) return null;
  return recognition > execution
    ? { what: "recognition", meanMs: mean.recognitionMs, fastMs: fast.recognitionMs }
    : { what: "execution", meanMs: mean.executionMs, fastMs: fast.executionMs };
}

// ─── the turning speed along the solve ───

/** A turn is spread over the time it took: from the turn before it, at most this long. */
const TURN_MS = 300;
/** About this many points along a solve. */
const POINTS = 60;

export interface TempoPoint {
  /** Ms into the average solve (from the first stage's start). */
  atMs: number;
  tps: number;
}
/** One stage of the average solve: as wide as its average time. */
export interface TempoStage {
  stage: SplitStage;
  fromMs: number;
  toMs: number;
  points: TempoPoint[];
}

/** Turns per second along the average solve. Each part of a stage is stretched to its average length, so the solves line up at the stage ends. */
export function averageTempo(solves: readonly InsightSolve[], split: AverageSplit): TempoStage[] {
  const out: TempoStage[] = [];
  let at = 0;
  for (const { stage, totalMs, parts } of split.stages) {
    const fromMs = at;
    const points: TempoPoint[] = [];
    stage.parts.forEach((part, i) => {
      const length = parts[i]?.totalMs ?? totalMs;
      if (length <= 0) return;
      const count = Math.max(3, Math.round((POINTS * length) / split.total.totalMs));
      const tps = partTempo(solves, part, count);
      tps.forEach((v, k) => points.push({ atMs: at + ((k + 0.5) * length) / count, tps: v }));
      at += length;
    });
    out.push({ stage, fromMs, toMs: at, points });
  }
  return out;
}

/** Turns per second in each of `count` equal slices of a part, over all the solves. */
function partTempo(solves: readonly InsightSolve[], part: readonly string[], count: number): number[] {
  const turns = new Array<number>(count).fill(0);
  let time = 0;
  for (const solve of solves) {
    const { totalMs } = partTime(solve, part);
    if (totalMs <= 0) continue;
    time += totalMs;
    const timings = part.flatMap((s) => solve.timings.get(s) ?? []).filter((t) => t.startMoveIndex !== null && t.endMoveIndex !== null);
    if (!timings.length) continue;
    const { moves } = solve.record;
    const endMs = moves[timings[timings.length - 1].endMoveIndex!].relativeMs;
    const startMs = endMs - totalMs;
    for (const t of timings) {
      const first = t.startMoveIndex!;
      const last = t.endMoveIndex!;
      // R R counts as one turn (R2), as everywhere.
      const weight = t.moveCount / (last - first + 1);
      // The solve's first turn started the clock: none of the time is its own.
      for (let i = Math.max(first, 1); i <= last; i++) {
        const to = (moves[i].relativeMs - startMs) / totalMs;
        const from = (Math.max(startMs, moves[i - 1]?.relativeMs ?? startMs, moves[i].relativeMs - TURN_MS) - startMs) / totalMs;
        spread(turns, from, to, weight);
      }
    }
  }
  return turns.map((n) => (time > 0 ? n / (time / count / 1000) : 0));
}

/** Adds `weight` to the slices between `from` and `to` (0–1 of the whole), in proportion. */
function spread(slices: number[], from: number, to: number, weight: number): void {
  const n = slices.length;
  const a = Math.min(Math.max(from, 0), 1) * n;
  const b = Math.min(Math.max(to, 0), 1) * n;
  if (b - a < 1e-6) {
    slices[Math.min(n - 1, Math.floor(b))] += weight;
    return;
  }
  for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b)); k++) slices[k] += (weight * (Math.min(b, k + 1) - Math.max(a, k))) / (b - a);
}
