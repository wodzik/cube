import "../testSetup";
import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { IDENTITY_FRAME, type Move, applyMoves, formatAlg, isPocketSolved, pocketFacelets, solvedState, statesEqual, toFaceTurns } from "@wodzik/cubecore/core";
import { pocketOriented, pocketOrientedBy, pocketScramble, pocketSolvedBy, solvePocket } from "@wodzik/cubecore/solve";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { caseStates, doneAfter, isPocketList, matchCase, planCaseSetup, pocketAttempt, pocketSetupSolver, setupListOf, stepDone, wayFollowed, waysToDo } from "./caseSetup";
import { sequenceProgress } from "./cubecoreSequence";
import { isOrientSet } from "./pocketSets";

// (Every case of seventeen sets set up and followed: half a minute on a slow machine.)
setDefaultTimeout(120_000);

const SETS = [
  "2x2-ortega-oll", "2x2-ortega-pbl", "2x2-ortega-oll-angles", "2x2-ortega-pbl-angles", "2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-leg1", "2x2-tcll-plus", "2x2-tcll-minus",
  "2x2-ls1", "2x2-ls2", "2x2-ls3", "2x2-ls4", "2x2-ls5", "2x2-ls6", "2x2-ls7", "2x2-ls8", "2x2-ls9",
] as const;
const AUFS = ["", "U", "U2", "U'"];
const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
/** A seeded random: the same cases each run. */
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
/** Moves as a cube reports them: quarter turns. */
const quarters = (moves: readonly Move[]): string[] => moves.flatMap((m) => Array.from({ length: Math.abs(m.amount) === 2 ? 2 : 1 }, () => formatAlg([{ ...m, amount: m.amount === 2 ? 1 : m.amount } as Move])));

