import { describe, expect, it } from "bun:test";
import "../testSetup";
import { type State, applyMoves, formatAlg, invert, parseAlg, solvedState, statesEqual, toFaceTurns, unreframe } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { recognizeCmll } from "@wodzik/cubecore/roux";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { canonical } from "./turns";
import { type CaseSetup, type SetupList, caseStates, doneAfter, matchCase, planCaseSetup, setupListOf, stepDone, usualBottom, wayFollowed, waysOf, waysToDo } from "./caseSetup";
import { sequenceProgress } from "./cubecoreSequence";
import { frameForBottom } from "./trainerCatalog";

const frame = frameForBottom("U");
const LISTS: [string, string | null][] = [["oll", null], ["pll", null], ["cmll", null], ["f2l", "front-right"], ["f2l", "front-left"], ["f2l", "back-right"], ["f2l", "back-left"]];
const quarter = (alg: string, hold = frame): string[] =>
  toFaceTurns(alg, hold).moves.flatMap((m) => (m.amount === 2 ? [formatAlg([{ ...m, amount: 1 }]), formatAlg([{ ...m, amount: 1 }])] : [formatAlg([m])]));
const setupOf = (list: SetupList, state: State): CaseSetup => ({ list, frame, caseState: unreframe(state, frame) });
const caseOf = (group: string, name: string, sub: string | null = null) => caseList(group, sub).cases().find((c) => c.name === name)!;
/** The case one U turn (as held) short of `alg`'s own angle. */
const at = (list: SetupList, alg: string, auf = ""): CaseSetup => setupOf(list, applyMoves(solvedState(), invert(toFaceTurns(`${auf} ${alg}`).moves)));

describe("the state a case is set up in", () => {
  for (const [group, sub] of LISTS)
    it(`every case of ${group} ${sub ?? ""} can be set up, and its default algorithm solves it`, () => {
      const list = setupListOf(group, sub)!;
      for (const c of caseList(group, sub).cases()) {
        const states = caseStates(list, c);
        expect(states.length, c.name).toBeGreaterThan(0);
        for (const s of states.slice(0, 4)) {
          const setup = setupOf(list, s);
          expect(stepDone(setup, setup.caseState), c.name).toBe(false);
          if (group === "oll") expect(recognizeOll(s)?.id).toBe(c.name);
          if (group === "pll") expect(recognizePll(s)?.id).toBe(c.name);
          if (group === "cmll") expect((recognizeCmll(s) as { id: string }).id).toBe(c.name);
          expect(waysToDo(setup, getDefaultVariant(c)!.alg).length, c.name).toBeGreaterThan(0);
        }
      }
    });

  it("comes up at every angle", () => {
    const list = setupListOf("pll", null)!;
    const angles = new Set<string>();
    for (const r of [0, 0.3, 0.6, 0.9]) angles.add(recognizePll(caseStates(list, caseOf("pll", "T"), () => r)[0])!.preAuf);
    expect(angles.size).toBe(4);
  });

  it("takes the shortest way there", async () => {
    const list = setupListOf("oll", null)!;
    let n = 0;
    const lengths = [9, 5, 7];
    const seen: State[] = [];
    const solver = { solveBetween: async (_from: State, to: State) => (seen.push(to), parseAlg(Array(lengths[n++] ?? 12).fill("R").join(" "))) };
    const plan = await planCaseSetup(list, caseOf("oll", "OLL 27"), frame, solvedState(), solver);
    expect(statesEqual(plan!.caseState, seen[1])).toBe(true);
  });

  it("other lists aren't set up", () => {
    expect(setupListOf("zbll", "u")).toBeNull();
    expect(setupListOf("f2l", null)).toBeNull();
    expect(setupListOf("advanced-f2l", "front-right")).toBeNull();
  });
});

