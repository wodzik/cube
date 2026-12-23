import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { FRAMES, applyMoves, formatAlg, invert, parseAlg, solvedState, toFaceTurns, transformMoves } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import { defaultChoices, forgetDefaultChoices, keepDefault, noteDefaultChosen } from "../services/defaultChoices";
import { acceptUsed, writeDefaultAs } from "../services/usedAlgorithms";
import type { AlgorithmCase } from "../types/algorithm";
import type { SolveRecord } from "../types/solve";
import { type LastLayerSet, algorithmKey, algorithmMark, alsoWrittenAs, turnsKey, writtenAs } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";
import { matchCase } from "./caseSetup";
import { solveCases } from "./solveCases";
import { cfopStageDetector, computeStageBoundaries, rouxStageDetector, startStateOf } from "./stageDetection/methodTracker";
import { type CaseUse, drillUses, usedAlgorithm } from "./usedAlgorithm";

const SETS: LastLayerSet[] = ["oll", "pll", "cmll"];
const Y = FRAMES.filter((f) => f.face.D === "D");
const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const caseOf = (set: LastLayerSet, name: string) => caseList(set).cases().find((c) => c.name === name)!;
const key = (set: LastLayerSet, alg: string) => algorithmKey(set, alg)!;

beforeEach(() => localStorage.clear());

describe("an algorithm by its turns", () => {
  it("every built-in one has them, and no two cases share any", () => {
    for (const set of SETS) {
      const owner = new Map<string, string>();
      for (const c of caseList(set).cases())
        for (const v of c.algList) {
          const k = algorithmKey(set, v.alg);
          expect(k, `${c.name}: ${v.alg}`).toBeTruthy();
          expect(owner.get(k!) ?? c.name).toBe(c.name);
          owner.set(k!, c.name);
        }
    }
  });

  it("the same from every side, with any AUF, a slip and slices in either order", () => {
    const want = key("pll", T);
    for (const hold of Y)
      for (const auf of ["", "U ", "U2 ", "U' "]) {
        const turned = transformMoves(parseAlg(`${auf}R U R' U' R' F F' F R2 U' R' U' R U R' F' U`), hold);
        expect(turnsKey(turned)).toBe(want);
      }
    const h = "M2 U M2 U2 M2 U M2";
    expect(turnsKey(parseAlg("L2 R2 D R2 L2 U2 L2 R2 D L2 R2"))).toBe(key("pll", h));
  });

  it("another algorithm for the case isn't it, nor is your own way", () => {
    const other = caseOf("pll", "T").algList.find((v) => key("pll", v.alg) !== key("pll", T))!;
    expect(key("pll", other.alg)).not.toBe(key("pll", T));
    expect(writtenAs("pll", caseOf("pll", "T"), turnsKey(parseAlg(`F B ${T} B' F'`)))).toEqual([]);
  });

  it("agrees with the attempt on the cube (matchCase)", () => {
    for (const [set, name] of [["pll", "Ga"], ["oll", "OLL 27"]] as const) {
      const c = caseOf(set, name);
      for (const v of c.algList.slice(0, 25)) {
        const moves = toFaceTurns(parseAlg(v.alg)).moves;
        const setup = { list: { set }, frame: Y.find((f) => f.face.F === "F")!, caseState: applyMoves(solvedState(), invert(moves)) };
        const at = matchCase(setup, c.algList.map((x) => x.alg), moves.map((m) => formatAlg([m]))).variantIndex;
        expect(at, v.alg).not.toBeNull();
        expect(key(set, c.algList[at!].alg)).toBe(key(set, v.alg));
      }
    }
  });

  it("the default stands for its other ways of writing, else the one with the fewest rotations", () => {
    const c = caseOf("pll", "T");
    const mine = getDefaultVariant(c)!;
    const twins = alsoWrittenAs("pll", c, mine);
    expect(twins.length).toBeGreaterThan(0);
    expect(writtenAs("pll", c, key("pll", mine.alg))[0].id).toBe(mine.id);
    const none = { ...c, algList: c.algList.map((v) => ({ ...v, isDefault: false })) };
    const first = writtenAs("pll", { ...none, algList: [none.algList.find((v) => key("pll", v.alg) !== key("pll", mine.alg))!, ...none.algList] }, key("pll", mine.alg));
    const rotations = first.map((v) => v.alg.match(/[xyz]/g)?.length ?? 0);
    expect(rotations[0]).toBe(Math.min(...rotations));
  });
});

