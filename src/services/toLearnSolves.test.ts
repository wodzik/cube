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

  /** A 2x2 solve: a layer, then its Sune the long way round (or straight). */
  function pocketSolve(endedAt: number, detour = true): SolveRecord {
    const alg = `F' U F R2 ${detour ? `${Array(6).fill("R U R' U'").join(" ")} ` : ""}${SUNE}`;
    const all = toFaceTurns(alg).moves;
    let t = 0;
    const moves = all.flatMap((m) => Array.from({ length: m.amount === 2 ? 2 : 1 }, () => ({ move: formatAlg([{ ...m, amount: m.amount === 2 ? 1 : m.amount } as Move]), relativeMs: (t += 100) }) as MoveRecord));
    return { id: `p-${endedAt}`, puzzle: "2x2", endedAt, scramble: formatAlg(invert(all)), moves, timeMs: t, moveCount: moves.length, sessionId: "a" } as unknown as SolveRecord;
  }
  const cll = () => JSON.parse(localStorage.getItem("nact_to_learn")!).lists["2x2-cll"] as Record<string, { recent: boolean[]; on?: boolean }> | undefined;

  it("a 2x2's solves are counted as they're kept: its case, a detour by the turns of its algorithm", () => {
    expect(noteSolve(pocketSolve(T + 1000, false))).toEqual([]);
    // (A use without a detour says nothing until there is one.)
    expect(cll()).toBeUndefined();
    expect(noteSolve(pocketSolve(T + 2000))).toMatchObject([{ group: "2x2-cll", name: "Sune 6", title: "CLL · Sune 6", added: false, detours: 1 }]);
    noteSolve(pocketSolve(T + 3000));
    expect(noteSolve(pocketSolve(T + 4000))).toMatchObject([{ added: true, detours: 3 }]);
    expect(toLearn("2x2-cll")).toHaveProperty("Sune 6");
    // A DNF says nothing.
    noteSolve({ ...pocketSolve(T + 5000), isDNF: true });
    expect(cll()!["Sune 6"]!.recent).toEqual([true, true, true]);
    // Three uses by the algorithm take it off again.
    for (const at of [6000, 7000, 8000]) noteSolve(pocketSolve(T + at, false));
    expect(toLearn("2x2-cll")).toEqual({});
  });

  it("a 2x2's solves from before: with the others where none were counted yet", async () => {
    for (const at of [T + 1000, T + 2000, T + 3000]) saveSolve(pocketSolve(at));
    await countEarlierSolves(T + 5000);
    expect(cll()!["Sune 6"]).toEqual({ recent: [true, true, true], on: true });
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!)).toMatchObject({ counted: true, pocketCounted: true });
    await countEarlierSolves(T + 9000);
    expect(cll()!["Sune 6"]!.recent).toHaveLength(3);
  });

  it("a 2x2's solves from before: once by themselves where the others were counted before a 2x2 was read", async () => {
    localStorage.setItem("nact_to_learn", JSON.stringify({ counted: true, lists: { oll: { Sune: { recent: [true] } } } }));
    saveSolve(detourSolve(T + 500)); // a 3x3's: not counted again
    for (const at of [T + 3000, T + 1000, T + 2000]) saveSolve(pocketSolve(at, at !== T + 3000));
    saveSolve(pocketSolve(T + 8000)); // later than the count: not its own
    await countEarlierSolves(T + 5000);
    expect(cll()!["Sune 6"]!.recent).toEqual([true, true, false]); // oldest first
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!).lists.oll).toEqual({ Sune: { recent: [true] } });
    await countEarlierSolves(T + 9000);
    expect(cll()!["Sune 6"]!.recent).toHaveLength(3);
  });

  it("a 2x2's solve kept before its earlier ones are counted isn't counted with them", async () => {
    localStorage.setItem("nact_to_learn", JSON.stringify({ counted: true, lists: {} }));
    saveSolve(pocketSolve(T + 1000));
    const kept = pocketSolve(T + 2000);
    saveSolve(kept);
    noteSolve(kept);
    await countEarlierSolves(T + 5000);
    // (The earlier one after it: said in the glossary's five uses all the same.)
    expect(cll()!["Sune 6"]!.recent).toEqual([true, true]);
  });

  it("a 2x2's solves where the count of the others was under way: those it had passed, once", async () => {
    // Two solves were done with (a 2x2's said nothing then); the other two are the count's own.
    localStorage.setItem("nact_to_learn", JSON.stringify({ earlier: { before: T + 5000, done: 2 }, lists: {} }));
    for (const at of [T + 1000, T + 2000, T + 3000, T + 4000]) saveSolve(pocketSolve(at));
    await countEarlierSolves(T + 6000);
    expect(cll()!["Sune 6"]!.recent).toEqual([true, true]);
    await countEarlierSolves(T + 9000);
    expect(cll()!["Sune 6"]!.recent).toEqual([true, true, true, true]);
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!)).toMatchObject({ counted: true, pocketCounted: true });
    expect(JSON.parse(localStorage.getItem("nact_to_learn")!).pocket).toBeUndefined();
    await countEarlierSolves(T + 12000);
    expect(cll()!["Sune 6"]!.recent).toHaveLength(4);
  });
});
