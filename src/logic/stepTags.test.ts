import { describe, expect, it } from "bun:test";
import { type Move, simplify, applyMoves, checks, formatAlg, frameFor, invert, parseAlg, solvedState, toFaceTurns, transformMoves, view } from "@wodzik/cubecore/core";
import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { f2lStage } from "@wodzik/cubecore/analyze";
import { STAGES, seededRandom, stageSolver } from "@wodzik/cubecore/solve";
import type { MoveRecord } from "../types/session";
import type { SolveRecord } from "../types/solve";
import { caseList } from "../services/caseList";
import { SLOT_SUBGROUP, solveCases } from "./solveCases";
import { cfopStageDetector, computeStageBoundaries, startStateOf } from "./stageDetection/methodTracker";
import { computeStageTimings } from "./stageDetection/stageTiming";
import { gripAt } from "./solveRotations";
import { setAlgorithmKey, isAlgorithm, solverRequests, stepVerdicts } from "./stepTags";
import { algCost } from "./algCost";

const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const PAIR = F2L_CASES[0].algs.FR;

/** A solve of `segments` as a smart cube reports it (quarter face turns, `gap` ms apart), from the scramble that undoes them. */
function solveOf(segments: string[], { gap = 100, pauses = {} as Record<number, number>, scramble: from = undefined as string | undefined } = {}) {
  let t = 0;
  const all: Move[] = [];
  const moves: MoveRecord[] = [];
  segments.forEach((s, n) => {
    t += pauses[n] ?? 0;
    for (const m of toFaceTurns(s).moves) {
      all.push(m);
      const quarter = { ...m, amount: m.amount === 2 ? 1 : m.amount } as Move;
      for (let k = 0; k < (m.amount === 2 ? 2 : 1); k++) moves.push({ move: formatAlg([quarter]), relativeMs: (t += gap) } as MoveRecord);
    }
  });
  const scramble = from ?? formatAlg(invert(all));
  const record = { id: `t-${Math.random()}`, scramble, moves, method: "CFOP", tps: (all.length * 1000) / t } as unknown as SolveRecord;
  record.cfop = computeStageBoundaries(cfopStageDetector, moves, startStateOf(scramble));
  const timings = computeStageTimings(cfopStageDetector.stages, record.cfop, moves);
  return { record, boundaries: record.cfop, timings, cases: solveCases(record, "CFOP") };
}
type Solve = ReturnType<typeof solveOf>;
const verdicts = (s: Solve, solved = {}, grips = {}) => stepVerdicts(s.record, s.boundaries, s.timings, s.cases, solved, grips);

