import { describe, expect, it } from "bun:test";
import { FACES, applyMoves, formatAlg, isPocketSolved, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, solvePocket } from "@wodzik/cubecore/solve";
import { POCKET_METHODS, pocketLines } from "./pocketAnalysis";

/** A small generator, so that a failure can be made again. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("a 2x2 scramble by method", () => {
  it("every line of every method solves the scramble, for each colour of the first side", () => {
    const random = seeded(7);
    for (let i = 0; i < 25; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      const start = applyMoves(solvedState(), scramble);
      for (const method of POCKET_METHODS) {
        const lines = pocketLines(scramble, method);
        expect(lines.map((l) => l.face).sort()).toEqual([...FACES].sort());
        expect(lines.map((l) => l.length)).toEqual(lines.map((l) => l.length).sort((a, b) => a - b));
        for (const line of lines) {
          expect(isPocketSolved(applyMoves(start, line.rows.flatMap((r) => r.moves)))).toBe(true);
          expect(line.length).toBeGreaterThanOrEqual(solvePocket(start).length);
          expect(line.rows[0]!.label).toBe(method === "cll" ? "Layer" : "Face");
        }
      }
    }
  });

  it("the steps are the method's: Ortega's OLL then PBL, CLL's one algorithm of CLL, EG's one of its three sets", () => {
    const random = seeded(11);
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(scramble, method)) {
          const sets = line.rows.slice(1).map((r) => r.case?.set ?? "turn");
          for (const s of sets) seen.add(s);
          if (method === "ortega") expect(sets.every((s) => s === "2x2-ortega-oll" || s === "2x2-ortega-pbl" || s === "turn")).toBe(true);
          if (method === "cll") expect(sets.every((s) => s === "2x2-cll" || s === "2x2-ortega-pbl" || s === "turn")).toBe(true);
          if (method === "eg") expect(sets.every((s) => s !== "2x2-ortega-oll")).toBe(true);
          if (method !== "ortega") expect(sets.filter((s) => s !== "turn").length).toBeLessThanOrEqual(1);
        }
    }
    for (const set of ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"]) expect(seen.has(set)).toBe(true);
  });

  it("a cube with a layer made and a Sune left: CLL's line is the Sune, no first step", () => {
    const [best] = pocketLines("R U2 R' U' R U' R'", "cll");
    expect(best!.rows[0]).toMatchObject({ moves: [], detail: "made already" });
    expect(best!.rows[1]!.case).toMatchObject({ set: "2x2-cll" });
    expect(best!.length).toBe(7);
  });

  it("turns of the whole cube that follow each other are written as one", () => {
    const random = seeded(3);
    for (let i = 0; i < 20; i++)
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(formatAlg(pocketScramble({ random }).moves), method))
          for (const row of line.rows) expect(formatAlg(row.moves)).not.toMatch(/\b([xyz])[2']? \1/);
  });

  it("not a scramble: it says so", () => {
    expect(() => pocketLines("R U bogus", "cll")).toThrow();
  });
});
