import { describe, expect, it } from "bun:test";
import type { Analysis, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { AlgorithmCase } from "../types/algorithm";
import { lastLayerAlgs, withShorter } from "./widerAnalysis";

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
