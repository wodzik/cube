/**
 * The solver of an F2L case's ways through (logic/pairSolutions), in a worker
 * of its own: now and then a search runs away, and the app's solver
 * (cubecoreSolver) draws the scrambles. A search past the limit counts as one
 * with nothing found; its worker is stopped, as a search can't be. A worker
 * that broke is let go too: the next search starts another.
 */

import { type Move, solvedState } from "@wodzik/cubecore/core";
import { createSolverWorker, type SolverClient } from "@wodzik/cubecore/solve";
import type { PairSolver } from "../logic/pairSolutions";
import { workerFailed } from "./workerRestart";

export function limitedSolver(start: () => Pick<SolverClient, "stageSolve" | "stageDistance" | "warmUp" | "terminate">, limitMs: number): PairSolver {
  let client: ReturnType<typeof start> | null = null;
  // One at a time, so the limit counts a search's own time, not its wait.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job);
    last = mine.catch((error: unknown) => {
      if (workerFailed(error)) client = null;
    });
    return mine;
  };
  return {
    warmUp: (stages) => inTurn(() => (client ??= start()).warmUp(stages)),
    stageSolve: (stage, state, options) =>
      inTurn(async () => {
        const mine = (client ??= start());
        // Its tables first, outside the limit (a phone can take longer over them than over the search).
        await mine.stageDistance(stage, solvedState());
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<Move[][]>((resolve) => {
          timer = setTimeout(() => {
            resolve([]); // first: stopping the worker fails the search
            mine.terminate();
            client = null;
          }, limitMs);
        });
        try {
          return await Promise.race([mine.stageSolve(stage, state, options), late]);
        } finally {
          clearTimeout(timer);
        }
      }),
  };
}

let solver: PairSolver | null = null;
export const pairSolver = (): PairSolver => (solver ??= limitedSolver(() => createSolverWorker(), 3000));