describe("which algorithm did it", () => {
  const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
  const F2 = "F R U' R' U' R U R' F' R U R' U' R' F R F'"; // Y perm: not a T
  const list: SetupList = { set: "pll" };

  it("the algorithm after an AUF, however the AUF was turned", () => {
    const setup = at(list, T, "U2");
    for (const auf of ["U2", "U' U'", "U U' U2"]) {
      const moves = [...quarter(auf), ...quarter(T)];
      expect(doneAfter(setup, moves)).toBe(moves.length);
      expect(matchCase(setup, [F2, T], moves)).toEqual({ variantIndex: 1, hadErrors: false, auf: quarter(auf).length });
    }
  });

  it("the cube turned as a whole instead of an AUF", () => {
    const setup = at(list, T, "U");
    const holds = ["y", "y'", "y2"].map((y) => quarter(`${y} ${T}`)).filter((m) => doneAfter(setup, m) !== null);
    expect(holds.length).toBe(1);
    expect(matchCase(setup, [T], holds[0])).toEqual({ variantIndex: 0, hadErrors: false, auf: 0 });
    const f = wayFollowed(waysToDo(setup, T), holds[0].slice(0, 5))!;
    expect(sequenceProgress(f.notation, f.target, holds[0].slice(0, 5))!.undo).toEqual([]);
  });

  it("a slip doesn't lose the way the cube is held", () => {
    const setup = at(list, T, "U");
    const ways = waysToDo(setup, T);
    const moves = ["y", "y'", "y2"].map((y) => quarter(`${y} ${T}`)).find((m) => doneAfter(setup, m) !== null)!.slice(0, 6);
    const way = wayFollowed(ways, moves);
    expect(way).not.toBe(ways[0]);
    expect(wayFollowed(ways, [...moves, "B"])).toBe(way);
  });

  it("another of the case's algorithms is followed too, and none for your own way", () => {
    const c = caseOf("pll", "T");
    const setup = at(list, T, "U");
    const ways = waysToDo(setup, T);
    let asked = 0;
    expect(wayFollowed([], [], () => ways)).toBeNull(); // the drilled one doesn't solve it: no other in its place
    const others = () => (asked++, waysOf(setup, c.algList.map((v) => v.alg)));
    expect(wayFollowed(ways, quarter(`U ${T}`).slice(0, 5), others)).toBe(ways[0]);
    expect(asked).toBe(0);
    const other = others().find((w) => !sequenceProgress(ways[0].notation, ways[0].target, quarter(w.notation, w.target.frame)) || quarter(w.notation, w.target.frame)[1][0] !== quarter(`U ${T}`)[1][0])!;
    const moves = quarter(other.notation, other.target.frame);
    const way = wayFollowed(ways, moves, others)!;
    expect(sequenceProgress(way.notation, way.target, moves)!.undo).toEqual([]);
    expect(wayFollowed(ways, quarter("F D2 L B' R2 D"), others)).toBeNull();
  });

  it("a slip taken back is an error in the same algorithm, on the opposite face too", () => {
    const setup = at(list, T, "U");
    const moves = quarter(T);
    for (const slip of [["U", "U'"], ["R", "L", "R'", "L'"]]) {
      const done = [...quarter("U"), ...moves.slice(0, 4), ...slip, ...moves.slice(4)];
      expect(matchCase(setup, [F2, T], done.slice(0, doneAfter(setup, done)!))).toEqual({ variantIndex: 1, hadErrors: true, auf: 1 });
    }
  });

  it("another way than the case's algorithms is none of them", () => {
    const setup = at(list, T);
    const other = "R U R' U' R' F R2 U' R' U R U R' F'"; // not T
    const own = [...quarter(other), ...quarter(formatAlg(invert(parseAlg(other)))), ...quarter("y2"), ...quarter("D R2 R2 D'")];
    expect(matchCase(setup, [F2], [...own, ...quarter(T)]).variantIndex).toBeNull();
  });

  it("an algorithm that starts with a U turn, merged into the AUF", () => {
    const list: SetupList = { set: "f2l", slot: "FR" };
    const alg = "U R U' R'";
    expect(matchCase(at(list, alg), [alg], quarter(alg))).toEqual({ variantIndex: 0, hadErrors: false, auf: 0 });
    const setup = at(list, alg, "U2");
    const merged = [...quarter("U'"), ...quarter("R U' R'")];
    expect(doneAfter(setup, merged)).toBe(merged.length);
    expect(matchCase(setup, [alg], merged)).toEqual({ variantIndex: 0, hadErrors: false, auf: 1 });
    expect(waysToDo(setup, alg)[0].notation).toBe("U' R U' R'");
  });

  it("a first turn of the top face written with a rotation or a slice, merged into the AUF", () => {
    for (const alg of ["z R' F' B' R2 F B R' U R' D R2 U' R D' z'", "E R U R' F' R U R' U' R' F R2 U' R' z M' z'"])
      for (const auf of ["", "U", "U2", "U'"]) {
        const setup = at(list, alg, auf);
        const moves = canonical(parseAlg(quarter(`${auf} ${alg}`).join(" "))).map((m) => formatAlg([m]));
        const m = matchCase(setup, [alg], moves.slice(0, doneAfter(setup, moves)!));
        expect([m.variantIndex, m.hadErrors], `${auf} ${alg}`).toEqual([0, false]);
      }
  });

  it("a long solve of your own is none of them, at once; the longest algorithm still matches", () => {
    const c = caseOf("pll", "H");
    const l = setupListOf("pll", null)!;
    const algs = c.algList.map((v) => v.alg);
    const long = Array.from({ length: 120 }, (_, i) => ["F", "D", "L", "B'", "R", "U"][(i * 5 + (i >> 2)) % 6]);
    const setup = setupOf(l, caseStates(l, c)[0]);
    const t0 = performance.now();
    expect(matchCase(setup, algs, long).variantIndex).toBeNull();
    expect(performance.now() - t0).toBeLessThan(200);
    let checked = 0;
    for (const [group, sub] of LISTS)
      for (const k of caseList(group, sub).cases())
        k.algList.forEach((v, i) => {
          if (quarter(v.alg).length < 40) return;
          const li = setupListOf(group, sub)!;
          const s = setupOf(li, caseStates(li, k)[0]);
          const way = waysToDo(s, v.alg)[0];
          if (!way) return;
          const moves = quarter(way.notation, way.target.frame);
          expect(matchCase(s, k.algList.map((x) => x.alg), moves.slice(0, doneAfter(s, moves)!), i).variantIndex, v.alg).toBe(i);
          checked++;
        });
    expect(checked).toBeGreaterThan(0);
  });

  it("a slice or a wide move in the algorithm", () => {
    for (const [group, name] of [["pll", "Ua"], ["oll", "OLL 57"], ["oll", "OLL 1"], ["cmll", "O Diagonal"]] as const) {
      const c = caseOf(group, name);
      const l = setupListOf(group, null)!;
      const algs = c.algList.map((v) => v.alg);
      const setup = setupOf(l, caseStates(l, c)[0]);
      algs.slice(0, 25).forEach((alg, i) => {
        const f = waysToDo(setup, alg)[0];
        if (!f) return;
        const moves = quarter(f.notation, f.target.frame);
        const done = doneAfter(setup, moves);
        expect(done, alg).not.toBeNull();
        const m = matchCase(setup, algs, moves.slice(0, done!), i);
        expect([m.variantIndex, m.hadErrors], alg).toEqual([i, false]);
      });
    }
  });

  it("stops at the move the step was done, whatever came after", () => {
    const setup = at(list, T);
    expect(doneAfter(setup, [...quarter(T), frame.face.U])).toBe(quarter(T).length);
  });
});

it("cancels what was taken back", () => {
  expect(formatAlg(canonical(parseAlg("R L R' U U' L' F F")))).toBe("F2");
});

it("the colour built on most in the latest solves of the method", () => {
  const solve = (method: "CFOP" | "Roux", face: string) => ({ method, cfop: [{ stage: "cross", moveIndex: 3, timestampMs: 0, detail: face }], roux: [{ stage: "fb", moveIndex: 3, timestampMs: 0, detail: `${face}L` }] }) as never;
  expect(usualBottom([solve("CFOP", "D"), solve("CFOP", "U"), solve("CFOP", "U"), solve("Roux", "D")], "CFOP")).toBe("U");
  expect(usualBottom([solve("CFOP", "U"), solve("Roux", "D")], "Roux")).toBe("D");
  expect(usualBottom([], "CFOP")).toBeNull();
});
