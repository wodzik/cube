import { describe, expect, it } from "bun:test";
import type { Analysis, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { AlgorithmCase } from "../types/algorithm";
import { lastLayerAlgs, needsSearch, searchWider, widerOf, withDone, withLine, withShorter } from "./widerAnalysis";

const line = (face: CrossAnalysis["face"], length: number, tag = ""): CrossAnalysis => ({ face, rotation: tag, frame: {} as never, steps: [], length, pairOrder: [] });
const analysis = (...lines: CrossAnalysis[]): Analysis => ({ byCross: lines, best: lines[0]! });

describe("withShorter", () => {
  const base = analysis(line("D", 48), line("R", 51), line("U", 56));
  it("puts a shorter line in for its cross colour and orders the lines again", () => {
    const a = withShorter(base, { U: line("U", 44, "wide"), R: line("R", 50, "wide") });
    expect(a.byCross.map((l) => [l.face, l.length, l.rotation])).toEqual([["U", 44, "wide"], ["D", 48, ""], ["R", 50, "wide"]]);
    expect(a.best.face).toBe("U");
  });
  it("keeps the line shown where the other is as long or longer", () => {
    const a = withShorter(base, { D: line("D", 48, "wide"), R: line("R", 60, "wide") });
    expect(a.byCross.map((l) => l.rotation)).toEqual(["", "", ""]);
    expect(a.best).toBe(base.byCross[0]!);
  });
  it("nothing found: the same lines; a colour that wasn't asked for isn't added", () => {
    expect(withShorter(base, {}).byCross).toEqual(base.byCross);
    expect(withShorter(base, { F: line("F", 10) }).byCross.map((l) => l.face)).toEqual(["D", "R", "U"]);
  });
});

describe("lastLayerAlgs", () => {
  const kase = (name: string, algs: string[], hidden = false) => ({ name, category: "", algList: algs.map((alg) => ({ alg })), hidden }) as unknown as AlgorithmCase;
  it("every algorithm by case name, hidden cases and empty ones left out", () => {
    expect(lastLayerAlgs([kase("OLL 1", ["R U", " F R' "]), kase("OLL 2", ["R"], true)], [kase("T", ["", "  "]), kase("Aa", ["x R"])])).toEqual({ "OLL 1": ["R U", "F R'"], Aa: ["x R"] });
  });
});

describe("what a wider search found, by question", () => {
  it("a line is kept where shorter than the one found before; a search is needed until one that wide is done", () => {
    let all = withLine({}, "q1", line("U", 44));
    all = withLine(all, "q1", line("U", 46));
    all = withLine(all, "q1", line("U", 44, "later"));
    all = withLine(all, "q1", line("D", 40));
    expect(widerOf(all, "q1").found).toEqual({ U: line("U", 44), D: line("D", 40) });
    expect(needsSearch(all, "q1", 1)).toBe(true);
    all = withDone(all, "q1", 1);
    expect([needsSearch(all, "q1", 1), needsSearch(all, "q1", 2)]).toEqual([false, true]);
    all = withLine(withDone(all, "q1", 2), "q1", line("U", 40));
    expect([needsSearch(all, "q1", 1), needsSearch(all, "q1", 2), widerOf(all, "q1").found.U!.length]).toEqual([false, false, 40]);
    // Nothing new: the same, and what was found stays the same object (the lines shown aren't worked out again).
    expect(withLine(all, "q1", line("U", 40, "again"))).toBe(all);
    expect(withDone(all, "q1", 2)).toBe(all);
    const some = withLine({}, "q9", line("U", 1));
    expect(widerOf(withDone(some, "q9", 1), "q9").found).toBe(widerOf(some, "q9").found);
    // A narrower one done after a wider: still the wider.
    expect(widerOf(withDone(all, "q1", 1), "q1").done).toBe(2);
  });
  it("another question in between changes nothing of the first: done stays done, an unfinished one is still to do", () => {
    let all = withDone(withLine({}, "q1", line("U", 44)), "q1", 1);
    all = withLine(all, "q2", line("U", 30));
    expect(needsSearch(all, "q1", 1)).toBe(false);
    expect(widerOf(all, "q1").found.U!.length).toBe(44);
    expect(needsSearch(all, "q2", 1)).toBe(true);
    expect(widerOf(all, null)).toEqual({ found: {}, done: 0 });
    expect(widerOf(all, "q3")).toEqual({ found: {}, done: 0 });
  });
  it("only the last few questions are kept", () => {
    let all = {};
    for (let i = 0; i < 44; i++) all = i % 2 ? withDone(all, `q${i}`, 1) : withLine(all, `q${i}`, line("U", 40));
    expect(Object.keys(all)).toHaveLength(40);
    expect([Object.keys(all)[0], Object.keys(all).at(-1)]).toEqual(["q4", "q43"]);
    // Asked again: the newest.
    expect(Object.keys(withDone(all, "q4", 2)).at(-1)).toBe("q4");
  });
});

describe("lastLayerAlgs: one case in two lists", () => {
  it("their algorithms together, each once", () => {
    const kase = (name: string, algs: string[]) => ({ name, category: "", algList: algs.map((alg) => ({ alg })) }) as unknown as AlgorithmCase;
    expect(lastLayerAlgs([kase("T", ["R U", "F"])], [kase("T", ["F", "L"])])).toEqual({ T: ["R U", "F", "L"] });
  });
});

describe("a wider search, a cross colour at a time", () => {
  const FACES = ["D", "R", "U"] as const;
  /** What the search tells, in order. */
  function told(stoppedAfter = Infinity) {
    const log: string[] = [];
    let lines = 0;
    return { log, on: { stopped: () => lines >= stoppedAfter, line: (l: CrossAnalysis) => (lines++, log.push(`${l.face} ${l.length}`)), left: (n: number) => log.push(`left ${n}`) } };
  }

  it("each colour in the order given, its line told as it comes, then how many are left; through to the end: true", async () => {
    const { log, on } = told();
    const asked: string[] = [];
    const through = await searchWider(FACES, async (face) => (asked.push(face), line(face, 40)), on);
    expect(asked).toEqual(["D", "R", "U"]);
    expect(log).toEqual(["D 40", "left 2", "R 40", "left 1", "U 40", "left 0"]);
    expect(through).toBe(true);
  });

  it("a colour that fails, or finds nothing, is passed over — and the search didn't go through", async () => {
    const failing = told();
    expect(await searchWider(FACES, async (face) => (face === "R" ? Promise.reject(new Error("no")) : line(face, 40)), failing.on)).toBe(false);
    expect(failing.log).toEqual(["D 40", "left 2", "left 1", "U 40", "left 0"]);
    const empty = told();
    expect(await searchWider(FACES, async (face) => (face === "U" ? undefined : line(face, 40)), empty.on)).toBe(false);
    expect(empty.log).toEqual(["D 40", "left 2", "R 40", "left 1", "left 0"]);
  });

  it("stopped on the way: null, and nothing told after — not the answer that was out, nor the colours left", async () => {
    const { log, on } = told(1);
    const asked: string[] = [];
    expect(await searchWider(FACES, async (face) => (asked.push(face), line(face, 40)), on)).toBeNull();
    // (D's line was told, and its count; R was asked — its answer came after the stop.)
    expect(log).toEqual(["D 40", "left 2"]);
    expect(asked).toEqual(["D", "R"]);
  });

  it("no colours: through at once", async () => {
    const { log, on } = told();
    expect(await searchWider([], async () => undefined, on)).toBe(true);
    expect(log).toEqual([]);
  });
});