describe("the algorithm really used", () => {
  const setUp = (status: "not-started" | "learning" | "learned" = "not-started") => {
    const c = structuredClone(caseOf("pll", "T"));
    const mine = getDefaultVariant(c)!;
    mine.learningStatus = status;
    const others = [...new Map(c.algList.filter((v) => key("pll", v.alg) !== key("pll", mine.alg)).map((v) => [key("pll", v.alg), v])).keys()];
    return { c, mine: key("pll", mine.alg), a: others[0], b: others[1] };
  };
  const uses = (...turns: string[]): CaseUse[] => turns.map((t, i) => ({ at: 1000 + i, turns: t }));

  it("4 of the last 5; your own way doesn't count", () => {
    const { c, mine, a, b } = setUp();
    expect(usedAlgorithm("pll", c, uses(a, a, a))).toBeNull();
    expect(usedAlgorithm("pll", c, uses(a, a, a, a))).toMatchObject({ turns: a, count: 4, of: 4 });
    expect(usedAlgorithm("pll", c, uses(mine, mine, mine, a, a, mine, a, a))).toMatchObject({ turns: a, count: 4, of: 5 });
    expect(usedAlgorithm("pll", c, uses(a, a, a, b, mine))).toBeNull();
    expect(usedAlgorithm("pll", c, uses(a, a, "own", a, "own", "own", a, "own"))).toMatchObject({ count: 4, of: 4 });
    // By when, not by the order they're given in.
    expect(usedAlgorithm("pll", c, [...uses(mine, mine, mine, mine, mine), ...[1, 2, 3, 4].map((at) => ({ at, turns: a }))])).toBeNull();
  });

  it("not while the default is being learned, once turned down, or for uses before you chose the default", () => {
    const { c, a, b } = setUp();
    expect(usedAlgorithm("pll", setUp("learning").c, uses(a, a, a, a))).toBeNull();
    expect(usedAlgorithm("pll", c, uses(a, a, a, a), { kept: [a] })).toBeNull();
    expect(usedAlgorithm("pll", c, uses(b, b, b, b), { kept: [a] })?.turns).toBe(b);
    expect(usedAlgorithm("pll", c, uses(a, a, a, a), { chosenAt: 1000 })).toBeNull();
    expect(usedAlgorithm("pll", c, uses(a, a, a, a, a), { chosenAt: 1000 })?.count).toBe(4);
  });

  it("the default itself, however written, isn't offered", () => {
    const { c, mine } = setUp();
    expect(usedAlgorithm("pll", c, uses(mine, mine, mine, mine, mine))).toBeNull();
  });

  it("drills count only when set up on the cube", () => {
    const { c, a } = setUp();
    const v = c.algList.find((x) => key("pll", x.alg) === a)!;
    v.times = [{ time: 1, hadErrors: false, at: 5 }, { time: 1, hadErrors: false, at: 6, onCube: algorithmMark("pll", v.alg) }];
    expect(drillUses("pll", c)).toEqual([{ at: 6, turns: a }]);
  });

  it("set as default: only the default changes, a not started one becomes Learned", () => {
    const { a } = setUp();
    const c = caseOf("pll", "T");
    const used = usedAlgorithm("pll", c, uses(a, a, a, a))!;
    acceptUsed({ set: "pll" }, "T", used);
    const after = caseOf("pll", "T");
    expect(getDefaultVariant(after)).toMatchObject({ id: used.variant.id, learningStatus: "learned" });
    // Every way it's written, and nothing else.
    expect(after.algList.filter((v) => v.learningStatus !== "not-started").every((v) => key("pll", v.alg) === a)).toBe(true);
    expect(usedAlgorithm("pll", after, uses(a, a, a, a))).toBeNull();
  });

  it("another way of writing the default keeps its status", () => {
    const c = caseOf("pll", "T");
    const mine = getDefaultVariant(c)!;
    caseList("pll").setLearningStatus("T", mine.id, "learning");
    const twin = alsoWrittenAs("pll", c, mine)[0];
    writeDefaultAs("pll", null, "T", twin.id);
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: twin.id, learningStatus: "learning" });
    // Back again, learned meanwhile.
    caseList("pll").setLearningStatus("T", twin.id, "learned");
    writeDefaultAs("pll", null, "T", mine.id);
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: mine.id, learningStatus: "learned" });
    expect(defaultChoices("pll").T).toBeUndefined();
  });

  it("a way of writing another algorithm picked as the default: chosen by hand, uses before it don't count", () => {
    const { a } = setUp();
    const c = caseOf("pll", "T");
    const other = c.algList.find((v) => key("pll", v.alg) === a)!;
    writeDefaultAs("pll", null, "T", other.id);
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: other.id, learningStatus: "not-started" });
    expect(defaultChoices("pll").T.chosenAt).toBeGreaterThan(0);
  });

  it("the way of writing you've worked on stands for the algorithm, and its status goes to another picked under it", () => {
    const c = caseOf("pll", "T");
    const mine = getDefaultVariant(c)!;
    const groups = new Map<string, typeof c.algList>();
    for (const v of c.algList) groups.set(key("pll", v.alg), [...(groups.get(key("pll", v.alg)) ?? []), v]);
    const [k, twins] = [...groups].find(([x, vs]) => x !== key("pll", mine.alg) && vs.length > 1)!;
    const last = writtenAs("pll", c, k).at(-1)!;
    caseList("pll").recordAttempt("T", last.id, { time: 1, hadErrors: false });
    caseList("pll").setLearningStatus("T", last.id, "learned");
    expect(writtenAs("pll", caseOf("pll", "T"), k)[0].id).toBe(last.id);
    expect(writtenAs("pll", caseOf("pll", "T"), k).every((v) => v.learningStatus === "learned")).toBe(true);
    const picked = twins.find((v) => v.id !== last.id)!;
    writeDefaultAs("pll", null, "T", picked.id);
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: picked.id, learningStatus: "learned" });
    // Older data, each with a status of its own: the furthest, for all of them.
    localStorage.setItem("alg_group_pll", JSON.stringify({ v: 2, variants: { [last.id]: { times: [], learningStatus: "learned" }, [picked.id]: { times: [], learningStatus: "learning" } } }));
    expect(caseOf("pll", "T").algList.filter((v) => v.learningStatus === "learned")).toHaveLength(1);
    const used = usedAlgorithm("pll", caseOf("pll", "T"), uses(k, k, k, k))!;
    acceptUsed({ set: "pll" }, "T", used);
    expect(writtenAs("pll", caseOf("pll", "T"), k).every((v) => v.learningStatus === "learned")).toBe(true);
  });

  it("the editor: starring another way of writing isn't a choice, rewriting the default into another algorithm is, and old attempts aren't its uses", () => {
    const list = caseList("pll");
    const c = caseOf("pll", "T");
    const mine = getDefaultVariant(c)!;
    const { a, b } = setUp();
    const alg = (k: string) => c.algList.find((v) => key("pll", v.alg) === k)!.alg;
    const twin = alsoWrittenAs("pll", c, mine)[0];
    list.update({ ...c, algList: c.algList.map((v) => ({ ...v, isDefault: v.id === twin.id })) });
    expect(defaultChoices("pll").T).toBeUndefined();
    list.setLearningStatus("T", twin.id, "learning");
    const now = caseOf("pll", "T");
    list.update({ ...now, algList: now.algList.map((v) => ({ ...v, isDefault: v.id === mine.id, learningStatus: v.id === mine.id ? ("not-started" as const) : v.learningStatus })) });
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: mine.id, learningStatus: "learning" });
    // The editor's copy is older than the star it saved: Save after it keeps the status too.
    list.setLearningStatus("T", mine.id, "learned");
    list.update({ ...now, algList: now.algList.map((v) => ({ ...v, isDefault: v.id === mine.id, learningStatus: "not-started" as const })) });
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: mine.id, learningStatus: "learned" });
    // Another algorithm you know, added in your own notation and starred at once: known.
    const theirs = c.algList.find((v) => key("pll", v.alg) === b)!;
    list.setLearningStatus("T", theirs.id, "learned");
    const again = caseOf("pll", "T");
    const mineToo = { ...mine, id: "u-too", name: "Too", alg: `y ${alg(b)}`, builtIn: undefined, isDefault: true, times: [], learningStatus: "not-started" as const };
    list.update({ ...again, algList: [...again.algList.map((v) => ({ ...v, isDefault: false })), mineToo] });
    expect(getDefaultVariant(caseOf("pll", "T"))).toMatchObject({ id: "u-too", learningStatus: "learned" });
    list.setLearningStatus("T", theirs.id, "not-started");
    list.update(again);
    // Your own one, Learned: it stays so whatever you write in it, and nothing else becomes Learned for it.
    const yours = { ...mine, id: "u-yours", name: "Yours", alg: `${alg(b)} F`, builtIn: undefined, isDefault: false, times: [], learningStatus: "learned" as const };
    list.update({ ...now, algList: [...now.algList, yours] });
    for (const text of [alg(b), alg(a), `${alg(b)} F`]) {
      list.update({ ...now, algList: [...now.algList, { ...yours, alg: text, learningStatus: "not-started" as const }] });
      const others = caseOf("pll", "T").algList.filter((v) => key("pll", v.alg) !== key("pll", mine.alg) && v.id !== yours.id);
      expect(caseOf("pll", "T").algList.find((v) => v.id === yours.id)!.learningStatus).toBe("learned");
      expect(others.every((v) => v.learningStatus === "not-started")).toBe(true);
    }
    const own = { ...mine, id: "u-own", name: "Own", alg: alg(a), builtIn: undefined, isDefault: false, times: [1, 2, 3, 4].map((at) => ({ time: 1, hadErrors: false, at, onCube: algorithmMark("pll", alg(a)) })) };
    const withOwn = { ...c, algList: [...c.algList, own] };
    list.update(withOwn);
    expect(drillUses("pll", caseOf("pll", "T"))).toHaveLength(4);
    const draft = { ...withOwn, algList: withOwn.algList.map((v) => (v.id === own.id ? { ...v, alg: `${alg(b)} U` } : v)) };
    list.update(draft); // the star
    list.update(draft); // then Save
    expect(drillUses("pll", caseOf("pll", "T"))).toEqual([]);
    expect(caseOf("pll", "T").algList.find((v) => v.id === own.id)!.times).toHaveLength(4);
    list.update(withOwn); // a slip of the pen, put right
    expect(drillUses("pll", caseOf("pll", "T"))).toHaveLength(4);
    forgetDefaultChoices("pll");
    const starred = caseOf("pll", "T").algList.map((v) => ({ ...v, isDefault: v.id === own.id }));
    list.update({ ...c, algList: starred });
    forgetDefaultChoices("pll");
    list.update({ ...c, algList: starred.map((v) => (v.id === own.id ? { ...v, alg: alg(b) } : v)) });
    expect(defaultChoices("pll").T.chosenAt).toBeGreaterThan(0);
  });

  it("a default chosen in the editor is noted; choices go with the case or the group", () => {
    const c: AlgorithmCase = caseOf("pll", "T");
    caseList("pll").update({ ...c, selected: true });
    expect(defaultChoices("pll").T).toBeUndefined();
    caseList("pll").update({ ...c, algList: c.algList.map((v, i) => ({ ...v, isDefault: i === 3 })) });
    expect(defaultChoices("pll").T.chosenAt).toBeGreaterThan(0);
    keepDefault("pll", null, "T", "x");
    noteDefaultChosen("mine", "a", "One", 5);
    expect(defaultChoices("pll").T.kept).toEqual(["x"]);
    forgetDefaultChoices("mine");
    expect(defaultChoices("mine", "a")).toEqual({});
    forgetDefaultChoices("pll", null, "T");
    expect(defaultChoices("pll")).toEqual({});
  });
});