describe("stepVerdicts", () => {
  it("every reference does its stage, and the set's shortest is no longer than what was done with it", () => {
    const s = solveOf([PAIR, SUNE, T_PERM]);
    const v = verdicts(s);
    for (const stage of ["f2l-4", "oll", "pll"]) {
      expect(v[stage].reference).not.toBeNull();
      expect(v[stage].count).toBeGreaterThanOrEqual(v[stage].reference!.length);
      expect(v[stage].count - v[stage].reference!.length).toBe(v[stage].over);
    }
    expect(v.oll).toMatchObject({ count: 7, over: 0, moveTag: "clean" });
  });

  it("an algorithm of the set longer than its shortest: +N, never a detour", () => {
    const s = solveOf([PAIR, SUNE, T_PERM]);
    for (const v of Object.values(verdicts(s))) expect(v.moveTag).not.toBe("detour");
  });

  it("a long way round: a detour", () => {
    // Sune in three goes: the OLL done by a much longer sequence of its own.
    const s = solveOf([PAIR, `${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM]);
    const v = verdicts(s).oll;
    expect(v.count).toBeGreaterThan(v.reference!.length * 1.6);
    expect(v.moveTag).toBe("detour");
  });

  it("with a turning hand: each way has its cost, and the easiest is the set's cheapest that does the step", () => {
    const s = solveOf([PAIR, `${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM]);
    const without = verdicts(s).oll;
    expect(without.easiest).toBeNull();
    expect(without.reference!.cost).toBeUndefined();
    const v = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "right").oll;
    // The tag is the moves' own: the same with or without a hand.
    expect(v.moveTag).toBe(without.moveTag);
    expect(v.over).toBe(without.over);
    expect(v.reference!.cost).toBeGreaterThan(0);
    expect(v.easiest!.cost).toBeLessThanOrEqual(v.reference!.cost!);
    // It does the step from where it began.
    const start = startStateOf(s.record.scramble);
    const before = s.record.moves.slice(0, s.timings.find((t) => t.stage === "oll")!.startMoveIndex!).map((m) => m.move).join(" ");
    const at = applyMoves(applyMoves(start, parseAlg(before)), toFaceTurns(transformMoves(v.easiest!.moves, v.easiest!.hold)).moves);
    expect(checks.topOriented(at)).toBe(true);
  });

  it("the easiest of the last layer is written as the shortest is: no rotation where a U turn does", () => {
    // The OLL begun with a U turn (a Sune from another side), and done the long way round.
    for (const auf of ["U", "U2", "U'"]) {
      const s = solveOf([PAIR, `${auf} ${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM]);
      const v = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "right").oll;
      expect(v.easiest, auf).not.toBeNull();
      // (An OLL is met from every side by a U turn alone.)
      expect(v.easiest!.moves.some((m) => m.family === "y"), `${auf}: ${formatAlg(v.easiest!.moves)}`).toBe(false);
      expect(v.easiest!.cost).toBeLessThanOrEqual(v.reference!.cost!);
    }
  });

  it("the shortest and the easiest of one algorithm are known as one, however each is led to", () => {
    // The OLL begun without a U turn: the shortest is written from its side with a y, the easiest with a U turn.
    const s = solveOf([PAIR, `${SUNE} U ${SUNE} U' ${SUNE}`, T_PERM]);
    const v = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "right").oll;
    expect(v.reference!.of).toBeDefined();
    // (An OLL has algorithms that cost less than its shortest, or the two are one: either way each knows its own.)
    expect(v.easiest!.of).toBeDefined();
    expect(v.easiest!.cost === v.reference!.cost ? v.easiest!.of === v.reference!.of : v.easiest!.of !== v.reference!.of).toBe(true);
    expect(isAlgorithm(v.reference!, formatAlg(v.reference!.moves))).toBe(true);
    expect(setAlgorithmKey(`(U) ${SUNE} U2`)).toBe(setAlgorithmKey(SUNE));
    // The left hand has an easiest of its own to find.
    const left = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "left").oll;
    expect(left.easiest!.cost).toBe(algCost(formatAlg(left.easiest!.moves), "last-layer", "left")!);
  });

  it("a pair done with its slot's own algorithm is that algorithm, whichever slot's set the line was found through", () => {
    // Every case's front-left algorithm, with two turns wasted first (so there is something to offer).
    let offered = 0;
    for (const kase of F2L_CASES.slice(0, 12)) {
      const alg = kase.algs.FL;
      const s = solveOf([`U U' ${alg}`, SUNE, T_PERM]);
      const stage = Object.keys(s.cases).find((k) => s.cases[k].kind === "f2l" && s.cases[k].name !== "skip" && s.cases[k].name !== "other");
      if (!stage) continue;
      const v = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "right")[stage];
      if (!v?.easiest || formatAlg(v.easiest.moves) !== formatAlg(simplify(parseAlg(alg)))) continue;
      offered++;
      expect(isAlgorithm(v.easiest, alg), `${kase.id}: ${alg} / of ${v.easiest.of}`).toBe(true);
    }
    expect(offered).toBeGreaterThan(0);
  });

  it("a pair's easiest: the whole line is costed, the way to the algorithm too", () => {
    const s = solveOf([`${PAIR} U U' U U'`, SUNE, T_PERM]);
    const v = stepVerdicts(s.record, s.boundaries, s.timings, s.cases, {}, {}, "right")["f2l-4"];
    expect(v.easiest).not.toBeNull();
    expect(v.easiest!.cost).toBe(algCost(formatAlg(v.easiest!.moves), "whole", "right")!);
    expect(v.easiest!.preAufTurns).toBeUndefined();
  });

  it("M slices count once: the H perm with M2 is clean, though the cube reports twice the turns", () => {
    const s = solveOf(["M2 U M2 U2 M2 U M2"]);
    const v = verdicts(s).pll;
    expect(s.cases.pll).toMatchObject({ name: "H" });
    expect(v.count).toBe(7);
    expect(v.moveTag).toBe("clean");
    expect(v.reference!.moves.some((m) => m.family === "M")).toBe(false);
    expect(v.sliceAlg).toBeNull();
  });

  it("H without slices: the shorter one with M is only mentioned", () => {
    const v = verdicts(solveOf(["R L U2 R' L' F' B' U2 F B"])).pll;
    expect(v.count).toBe(10);
    expect(v.reference!.moves.some((m) => m.family === "M")).toBe(false);
    expect(v.sliceAlg?.length).toBe(7);
  });

  it("time tags: no pause, and a stumble", () => {
    const s = solveOf([PAIR, SUNE, T_PERM], { pauses: { 1: 6000 } });
    const v = verdicts(s);
    expect(v.oll.timeTags).toEqual(["stumble"]);
    expect(v.pll.timeTags).toEqual(["no-pause"]);
  });

  it("the cross on another face: the same verdicts", () => {
    const onU = (alg: string) => formatAlg(transformMoves(parseAlg(alg), frameFor("U")));
    const a = verdicts(solveOf([PAIR, SUNE, T_PERM]));
    const b = verdicts(solveOf([onU(PAIR), onU(SUNE), onU(T_PERM)]));
    for (const stage of ["f2l-4", "oll", "pll"]) expect({ ...b[stage], reference: b[stage].reference!.length }).toMatchObject({ count: a[stage].count, over: a[stage].over, reference: a[stage].reference!.length });
  });
});

