import { describe, expect, it } from "bun:test";
import { type State, applyMoves, checks, formatAlg, invert, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { type F2LSlot, F2L_CASES } from "@wodzik/cubecore/cfop";
import { stageSolver, type StageSolveOptions } from "@wodzik/cubecore/solve";
import { type PairsToSolve, solvePairByPair, solveTogether } from "./pairSolutions";
import { frameForBottom } from "./trainerCatalog";

const solver = { stageSolve: async (def: Parameters<typeof stageSolver>[0], state: State, o?: StageSolveOptions) => stageSolver(def).solve(state, o) };
const white = frameForBottom("U");

/** A solved cube held white down, this done on it. */
const physical = (alg: string): State => applyMoves(solvedState(), toFaceTurns(alg, white).moves);
/** The cube held white down, from which `alg` solves the F2L. */
const caseOf = (alg: string, slots: F2LSlot[], free = false): PairsToSolve => ({ from: physical(formatAlg(invert(toFaceTurns(alg).moves))), frame: white, slots, free });
const held = (c: PairsToSolve) => view(c.from, c.frame);
const after = (c: PairsToSolve, alg: string) => applyMoves(held(c), toFaceTurns(alg).moves);

/** FR + FL, from a real session: the shortest is 11 turns. */
const TWO = caseOf("U2 F2 L' U2 L U F2 L' U L F2", ["FR", "FL"]);

describe("pairs together", () => {
  it("the shortest with R U L F, and with R U L alone where that's longer", async () => {
    const found = await solveTogether(TWO, solver);
    expect(found.map((s) => [s.length, s.rul])).toEqual([[11, false], [12, true]]);
    for (const s of found) expect(checks.f2lSolved(after(TWO, s.alg))).toBe(true);
    expect(found[1].alg).toMatch(/^[RUL2' ]+$/);
  });

  it("without a regrip after a y, when the edges want it", async () => {
    const c = caseOf("y R U R' U' R U R' L' U L U2 L' U' L y'", ["FR", "BR"]);
    const found = await solveTogether(c, solver);
    expect(found.some((s) => s.rul && s.alg.startsWith("y "))).toBe(true);
    for (const s of found) expect(checks.crossSolved(after(c, s.alg)) && checks.pairSolved(after(c, s.alg), "FR") && checks.pairSolved(after(c, s.alg), "BR")).toBe(true);
  });

  it("pairs at the back: the cube turned round first", async () => {
    const c = caseOf("y2 U2 F2 L' U2 L U F2 L' U L F2 y2", ["BR", "BL"]);
    const found = await solveTogether(c, solver);
    expect(found[0].length).toBe(11);
    expect(found[0].alg.startsWith("y2 ")).toBe(true);
    for (const s of found) expect(checks.f2lSolved(after(c, s.alg))).toBe(true);
  });

  it("four pairs: not searched", async () => {
    expect(await solveTogether({ ...TWO, slots: ["FR", "FL", "BR", "BL"] }, solver)).toEqual([]);
  });
});

describe("pair by pair", () => {
  it("your algorithms, in the order with the fewest turns", async () => {
    const plan = (await solvePairByPair(TWO, solver))!;
    expect(plan.steps.map((s) => s.slot).sort()).toEqual(["FL", "FR"]);
    expect(plan.steps.every((s) => s.name?.startsWith("F2L "))).toBe(true);
    expect(plan.length).toBeLessThanOrEqual(14);
    expect(checks.f2lSolved(after(TWO, plan.steps.map((s) => s.alg).join(" ")))).toBe(true);
  });

  it("random cases of two to four pairs, other slots solved or free: ends with them in", async () => {
    let seed = 5;
    const pick = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 24; i++) {
      const slots = (["FR", "FL", "BL", "BR"] as F2LSlot[]).slice(0, 2 + (i % 3));
      const free = i % 2 === 1;
      let setup = "";
      for (const slot of [...slots, ...slots]) setup += ` ${formatAlg(invert(toFaceTurns(F2L_CASES[pick(41)].algs[slot]).moves))} ${["U", "U2", "U'"][pick(3)]}`;
      const c: PairsToSolve = { from: physical(setup), frame: white, slots, free };
      const plan = (await solvePairByPair(c, solver))!;
      const end = after(c, plan.steps.map((x) => x.alg).join(" "));
      expect(checks.crossSolved(end) && slots.every((x) => checks.pairSolved(end, x))).toBe(true);
      if (!free) expect(checks.f2lSolved(end)).toBe(true);
      for (const t of await solveTogether(c, solver)) {
        const done = after(c, t.alg);
        expect(checks.crossSolved(done) && slots.every((x) => checks.pairSolved(done, x))).toBe(true);
      }
    }
  });
});
