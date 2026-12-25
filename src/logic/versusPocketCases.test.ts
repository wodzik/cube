import "../testSetup";
import { describe, expect, test } from "bun:test";
import { applyMoves, isPocketSolved } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { stripLeadingRotations } from "./moveParser";
import { POCKET_SETS, generatePocketCase, pocketCaseState, sanitizePocketPool } from "./versusPocketCases";

const UNDO: Record<string, string> = { "": "", U: "U'", U2: "U2", "U'": "U" };

describe("versus 2x2 cases", () => {
  test("every case of every set is solved by its algorithm, from each side", () => {
    let n = 0;
    for (const set of POCKET_SETS) {
      for (const c of caseList(set.id).cases()) {
        const alg = getDefaultVariant(c)!.alg;
        const played = stripLeadingRotations(alg.trim().split(/\s+/)).join(" ");
        for (const auf of Object.keys(UNDO)) {
          const state = pocketCaseState(alg, auf);
          expect(isPocketSolved(state)).toBe(false);
          expect(isPocketSolved(applyMoves(applyMoves(state, UNDO[auf]), played))).toBe(true);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(400);
  });

  test("a case is shown with the bottom colour down", () => {
    for (const set of POCKET_SETS.filter((s) => s.id !== "2x2-ortega-pbl")) {
      for (const c of caseList(set.id).cases()) {
        const s = pocketCaseState(getDefaultVariant(c)!.alg, "U");
        // The D face's four corner stickers (27, 29, 33, 35) are D's.
        expect([27, 29, 33, 35].every((i) => Math.floor(s[i] / 9) === 3)).toBe(true);
      }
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