describe("which algorithm was done", () => {
  /** `raw` face turns exactly as reported. */
  it("an M2 reported R L' L' R is one move", () => {
    // As reported: after an odd number of M2s, the U you turn is the cube's D.
    const m2 = "R L' L' R";
    const s = solveOf([`${m2} D ${m2} U2 ${m2} D ${m2}`]);
    expect(s.cases.pll?.name).toBe("H");
    expect(verdicts(s).pll).toMatchObject({ count: 7, moveTag: "clean" });
  });

  it("a slice algorithm whose effect another one shares, listed before it: still counted by its slices", () => {
    const s = solveOf(["r U R' U' M U2 R U2 R'", T_PERM]);
    expect(verdicts(s).oll.count).toBe(9);
  });

  it("a set algorithm ending in a U under an x or z is whole", () => {
    const s = solveOf(["z M U' M U2 M' U' M' U' M' U2 M U' z'", SUNE]);
    const v = Object.values(verdicts(s)).find((x) => x.count === 12);
    expect(v).toBeDefined();
    expect(v!.moveTag).not.toBe("detour");
    const pll = solveOf(["x L U R' U' L' U R U' x'", T_PERM]);
    for (const x of Object.values(verdicts(pll))) expect(x.moveTag).not.toBe("detour");
  });

  it("after a setup, M' next to a plain spelling of the same turns counts once", () => {
    const s = solveOf([`${T_PERM} r U R' U' M U R U' R'`]);
    const v = verdicts(s).oll;
    expect(v.count).toBe(14 + 9);
  });

  it("a verdict takes a few ms, also with slices in it", () => {
    const s = solveOf(["M2 U M2 U2 M2 U M2"]);
    verdicts(s);
    const from = performance.now();
    for (let i = 0; i < 5; i++) verdicts(s);
    expect((performance.now() - from) / 5).toBeLessThan(60);
  });

  it("wandering to a PLL's effect isn't its algorithm: a detour", () => {
    const u = "R U' R U R U R U' R' U' R2";
    const s = solveOf([`${u} U2 ${u} U ${SUNE} U R U2 R' U' R U' R'`]);
    const v = Object.values(verdicts(s)).find((x) => x.count > 25);
    expect(v?.moveTag).toBe("detour");
  });

  it("no 'no pause' on a solve's first step", () => {
    expect(verdicts(solveOf([SUNE, T_PERM])).oll.timeTags).not.toContain("no-pause");
  });
});