describe("a 2x2 case set up on the cube", () => {
  it("its sets are lists to set up, with no hold asked for", () => {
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
          if (isOrientSet(set)) expect(pocketOrientedBy(s, alg)).toBe(true);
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

  it("Ortega's OLL is done at its algorithm's last turn — not on the way, nor by a turn of the top alone", () => {
    const list = setupListOf("2x2-ortega-oll", null)!;
    let runs = 0;
    for (const c of caseList("2x2-ortega-oll").cases())
      for (const state of caseStates(list, c, seeded(13))) {
        const setup = { list, frame: IDENTITY_FRAME, caseState: state };
        // No turn of the top does it.
        for (const top of [["U"], ["U", "U"], ["U'"]]) expect(doneAfter(setup, top)).toBeNull();
        for (const v of c.algList) {
          const turns = AUFS.map((auf) => quarters(toFaceTurns(`${auf} ${strip(v.alg)}`).moves)).find((ms) => stepDone(setup, applyMoves(state, ms.join(" "))));
          if (!turns) continue; // one for another hold of the cube
          runs++;
          expect(doneAfter(setup, turns)).toBe(turns.length);
        }
      }
    expect(runs).toBeGreaterThan(200);
  });

  it("the drilled algorithm is a way to follow from the case as set up, a last turn of the top aside", async () => {
    for (const set of SETS) {
      const list = setupListOf(set, null)!;
      for (const c of caseList(set).cases()) {
        const alg = getDefaultVariant(c)!.alg;
        for (const state of caseStates(list, c, seeded(17)).slice(0, 16)) expect(waysToDo({ list, frame: IDENTITY_FRAME, caseState: state }, alg).length).toBeGreaterThan(0);
      }
    }
  });

  it("an Ortega OLL in the turns the cube reports, whatever it is written in: told as the drilled algorithm, and followed move by move", async () => {
    const list = setupListOf("2x2-ortega-oll", null)!;
    let told = 0;
    let other = 0;
    for (const c of caseList("2x2-ortega-oll").cases()) {
      const algs = c.algList.map((v) => v.alg);
      const setup = (await planCaseSetup(list, c, IDENTITY_FRAME, solvedState(), pocketSetupSolver, seeded(23)))!;
      for (const [drilled, alg] of algs.entries())
        for (const way of waysToDo(setup, alg)) {
          const reported = toFaceTurns(way.notation, way.target.frame, { pocket: true }).moves;
          if (!toFaceTurns(way.notation, way.target.frame).moves.every((m) => "RUF".includes(m.family))) other++;
          const made = quarters(reported);
          expect(doneAfter(setup, made)).toBeLessThanOrEqual(made.length);
          // (Done where the top is one colour: the turns up to there. Another of the case's algorithms that is the same turns is as good an answer.)
          const match = matchCase(setup, algs, made.slice(0, doneAfter(setup, made)!), drilled);
          expect(match).toMatchObject({ variantIndex: drilled, hadErrors: false });
          expect(sequenceProgress(way.notation, way.target, made)).toMatchObject({ complete: true, hadErrors: false });
          told++;
        }
    }
    expect(told).toBeGreaterThan(20);
    expect(other).toBeGreaterThan(10);
  });

  it("on the cube as led to: every case has its algorithm to follow, to the last turn of the top that leaves it solved — told as that algorithm when done", async () => {
    let told = 0;
    let other = 0;
    for (const set of SETS.filter((x) => !isOrientSet(x))) {
      const list = setupListOf(set, null)!;
      for (const c of caseList(set).cases()) {
        const algs = c.algList.map((v) => v.alg);
        const drilled = c.algList.indexOf(getDefaultVariant(c)!);
        const setup = (await planCaseSetup(list, c, IDENTITY_FRAME, solvedState(), pocketSetupSolver, seeded(19)))!;
        // (One whose algorithm turns the cube over has the side made on top: any hold is tried.)
        const ways = waysToDo(setup, algs[drilled]!);
        expect(ways.length).toBeGreaterThan(0);
        // Every algorithm of the case that can be followed ends solved — one with an x or a z in it too.
        for (const alg of algs) for (const way of waysToDo(setup, alg)) expect(isPocketSolved(applyMoves(setup.caseState, toFaceTurns(way.notation, way.target.frame).moves))).toBe(true);
        for (const way of ways) {
          const turns = toFaceTurns(way.notation, way.target.frame).moves;
          expect(isPocketSolved(applyMoves(setup.caseState, turns))).toBe(true);
          // In the turns the cube reports — R, U and F only, whatever the algorithm is written in: followed to the end, and the drilled algorithm's.
          const reported = toFaceTurns(way.notation, way.target.frame, { pocket: true }).moves;
          expect(reported.every((m) => "RUF".includes(m.family))).toBe(true);
          if (!turns.every((m) => "RUF".includes(m.family))) other++;
          const made = quarters(reported);
          expect(doneAfter(setup, made)).toBe(made.length);
          expect(matchCase(setup, algs, made, drilled)).toMatchObject({ variantIndex: drilled, hadErrors: false });
          // Move by move too: never off it, each written move done in turn.
          const progress = sequenceProgress(way.notation, way.target, made)!;
          expect(progress).toMatchObject({ complete: true, hadErrors: false });
          expect(wayFollowed(ways, made)).not.toBeNull();
          told++;
        }
      }
    }
    expect(told).toBeGreaterThan(800);
    // (Many ways are written with an L, a D or a B somewhere, or held so.)
    expect(other).toBeGreaterThan(200);
  });

  it("from a cube that isn't solved too: any of the case's algorithms, in any hold, is told as that one — the top's last turns come as whichever face the cube then calls it", async () => {
    let told = 0;
    let lastElsewhere = 0;
    let twins = 0;
    let slips = 0;
    const missed: string[] = [];
    for (const seed of [11, 13]) {
      const from = pocketScramble({ random: seeded(seed) }).state;
      for (const set of SETS.filter((x) => !isOrientSet(x))) {
        const list = setupListOf(set, null)!;
        for (const c of caseList(set).cases()) {
          const algs = c.algList.map((v) => v.alg);
          const setup = (await planCaseSetup(list, c, IDENTITY_FRAME, from, pocketSetupSolver, seeded(5)))!;
          // Each algorithm's ways, with their turns as the cube reports them and whether they end on the top's last turn.
          const ways = algs.map((alg) =>
            waysToDo(setup, alg).map((way) => ({
              way,
              made: quarters(toFaceTurns(way.notation, way.target.frame, { pocket: true }).moves),
              endsOnTop: toFaceTurns(way.notation, way.target.frame).moves.at(-1)!.family === way.target.frame.face.U,
            })),
          );
          for (const index of algs.keys())
            for (const { way, made, endsOnTop: topLast } of ways[index]!) {
              // (The attempt ends where the cube is solved: now and then a turn or two before the way's end.)
              const attempt = made.slice(0, doneAfter(setup, made)!);
              if (attempt.at(-1)![0] !== "U" && topLast) lastElsewhere++;
              const match = matchCase(setup, algs, attempt, index);
              expect(match.hadErrors, `${set} ${c.name} ${way.notation}`).toBe(false);
              // That algorithm — or one of the case's that is the same turns to the cube (written with the cube turned first).
              const same = (other: number) => ways[other]!.some((w) => w.made.join(" ") === made.join(" "));
              if (match.variantIndex !== index) {
                expect(match.variantIndex, `${set} ${c.name} ${way.notation}`).not.toBeNull();
                expect(same(match.variantIndex!), `${set} ${c.name} ${way.notation}`).toBe(true);
                twins++;
              }
              expect(sequenceProgress(way.notation, way.target, made)).toMatchObject({ complete: true, hadErrors: false });
              told++;
              // A slip is a slip all the same. The algorithm's own last turn made back and forth first:
              const last = attempt.at(-1)!;
              const back = last.endsWith("'") ? last[0]! : `${last}'`;
              // (a quarter turn: half of a half turn back and forth is that half turn still)
              // (and an algorithm that doesn't tilt the cube: after an x the top's turns have another name)
              // (and not where another of the case's algorithms is these very turns with the top's last turn at their end — held another way, as TCLL's are: that turn is the top's then, free to go back and forth)
              const twinEndsOnTop = () => ways.some((others, k) => k !== index && others.some((w) => w.endsOnTop && w.made.slice(0, attempt.length).join(" ") === attempt.join(" ")));
              // (nor where the cube itself calls that last turn the top's — a turn of the back after the cube was turned round, say: the top's last turn to it)
              if (!topLast && last[0] !== "U" && attempt.at(-2) !== last && !/[xz]/.test(way.notation) && !twinEndsOnTop()) {
                if (!matchCase(setup, algs, [...attempt.slice(0, -1), back, last, last], index).hadErrors) missed.push(`${set} ${c.name} ${way.notation}`);
                slips++;
              }
            }
        }
      }
    }
    expect(told).toBeGreaterThan(5000);
    expect(lastElsewhere).toBeGreaterThan(0);
    expect(twins).toBe(0);
    expect(slips).toBeGreaterThan(1000);
    // One slip in some hundreds goes unseen: a case that looks the same from two sides (TCLL− Two-Face 2), where the turn back is read as another of its algorithms' own.
    expect(missed.every((m) => m.startsWith("2x2-tcll-minus Two-Face 2 ")), missed.join("; ")).toBe(true);
    expect(missed.length, missed.join("; ")).toBeLessThanOrEqual(1);
  }, 120_000);

  it("Ortega's OLL comes up with no side whole but the one it is over", () => {
    const list = setupListOf("2x2-ortega-oll", null)!;
    for (const c of caseList("2x2-ortega-oll").cases())
      for (const s of caseStates(list, c, seeded(23))) {
        const f = pocketFacelets(s);
        expect([0, 1, 2, 3, 4, 5].filter((side) => /^(.)\1{3}$/.test(f.slice(side * 4, side * 4 + 4)))).toEqual([3]);
        expect(f.slice(12, 16)).toBe("DDDD");
      }
  });

  it("an algorithm edited into one that isn't the case's can't be set up", () => {
    const cll = caseList("2x2-cll").cases()[0]!;
    const edited = (alg: string) => ({ ...cll, algList: [{ ...getDefaultVariant(cll)!, alg, isDefault: true }] });
    expect(caseStates(setupListOf("2x2-cll", null)!, edited("R U R' U'"), seeded(1))).toEqual([]);
    expect(caseStates(setupListOf("2x2-ortega-oll", null)!, edited("R U R' U' R U2 R'"), seeded(1))).toEqual([]);
    expect(caseStates(setupListOf("2x2-cll", null)!, edited("not moves"), seeded(1))).toEqual([]);
  });

  it("an attempt not told to be an algorithm: the drilled one's by its turns — a slip with far more, another way with far fewer", () => {
    const sune = "R U R' U R U2 R'"; // 7 turns
    const turns = (n: number) => Array.from({ length: n }, (_, i) => "RF"[i % 2]!);
    expect([4, 5, 7, 10, 11, 12].map((n) => pocketAttempt(sune, turns(n)))).toEqual(["other", "clean", "clean", "clean", "clean", "slipped"]);
    // Four over at the least: a five-turn algorithm.
    expect([8, 9].map((n) => pocketAttempt("R2 U2 R' U2 R2", turns(n)))).toEqual(["clean", "slipped"]);
    // Turns of the top at the ends are the position's; turns taken back aren't turns of it.
    expect(pocketAttempt(sune, ["U", "U", ...turns(11), "U'"])).toBe("clean");
    expect(pocketAttempt(sune, ["R", "R'", "F", "F'", ...turns(11)])).toBe("clean");
    expect(pocketAttempt("not an algorithm", ["R"])).toBe("other");
  });
});
