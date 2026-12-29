/**
 * cubecore's solver in a worker (stage scrambles, distances, optimal
 * solutions — the trainers' engine). One worker for the whole app, started
 * on first use — and anew after one that broke (services/workerRestart).
 * Vite bundles the package's worker (new Worker(new URL…)).
 */

import { createSolverWorker, type SolverClient } from "@wodzik/cubecore/solve";
import { keptClient } from "./workerRestart";

const kept = keptClient<SolverClient>(() => createSolverWorker());

export const cubecoreSolver = (): SolverClient => kept.get();