describe("a pair from another side", () => {
  const every = (["FR", "FL", "BL", "BR"] as const).flatMap((slot) => caseList("f2l", SLOT_SUBGROUP[slot]).cases().slice(0, 4).flatMap((k) => k.algList.slice(0, 2).map((v) => ({ slot, alg: v.alg.replace(/[()]/g, " ") }))));

  it("every set algorithm, from every side: never brilliant or a detour, and no longer than it is", () => {
    for (const { alg } of every)
      for (const y of ["", "y", "y2", "y'"]) {
        const s = solveOf([`${y} ${alg}`, SUNE]);
        const stage = Object.keys(s.cases).find((k) => k.startsWith("f2l") && s.cases[k].kind === "f2l" && !["skip", "other"].includes(s.cases[k].name));
        if (!stage) continue;
        const v = verdicts(s)[stage];
        const tag = `${y} ${alg}: ${s.cases[stage].name} ${v.count}/${v.reference?.length} ${v.moveTag}`;
        expect(v.reference, tag).not.toBeNull();
        expect(v.moveTag === "brilliant" || v.moveTag === "detour", tag).toBe(false);
      }
  }, 30_000);

  it("the algorithm's own U turn merges with the AUF, across a y", () => {
    // F2L 1 in FL, a U2 away: "y' R U2 R'" is there, not just "U' F U' F'".
    const s = solveOf([formatAlg(toFaceTurns("y' R U2 R'").moves), SUNE]);
    const v = verdicts(s)["f2l-4"];
    expect(v.reference!.length).toBe(3);
    expect(v.moveTag).toBe("clean");
  });
});

describe("the side it was done from", () => {
  it("a y instead of the U turn isn't brilliant, a U turn instead of the y isn't +1", () => {
    for (const y of ["", "y", "y'", "y2"]) {
      const v = verdicts(solveOf([`${y} ${SUNE}`, T_PERM])).oll;
      expect(v).toMatchObject({ count: 7, over: 0, moveTag: "clean" });
    }
    for (const auf of ["U", "U2", "U'"]) {
      const v = verdicts(solveOf([`${auf} ${SUNE}`, T_PERM])).oll;
      expect(v).toMatchObject({ count: 8, preAufTurns: 1, over: 0, moveTag: "clean" });
      expect(v.reference).toMatchObject({ length: 8, preAufTurns: 1 });
    }
  });

  it("the U turns before a last-layer algorithm are its pre-AUF", () => {
    expect(verdicts(solveOf([SUNE, T_PERM])).oll).toMatchObject({ count: 7, preAufTurns: 0, direct: null });
    // U U comes as one U2: one move of pre-AUF, the algorithm still as short as it gets.
    expect(verdicts(solveOf([`U U ${SUNE}`, T_PERM])).oll).toMatchObject({ count: 8, preAufTurns: 1, over: 0, moveTag: "clean" });
    // A pair's U turn is no pre-AUF.
    expect(verdicts(solveOf([`U ${PAIR}`, SUNE]))["f2l-4"]?.preAufTurns ?? 0).toBe(0);
  });

  it("a needless U2 before a case that looks the same from behind: its algorithm is offered as it is", () => {
    const H = "R U2 R' U' R U R' U' R U' R'";
    const grip = gripAt("", [{ kind: "rotation", move: "y", t: 0, after: 0 }], 0)!;
    const v = verdicts(solveOf([`U2 ${H}`, T_PERM]), {}, { oll: grip }).oll;
    expect(v).toMatchObject({ count: 12, preAufTurns: 1, over: 0, moveTag: "clean" });
    expect(v.direct?.length).toBe(11);
    expect(verdicts(solveOf([H, T_PERM]), {}, { oll: grip }).oll.direct).toBeNull();
    // The grip unknown (no gyroscope): "as held" would be a guess.
    expect(verdicts(solveOf([`U2 ${H}`, T_PERM])).oll.direct).toBeNull();
  });

  it("a U turn taken back is no pre-AUF: two moves too many", () => {
    expect(verdicts(solveOf([`U U' ${SUNE}`, T_PERM])).oll).toMatchObject({ count: 9, preAufTurns: 0, over: 2, direct: null });
  });

  it("an algorithm that needed no U turn first is offered, when it is no longer", () => {
    for (const auf of ["U", "U2", "U'"]) {
      const s = solveOf([`${auf} ${SUNE}`, T_PERM]);
      const { direct, reference } = verdicts(s).oll;
      if (!direct) continue;
      expect(direct.length).toBeLessThanOrEqual(reference!.length - 1);
      expect(direct.moves.length).toBe(direct.length);
      const before = applyMoves(solvedState(), parseAlg(s.record.scramble));
      expect(checks.topOriented(applyMoves(before, toFaceTurns(direct.moves, direct.hold).moves))).toBe(true);
    }
  });

  it("read in the grip it was started in: turning it so does the stage", () => {
    const s = solveOf([PAIR, SUNE, T_PERM]);
    for (const start of ["", "y", "y2"]) {
      const grip = gripAt(start, [{ kind: "rotation", move: "y", t: 0, after: 0 }], 0)!;
      const v = verdicts(s, {}, { oll: grip }).oll;
      expect(v.reference!.hold).toBe(grip);
      expect(v.reference!.length).toBe(7);
      const before = applyMoves(solvedState(), [...parseAlg(s.record.scramble), ...toFaceTurns(PAIR).moves]);
      const after = applyMoves(before, toFaceTurns(v.reference!.moves, grip).moves);
      expect(checks.topOriented(after) && checks.f2lSolved(after)).toBe(true);
    }
    expect(gripAt(undefined, [], 0)).toBeNull();
  });
});

