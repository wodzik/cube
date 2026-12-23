import { describe, expect, it } from "bun:test";
import { type Move, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { f2lStage } from "../logic/trainerCatalog";
import { limitedSolver } from "./pairSolver";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("a solver with a limit", () => {
  it("a search past it: nothing found, a new worker for the next; waiting in line doesn't count", async () => {
    const log: string[] = [];
    let n = 0;
    const times = [30, 30, 1000, 5];
    const solver = limitedSolver(() => {
      const id = ++n;
      let fail = () => {};
      return {
        warmUp: async () => (await wait(100), log.push(`warm ${id}`), true),
        // Slow tables: no part of the limit.
        stageDistance: async () => (await wait(60), 0),
        // As cubecore's client: stopped, it fails what's pending.
        stageSolve: () => new Promise<Move[][]>((resolve, reject) => {
          fail = () => reject(new Error("Solver worker terminated"));
          setTimeout(() => resolve([parseAlg("R")]), times.shift()!);
        }),
        terminate: () => {
          log.push(`stopped ${id}`);
          fail();
        },
      };
    }, 50);
    const ask = () => solver.stageSolve(f2lStage(["FR"]), solvedState()).then((s) => s.length);
    // The tables aren't limited.
    const all = await Promise.all([solver.warmUp!([]), ask(), ask(), ask(), ask()]);
    expect(all).toEqual([true, 1, 1, 0, 1]);
    expect(log).toEqual(["warm 1", "stopped 1"]);
    expect(n).toBe(2);
  });

  it("a failed search doesn't stop the next", async () => {
    let first = true;
    const solver = limitedSolver(() => ({ warmUp: async () => true, terminate: () => undefined, stageDistance: async () => 0, stageSolve: async () => { if (first) { first = false; throw new Error("x"); } return []; } }), 50);
    expect(solver.stageSolve(f2lStage(["FR"]), solvedState())).rejects.toThrow("x");
    expect(await solver.stageSolve(f2lStage(["FR"]), solvedState())).toEqual([]);
  });
});
