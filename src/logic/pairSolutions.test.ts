import { describe, expect, it } from "bun:test";
import { type State, applyMoves, checks, formatAlg, invert, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { type F2LSlot, F2L_CASES } from "@wodzik/cubecore/cfop";
import { stageSolver, type StageSolveOptions } from "@wodzik/cubecore/solve";
import { type PairsToSolve, doneBy, hintLine, nextTurn, solveFewest, solvePairByPair, solveTogether } from "./pairSolutions";
import { caseList } from "../services/caseList";
import { SLOT_SUBGROUP } from "./solveCases";
import { f2lStage, frameForBottom } from "./trainerCatalog";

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

  it("nothing out: no solution of no turns", async () => {
    const c = caseOf("U", ["FR"]);
    expect(await solveTogether(c, solver)).toEqual([]);
    expect(await hintLine(c, solver)).toBeNull();
  });

  it("two on one side: turned to the front where that's shorter", async () => {
    // Shorter after a y (FL and FR then): R U L F there is R U L and what was at the back here.
    for (const [alg, slots] of [["y F U F' U2 L' U L U R U' R' y'", ["FR", "BR"]], ["y' F U F' U2 L' U L U R U' R' y", ["FL", "BL"]]] as [string, F2LSlot[]][]) {
      const c = caseOf(alg, slots);
      const found = await solveTogether(c, solver);
      expect(found[0].length).toBeLessThanOrEqual(11);
      for (const s of found) expect(checks.f2lSolved(after(c, s.alg))).toBe(true);
    }
  });

  it("four slots, two of their pairs out: those two", async () => {
    expect((await solveTogether({ ...TWO, slots: ["FR", "FL", "BR", "BL"] }, solver)).map((x) => x.length)).toEqual([11, 12]);
  });
});

describe("a hint", () => {
  it("a turn that brings the any-face optimum closer, with no turning round", async () => {
    for (const c of [TWO, caseOf("y U' R U2 R' U R U' R' y'", ["BR"])]) {
      const best = (await solveFewest(c, solver))!.length;
      const turn = nextTurn((await hintLine(c, solver))!, c)!;
      expect(turn).toMatch(/^[RULDFB]['2]?$/);
      const from = applyMoves(c.from, toFaceTurns(turn, white).moves);
      expect(stageSolver(f2lStage(c.slots)).distance(from, { frame: white })).toBe(best - 1);
    }
  }, 60_000); // builds the any-face tables

  it("four pairs: followed turn by turn to the end, half turns too", async () => {
    let c: PairsToSolve = { ...TWO, slots: ["FR", "FL", "BR", "BL"] };
    const line = (await hintLine(c, solver))!;
    let turns = 0;
    for (let turn = nextTurn(line, c); turn; turn = nextTurn(line, c)) {
      const [face] = turn;
      // A half turn comes from the cube as two quarters.
      const move = turn.endsWith("2") ? face : turn;
      c = { ...c, from: applyMoves(c.from, toFaceTurns(move, white).moves) };
      if (++turns > 40) break;
    }
    expect(turns).toBe(line.turns.length);
    expect(checks.f2lSolved(held(c))).toBe(true);
  });

  it("off the line: no turn of it", async () => {
    const line = (await hintLine({ ...TWO, slots: ["FR", "FL", "BR", "BL"] }, solver))!;
    expect(nextTurn(line, { ...TWO, from: applyMoves(TWO.from, toFaceTurns("D", white).moves) })).toBeNull();
  });
});

describe("another slot's pair out in the middle of an attempt", () => {
  it("only the search that counts it in", async () => {
    const c = { ...TWO, slots: ["FR"] as F2LSlot[] };
    expect(await solveFewest(c, solver)).toBeNull();
    const [best] = await solveTogether(c, solver);
    expect(checks.f2lSolved(after(c, best.alg))).toBe(true);
  });
});

describe("all four pairs out in the middle of an attempt", () => {
  it("nothing searched at once (it could take minutes): pair by pair", async () => {
    // R and L open all four slots; the other slots are meant to be solved.
    for (const slots of [["FR"], ["FR", "FL"], ["FR", "FL", "BR"]] as F2LSlot[][]) {
      const c = { ...TWO, slots, from: applyMoves(TWO.from, toFaceTurns("R U L", white).moves) };
      expect(await solveTogether(c, solver)).toEqual([]);
      expect(await solveFewest(c, solver)).toBeNull();
      const line = (await hintLine(c, solver))!;
      expect(checks.f2lSolved(applyMoves(held(c), line.turns))).toBe(true);
    }
  });
});

describe("an algorithm done from here", () => {
  it("whichever way it leaves the cube held", () => {
    const start = applyMoves(solvedState(), invert(toFaceTurns("R U R'").moves));
    for (const x of ["", "x", "x'", "x2", "z", "z'"])
      for (const y of ["", "y", "y'", "y2"]) {
        const done = doneBy(start, "FR", [], `R U R' ${x} ${y}`)!;
        const end = toFaceTurns(done.alg);
        expect(end.frame.id).toBe(0);
        expect(checks.f2lSolved(applyMoves(start, end.moves))).toBe(true);
      }
  });

  it("every F2L algorithm in the list, in its slot", () => {
    for (const [slot, subgroup] of Object.entries(SLOT_SUBGROUP) as [F2LSlot, string][])
      for (const kase of caseList("f2l", subgroup).cases())
        for (const v of kase.algList) {
          const { moves } = toFaceTurns(v.alg);
          const start = applyMoves(solvedState(), invert(moves));
          // Those that keep the other slots (a few of the lists' use a free one).
          if (checks.pairSolved(applyMoves(start, moves), slot)) expect([v.alg, doneBy(start, slot, [], v.alg) !== null]).toEqual([v.alg, true]);
        }
  });
});

describe("pair by pair", () => {
  it("in the middle of an insertion: finished, then the rest", async () => {
    for (const slots of [["FR", "FL"], ["FR", "FL", "BR", "BL"]] as F2LSlot[][]) {
      const c = { ...TWO, slots, from: applyMoves(TWO.from, toFaceTurns("R U", white).moves) };
      const plan = (await solvePairByPair(c, solver))!;
      expect(checks.f2lSolved(after(c, plan.steps.map((s) => s.alg).join(" ")))).toBe(true);
    }
  });

  it("a D or B turn off: that back first", async () => {
    // Also with a pair of the other slots out (FR alone: FL is out too).
    for (const slots of [["FR"], ["FR", "FL"], ["FR", "FL", "BR", "BL"]] as F2LSlot[][])
      for (const slip of ["D", "B2", "D R", "B U L'"]) {
        const c = { ...TWO, slots, from: applyMoves(TWO.from, toFaceTurns(slip, white).moves) };
        const plan = (await solvePairByPair(c, solver))!;
        expect(plan.steps[0].slot).toBeNull();
        expect(checks.f2lSolved(after(c, plan.steps.map((s) => s.alg).join(" ")))).toBe(true);
        expect(await hintLine(c, solver)).not.toBeNull();
      }
  });

  it("another slot's pair out, though it's meant to be solved: put back, by an algorithm", async () => {
    const plan = (await solvePairByPair({ ...TWO, slots: ["FR"] }, solver))!;
    expect(plan.steps.map((s) => s.slot).sort()).toEqual(["FL", "FR"]);
    expect(plan.steps.every((s) => s.name !== null)).toBe(true);
  });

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
