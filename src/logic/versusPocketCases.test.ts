import "../testSetup";
import { describe, expect, test } from "bun:test";
import { applyMoves, isPocketSolved } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { VERSUS_POCKET_SETS, generatePocketCase, pocketCaseState, sanitizePocketPool } from "./versusPocketCases";
import { isShortLayerSet } from "./pocketSets";

const UNDO: Record<string, string> = { "": "", U: "U'", U2: "U2", "U'": "U" };

describe("versus 2x2 cases", () => {
  test("every case of every set is solved by its algorithm, from each side", () => {
    let n = 0;
    for (const set of VERSUS_POCKET_SETS) {
      for (const c of caseList(set.id).cases()) {
        const alg = getDefaultVariant(c)!.alg;
        for (const auf of Object.keys(UNDO)) {
          const state = pocketCaseState(alg, auf);
          expect(isPocketSolved(state)).toBe(false);
          expect(isPocketSolved(applyMoves(applyMoves(state, UNDO[auf]), alg))).toBe(true);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(400);
  });

  test("a case is shown with the bottom colour down", () => {
    for (const set of VERSUS_POCKET_SETS.filter((s) => s.id !== "2x2-ortega-pbl")) {
      for (const c of caseList(set.id).cases()) {
        const s = pocketCaseState(getDefaultVariant(c)!.alg, "U");
        // The D face's four corner stickers (27, 29, 33, 35) are D's — but for the corner TCLL has twisted.
        expect([27, 29, 33, 35].filter((i) => Math.floor(s[i] / 9) === 3).length).toBe(isShortLayerSet(set.id) ? 3 : 4);
      }
    }
  });

  test("whichever of a case's algorithms is the default (some start with a whole-cube turn), the case is shown bottom colour down", () => {
    let tilting = 0;
    for (const set of VERSUS_POCKET_SETS.filter((s) => s.id !== "2x2-ortega-pbl")) {
      for (const c of caseList(set.id).cases()) {
        for (const v of c.algList) {
          if (/^[xz]/.test(v.alg.trim())) tilting++;
          const s = pocketCaseState(v.alg, "U2");
          expect([27, 29, 33, 35].filter((i) => Math.floor(s[i] / 9) === 3).length).toBe(isShortLayerSet(set.id) ? 3 : 4);
          expect(isPocketSolved(applyMoves(applyMoves(s, "U2"), v.alg))).toBe(true);
        }
      }
    }
    expect(tilting).toBeGreaterThan(0);
  });

  test("a set with every case hidden is passed over", () => {
    const list = caseList("2x2-cll");
    for (const c of list.cases()) list.setHidden(c.name, true);
    try {
      for (let i = 0; i < 8; i++) expect(generatePocketCase({ sets: ["2x2-cll", "2x2-eg2"] }, () => i / 8).label.startsWith("EG-2 · ")).toBe(true);
      expect(() => generatePocketCase({ sets: ["2x2-cll"] })).toThrow();
    } finally {
      for (const c of list.cases()) list.setHidden(c.name, false);
    }
  });

  test("a generated case is of a set in the pool, not solved, done when solved", () => {
    const seq = [0, 0.5, 0.3];
    let i = 0;
    const k = generatePocketCase({ sets: ["2x2-eg1"] }, () => seq[i++ % seq.length]);
    expect(k.label.startsWith("EG-1 · ")).toBe(true);
    expect(k.done(k.state)).toBe(false);
    expect(k.mask).toBeNull();
  });

  test("a stored pool keeps known sets only and is never empty", () => {
    expect(sanitizePocketPool(null).sets).toEqual(["2x2-cll"]);
    expect(sanitizePocketPool({ sets: ["nope" as never] }).sets).toEqual(["2x2-cll"]);
    expect(sanitizePocketPool({ sets: ["2x2-ortega-pbl", "2x2-eg2"] }).sets).toEqual(["2x2-eg2", "2x2-ortega-pbl"]);
  });
});
