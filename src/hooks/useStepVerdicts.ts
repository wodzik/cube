/**
 * A CFOP solve's step verdicts (logic/stepTags) as they come: from the algorithm sets at once,
 * and — for the cross, and the pairs that are none of their cases — once the solver has answered.
 * What is asked of the solver, and the grip each step started in, are worked out here.
 */

import { useMemo } from "react";
import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import type { StageCase } from "../logic/solveCases";
import { gripAt } from "../logic/solveRotations";
import { type StepVerdict, solverRequests, stepVerdicts } from "../logic/stepTags";
import { useStageSolutions } from "./useStageSolutions";
import { useTurningHand } from "./useTurningHand";
import { useCostWeights } from "./useCostWeights";

const NONE = {};

export interface StepVerdicts {
  /** Stage → its verdict (none: another method than CFOP). */
  verdicts: Readonly<Record<string, StepVerdict>>;
  /** The solver is still looking for this stage's reference. */
  solving: (stage: string) => boolean;
  /** The cross's fewest moves, once the solver has it. */
  crossOptimal: number | null;
}

export function useStepVerdicts(
  record: SolveRecord,
  method: string,
  boundaries: readonly StageBoundary[],
  timings: readonly StageTiming[],
  cases: Readonly<Record<string, StageCase>>,
  /** The solve's rotations, when it has them (logic/solveRotations heldTokens). */
  held: Parameters<typeof gripAt>[1] | null,
): StepVerdicts {
  const requests = useMemo(() => (method === "CFOP" ? solverRequests(record, boundaries, timings, cases) : NONE), [method, record, boundaries, timings, cases]);
  const solved = useStageSolutions(requests);
  const hand = useTurningHand();
  const ownWeights = useCostWeights();
  const verdicts = useMemo(() => {
    if (method !== "CFOP") return NONE;
    const grips = Object.fromEntries(timings.map((t) => [t.stage, held && t.startMoveIndex !== null ? gripAt(record.startRotation, held, t.startMoveIndex) : null]));
    return stepVerdicts(record, boundaries, timings, cases, solved, grips, hand);
    // (ownWeights: every cost anew when they change.)
  }, [method, record, boundaries, timings, cases, solved, held, hand, ownWeights]);
  return { verdicts, solving: (stage) => stage in requests && !(stage in solved), crossOptimal: solved.cross?.length ?? null };
}