describe("solverRequests", () => {
  /** A whole F2L from a random scramble, each step the solver's own (its pairs are often none of the sets' cases). */
  function solverSolve(seed: number, bottom: "D" | "U" | "F") {
    const random = seededRandom(seed);
    const frame = frameFor(bottom);
    let state = solvedState();
    const scramble: Move[] = [];
    for (let i = 0; i < 25; i++) scramble.push({ family: "URFDLB"[Math.floor(random() * 6)], amount: ([1, 2, -1] as const)[Math.floor(random() * 3)] } as Move);
    state = applyMoves(state, scramble);
    const slots = [...(["FR", "FL", "BL", "BR"] as const)].sort(() => random() - 0.5);
    const segments: string[] = [];
    for (let k = 0; k <= 4; k++) {
      const sol = stageSolver(k === 0 ? STAGES.cross() : cheap(f2lStage(slots.slice(0, k)))).solve(state, { frame })[0];
      state = applyMoves(state, sol);
      segments.push(formatAlg(sol));
    }
    return solveOf(segments, { scramble: formatAlg(scramble) });
  }
  /** Bounded by the FR pair's tables only (they're the slow part of the test). */
  const cheap = (d: ReturnType<typeof f2lStage>) => ({ ...d, name: `${d.name}-cheap`, groups: [[0, 1, 2, 3]] });

  it("the cross and the pairs outside the sets: the solver's answers do the stage, and are the reference", () => {
    let asked = 0;
    for (const [seed, bottom] of [[1, "D"], [2, "U"], [3, "F"], [4, "D"]] as const) {
      const s = solverSolve(seed, bottom);
      const requests = solverRequests(s.record, s.boundaries, s.timings, s.cases);
      const solved = Object.fromEntries(Object.entries(requests).map(([k, r]) => [k, stageSolver(r.stage).solve(r.state, { frame: r.frame })[0]]));
      const v = verdicts(s, solved);
      expect(v.cross.reference!.length).toBe(v.cross.count);
      for (const [stage, r] of Object.entries(requests)) {
        const after = view(applyMoves(r.state, solved[stage]!), r.frame);
        expect(checks.crossSolved(after)).toBe(true);
        if (stage === "cross") continue;
        asked++;
        expect(checks.solvedPairs(after)).toEqual(expect.arrayContaining([...checks.solvedPairs(view(r.state, r.frame)), "FR"]));
        expect(v[stage].reference!.length).toBeLessThanOrEqual(v[stage].count);
        // Said in the grip shown, it's the same turns.
        expect(formatAlg(toFaceTurns(v[stage].reference!.moves, v[stage].reference!.hold).moves)).toBe(formatAlg(solved[stage]!));
      }
    }
    expect(asked).toBeGreaterThan(0);
  }, 60_000);
});