describe("in solves", () => {
  const solveOf = (segments: string[], method: "CFOP" | "Roux") => {
    const all = segments.flatMap((s) => toFaceTurns(parseAlg(s)).moves);
    const scramble = formatAlg(invert(all));
    const moves = all.map((m, i) => ({ move: formatAlg([m]), relativeMs: i * 100 }));
    const start = startStateOf(scramble);
    const record = { id: `u-${Math.random()}`, scramble, moves, method } as unknown as SolveRecord;
    record.cfop = computeStageBoundaries(cfopStageDetector, moves, start);
    record.roux = computeStageBoundaries(rouxStageDetector, moves, start);
    return record;
  };

  it("PLL: every algorithm of a case is told apart, and the default change is seen", () => {
    const c = caseOf("pll", "Ga");
    for (const v of c.algList.slice(0, 20)) {
      const done = solveCases(solveOf(["R U R' U R U2 R'", v.alg], "CFOP"), "CFOP").pll;
      expect(done?.name).toBe("Ga");
      expect(done?.turns).toBe(key("pll", v.alg));
    }
    const mine = getDefaultVariant(c)!;
    const twin = alsoWrittenAs("pll", c, mine)[0];
    const cases = solveCases(solveOf(["R U R' U R U2 R'", mine.alg], "CFOP"), "CFOP");
    expect(cases.pll.done?.variantId).toBe(mine.id);
    writeDefaultAs("pll", null, "Ga", twin.id);
    expect(cases.pll.done?.variantId).toBe(twin.id);
    // One that isn't the default: the way you've worked on, as soon as you have.
    const k = c.algList.map((v) => key("pll", v.alg)).find((x, i, all) => x !== key("pll", mine.alg) && all.indexOf(x) !== i)!;
    const [first, second] = writtenAs("pll", c, k);
    const other = solveCases(solveOf(["R U R' U R U2 R'", first.alg], "CFOP"), "CFOP");
    expect(other.pll.done?.variantId).toBe(first.id);
    caseList("pll").recordAttempt("Ga", second.id, { time: 1, hadErrors: false });
    expect(other.pll.done?.variantId).toBe(second.id);
  });

  it("CMLL: every algorithm, with the last six edges after it; one after a setup is your own way", () => {
    const edges = "M' U M U M' U2 M U' M' U M U2 M2 U M2";
    for (const c of caseList("cmll").cases())
      for (const v of c.algList.slice(0, 8)) {
        const cmll = solveCases(solveOf([`U ${v.alg}`, edges], "Roux"), "Roux").cmll;
        if (cmll?.name !== c.name) continue; // starts by breaking a block apart: another case to the stages
        expect(cmll.turns, `${c.name}: ${v.alg}`).toBe(key("cmll", v.alg));
        expect(cmll.done && key("cmll", cmll.done.alg)).toBe(key("cmll", v.alg));
      }
    const own = solveCases(solveOf(["R U R' U R U2 R' U R U R' U R U2 R' U F R U R' U' F'", edges], "Roux"), "Roux").cmll;
    expect(own.name).not.toBe("skip");
    expect(own.done).toBeNull();
  });
});
