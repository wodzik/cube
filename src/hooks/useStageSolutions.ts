/**
 * The solver's shortest way through a solve's stages that have no algorithm
 * to compare with (logic/stepTags solverRequests): stage → moves, filled in
 * as the worker answers (undefined: it found none). The first pair of a session waits a few seconds for
 * its tables.
 */

import { useEffect, useState } from "react";
import type { Move } from "@wodzik/cubecore/core";
import type { SolverRequest } from "../logic/stepTags";
import { cubecoreSolver } from "../services/cubecoreSolver";

type Solved = Record<string, Move[] | undefined>;
const NONE: Solved = {};

/** `requests` must keep its identity while it's the same question (useMemo). */
export function useStageSolutions(requests: Readonly<Record<string, SolverRequest>>): Readonly<Solved> {
  const [answers, setAnswers] = useState<{ to: object; solved: Solved } | null>(null);
  useEffect(() => {
    let live = true;
    for (const [stage, r] of Object.entries(requests)) {
      const answer = (moves: Move[] | undefined) => {
        if (live) setAnswers((a) => ({ to: requests, solved: { ...(a?.to === requests ? a.solved : {}), [stage]: moves } }));
      };
      cubecoreSolver()
        .stageSolve(r.stage, r.state, { frame: r.frame })
        .then(([moves]) => answer(moves))
        .catch(() => answer(undefined));
    }
    return () => {
      live = false;
    };
  }, [requests]);
  return answers?.to === requests ? answers.solved : NONE;
}
