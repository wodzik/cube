import "../testSetup";
import { describe, expect, it } from "bun:test";
import { IDENTITY_FRAME, type Move, applyMoves, formatAlg, isPocketSolved, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { pocketOriented, pocketOrientedBy, pocketScramble, pocketSolvedBy, solvePocket } from "@wodzik/cubecore/solve";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { caseStates, doneAfter, isPocketList, planCaseSetup, pocketSetupSolver, pocketSlipped, setupListOf, stepDone } from "./caseSetup";

const SETS = ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"] as const;
const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
/** A seeded random: the same cases each run. */
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
/** Moves as a cube reports them: quarter turns. */
const quarters = (moves: readonly Move[]): string[] => moves.flatMap((m) => Array.from({ length: Math.abs(m.amount) === 2 ? 2 : 1 }, () => formatAlg([{ ...m, amount: m.amount === 2 ? 1 : m.amount } as Move])));

describe("a 2x2 case set up on the cube", () => {
  it("its five sets are lists to set up, with no hold asked for", () => {
    for (const set of SETS) {
      const list = setupListOf(set, null)!;
      expect(list).toEqual({ set });
      expect(isPocketList(list)).toBe(true);
      expect(setupListOf(set, "a folder")).toBeNull();
    }
    expect(isPocketList(setupListOf("oll", null)!)).toBe(false);
    expect(setupListOf("2x2-my-own", null)).toBeNull();
  });

  it("every case comes up as its default algorithm does it, the step not done yet", () => {
    for (const set of SETS) {
      const list = setupListOf(set, null)!;
      for (const c of caseList(set).cases()) {
        const alg = strip(getDefaultVariant(c)!.alg);
        const states = caseStates(list, c, seeded(7));
        expect(states.length).toBeGreaterThan(0);
        for (const s of states) {
          expect(stepDone({ list, frame: IDENTITY_FRAME }, s)).toBe(false);
          if (set === "2x2-ortega-oll") expect(pocketOrientedBy(s, alg)).toBe(true);
          else expect(pocketSolvedBy(s, alg)).toBe(true);
        }
      }
    }
  });

  it("Ortega's OLL comes up over any of its PBL's cases, and none", () => {
    const list = setupListOf("2x2-ortega-oll", null)!;
    const sune = caseList("2x2-ortega-oll").cases().find((c) => c.name === "Sune")!;
    const alg = strip(getDefaultVariant(sune)!.alg);
    const left = new Set(caseStates(list, sune, seeded(3)).map((s) => Math.min(...["", "U", "U2", "U'"].map((auf) => solvePocket(applyMoves(s, `${auf} ${alg}`)).length))));
    // (What the algorithm leaves: solved but for a turn at times, a PBL at others.)
    expect(left.size).toBeGreaterThan(2);
    expect(Math.min(...left)).toBeLessThanOrEqual(1);
  });

  it("the cube is led there from where it is, and the attempt ends when the step is done on it", async () => {
    for (const [set, name] of [["2x2-ortega-oll", "Sune"], ["2x2-ortega-pbl", "Adj"], ["2x2-cll", "Sune 6"], ["2x2-eg1", "H 1"], ["2x2-eg2", "AS 1"]] as const) {
      const list = setupListOf(set, null)!;
      const c = caseList(set).cases().find((k) => k.name === name)!;
      for (const from of [solvedState(), pocketScramble({ random: seeded(11) }).state]) {
        const setup = (await planCaseSetup(list, c, IDENTITY_FRAME, from, pocketSetupSolver, seeded(5)))!;
        // The state the cube is in after the moves shown — its own turns, from where it was.
        const path = (await pocketSetupSolver.solveBetween(from, setup.caseState))!;
        expect(path.length).toBeLessThanOrEqual(11);
        expect(path.every((m) => "RUF".includes(m.family))).toBe(true);
        expect(statesEqual(applyMoves(from, path), setup.caseState)).toBe(true);
        expect(stepDone(setup, setup.caseState)).toBe(false);
        // Solved by any way: done at its last turn, not before (an OLL: once the top is one colour).
        const solution = quarters(solvePocket(setup.caseState));
        const done = doneAfter(setup, solution)!;
        if (set === "2x2-ortega-oll") expect(done).toBeLessThanOrEqual(solution.length);
        else expect(done).toBe(solution.length);
        expect(set === "2x2-ortega-oll" ? pocketOriented(applyMoves(setup.caseState, solution.slice(0, done).join(" "))) : isPocketSolved(applyMoves(setup.caseState, solution.join(" ")))).toBe(true);
      }
    }
  });

  it("an attempt of far more turns than the algorithm has is a slip", () => {
    const sune = "R U R' U R U2 R'";
    expect(pocketSlipped(sune, quarters([]).concat("U", ...sune.replace("U2", "U U").split(" "), "U'"))).toBe(false);
    expect(pocketSlipped(sune, [..."R U R' U' R U R' U'".split(" "), ...sune.replace("U2", "U U").split(" ")])).toBe(true);
    // Turns taken back aren't turns of it.
    expect(pocketSlipped(sune, ["R", "R'", "F", "F'", "R", "R'", ...sune.replace("U2", "U U").split(" ")])).toBe(false);
    expect(pocketSlipped("not an algorithm", ["R"])).toBe(true);
  });
});
