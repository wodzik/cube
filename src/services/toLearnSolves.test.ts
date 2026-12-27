import { beforeEach, describe, expect, it } from "bun:test";
import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { type Move, formatAlg, invert, toFaceTurns } from "@wodzik/cubecore/core";
import "../testSetup";
import type { MoveRecord } from "../types/session";
import type { SolveRecord } from "../types/solve";
import { resetSolveStoreForTests, saveSolve } from "./solveStore";
import { countEarlierSolves, noteSolve } from "./toLearnSolves";
import { toLearn } from "./toLearnStore";

/** A real date (solveEndedAt takes earlier numbers for a page clock's). */
const T = 1.7e12;
const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";

/** A solve with its OLL (a Sune) done the long way round, ended at `endedAt`. */
function detourSolve(endedAt: number): SolveRecord {
  let t = 0;
  const all: Move[] = [];
  const moves: MoveRecord[] = [];
  for (const s of [F2L_CASES[0].algs.FR, `${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM])
    for (const m of toFaceTurns(s).moves) {
      all.push(m);
      const quarter = { ...m, amount: m.amount === 2 ? 1 : m.amount } as Move;
      for (let k = 0; k < (m.amount === 2 ? 2 : 1); k++) moves.push({ move: formatAlg([quarter]), relativeMs: (t += 100) } as MoveRecord);
    }
  return { id: `s-${endedAt}`, endedAt, scramble: formatAlg(invert(all)), moves, method: "CFOP", tps: 10, timeMs: t, moveCount: moves.length, sessionId: "a" } as unknown as SolveRecord;
}

beforeEach(() => {
  localStorage.clear();
  resetSolveStoreForTests();
});

describe("countEarlierSolves", () => {
  it("counts the solves from before, once — also with one kept just before it began", async () => {
    for (const at of [T + 1000, T + 2000]) saveSolve(detourSolve(at));
    // Kept (and counted) before the background count began.
    const third = detourSolve(T + 3000);
    saveSolve(third);
    expect(noteSolve(third)).toHaveLength(1);
    await countEarlierSolves(T + 5000);
    expect(Object.keys(toLearn("oll"))).toHaveLength(1);
    // Three detours, not four: the third wasn't counted again — a use without one more wouldn't take it off otherwise.
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!)).toMatchObject({ counted: true });
    const [entry] = Object.values(JSON.parse(localStorage.getItem("nact_to_learn")!).lists.oll) as { recent: boolean[] }[];
    expect(entry.recent).toEqual([true, true, true]);
    await countEarlierSolves(T + 9000);
    expect((Object.values(JSON.parse(localStorage.getItem("nact_to_learn")!).lists.oll) as { recent: boolean[] }[])[0].recent).toHaveLength(3);
  });

  it("as it's started (after the stages are healed): with no time of its own, now", async () => {
    saveSolve(detourSolve(T + 1000));
    await Promise.resolve(7).then(() => countEarlierSolves());
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!).lists.oll).toBeDefined();
  });
});
