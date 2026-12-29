/**
 * A solve's steps as its analysis shows them: the moves each is counted at, its verdict
 * (logic/stepTags) brought to that count, what is apart from the count, the easiest way worth a
 * word — and the solve's moves, as the steps' sum. The rows only draw this (SolveSteps).
 */
import type { SolveRecord } from "../types/solve";
import type { StageTiming } from "./stageDetection/stageTiming";
import type { DisplayItem } from "./solveRotations";
import { type StageCase, isRealCase } from "./solveCases";
import { type MoveTag, type StepSolution, type StepVerdict, type TimeTag, bodyLength, isAlgorithm, stageCostRule } from "./stepTags";
import { DETOUR_MIN_OVER } from "./detour";
import { type TurningHand, algCost, isEasier } from "./algCost";

/**
 * A step's moves, counted as they were made: a slice or a wide move is one, a rotation none.
 * Shown as made (`asMade`: rotations recorded, or slices read from the moves) that's the moves
 * under it. Else the cube's face turns are shown as they came, and the count is the verdict's,
 * which knows an algorithm's slices; with neither, the face turns.
 */
export function stepMoves(timing: StageTiming, items: readonly DisplayItem[], verdict: StepVerdict | undefined, asMade: boolean): number {
  // (The verdict's is lower when it knew an algorithm's slice that wasn't read from the moves.)
  if (asMade) return Math.min(verdict?.count ?? Infinity, items.filter((i) => !i.rotation).length || timing.moveCount);
  return verdict?.count ?? timing.moveCount;
}

/**
 * The verdict for the count that is shown: with rotations recorded an M is one move, while the
 * verdict may have counted its two face turns — so its "over" comes down with the count.
 */
export function countedVerdict(v: StepVerdict | undefined, count: number): StepVerdict | undefined {
  if (!v || count >= v.count) return v;
  const over = Math.max(0, v.over - (v.count - count));
  if (over === v.over) return { ...v, count };
  const moveTag = v.moveTag === "detour" && over < DETOUR_MIN_OVER ? null : v.moveTag;
  // (With the next pair gone in, "over" is no measure of clean: what that pair is worth isn't in it.)
  return { ...v, count, over, moveTag: over === 0 && v.reference && !v.taken && (moveTag === null || moveTag === "detour") ? "clean" : moveTag };
}

/** What is compared (GLOSSARY: Step tag): the step's moves and its reference's, a pre-AUF left out of both. */
export function compared(v: StepVerdict): { moves: number; ref: number | undefined } {
  return { moves: v.count - v.preAufTurns, ref: v.reference ? (v.preAufTurns ? bodyLength(v.reference) : v.reference.length) : undefined };
}

/**
 * The moves that freed a pair's piece from another slot, before its case came up (StageCase.after,
 * in the cube's own turns) — as counted on the row. 0: none, or they can't be told apart there.
 */
export function freeingMoves(timing: StageTiming, items: readonly DisplayItem[], stageCase: StageCase | undefined, count: number): number {
  const after = stageCase?.after ?? 0;
  if (!after || timing.startMoveIndex === null) return 0;
  const made = items.filter((i) => !i.rotation);
  const freeing = made.filter((i) => i.last < timing.startMoveIndex! + after).length;
  return made.length === count && freeing > 0 && freeing < count ? freeing : 0;
}

/**
 * The cost of the algorithm a step was done with (as the set writes it; null: not known), and the
 * set's easiest — when that is worth a word: the step took more moves than the shortest, or (last
 * layer, where the two costs are of the same thing) the algorithm done is harder to turn. Done
 * with the easiest already: nothing to say.
 */
export function easiestToOffer(verdict: StepVerdict | undefined, stageCase: StageCase | undefined, hand: TurningHand): { doneCost: number | null; easiest: StepSolution | null } {
  const realCase = isRealCase(stageCase) ? stageCase : null;
  const doneAlg = realCase?.done?.alg ?? null;
  const doneCost = doneAlg === null || !realCase ? null : algCost(doneAlg, stageCostRule(realCase.kind), hand);
  const lastLayer = realCase?.kind === "oll" || realCase?.kind === "pll";
  const found = verdict?.easiest ?? null;
  const easierThanDone = lastLayer && doneCost !== null && found?.cost !== undefined ? isEasier(found.cost, doneCost) : null;
  // (A pair's costs aren't of the same thing — the line's has the way to the algorithm in it — so there it's told by the algorithm itself.)
  const didIt = !!found && doneAlg !== null && isAlgorithm(found, doneAlg);
  return { doneCost, easiest: found && !didIt && (easierThanDone ?? (verdict?.over ?? 0) > 0) ? found : null };
}

/**
 * The tags on a step's row (GLOSSARY: Step tag): the rare move tags by name — clean is the move
 * count's green — and how it went in time. While the solver is still looking for the step's
 * reference (`solving`) a stumble isn't said: the step may yet be brilliant, which is never one.
 */
export function shownTags(verdict: StepVerdict, withTimes: boolean, solving: boolean): (MoveTag | TimeTag)[] {
  const times = withTimes ? verdict.timeTags.filter((t) => !(solving && t === "stumble")) : [];
  return [...(verdict.moveTag && verdict.moveTag !== "clean" ? [verdict.moveTag] : []), ...times];
}

export interface ShownStep {
  timing: StageTiming;
  /** Its moves as seen, rotations included. */
  items: DisplayItem[];
  /** Its moves as counted on its row (`stepMoves`). */
  count: number;
  /** Its verdict at that count (CFOP; none before it's worked out). */
  verdict?: StepVerdict;
  /** Of the count: the moves that freed the pair's piece first (`freeingMoves`). */
  freeing: number;
}

/**
 * Every step of a solve as shown, and the solve's moves as their sum — a slice comes as two face
 * turns, the steps count it once, and the total follows them.
 */
export function shownSteps(
  record: Pick<SolveRecord, "moves" | "moveCount">,
  timings: readonly StageTiming[],
  itemsOf: (t: StageTiming) => DisplayItem[],
  verdicts: Readonly<Record<string, StepVerdict>>,
  cases: Readonly<Record<string, StageCase>>,
  asMade: boolean,
): { steps: ShownStep[]; totalMoves: number } {
  const steps = timings.map((timing): ShownStep => {
    const items = itemsOf(timing);
    const count = stepMoves(timing, items, verdicts[timing.stage], asMade);
    return { timing, items, count, verdict: countedVerdict(verdicts[timing.stage], count), freeing: freeingMoves(timing, items, cases[timing.stage], count) };
  });
  // The steps' sum when they are the whole solve (a run split by a step's end counts in both, as their rows show it).
  const covered = timings.reduce((n, t) => n + (t.startMoveIndex !== null && t.endMoveIndex !== null ? t.endMoveIndex - t.startMoveIndex + 1 : 0), 0) === record.moves.length;
  const totalMoves = covered ? steps.reduce((n, s) => n + s.count, 0) : record.moveCount - steps.reduce((n, s) => n + Math.max(0, s.timing.moveCount - s.count), 0);
  return { steps, totalMoves };
}
