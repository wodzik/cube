import { describe, expect, it } from "bun:test";
import { applyMoves, formatAlg, invert, parseAlg, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import type { SolveRecord } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { collectPocketCaseStats, pocketCaseKey, pocketSolveSteps } from "./pocketSolveSteps";

const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
const algOf = (set: Parameters<typeof caseList>[0], name: string) => strip(getDefaultVariant(caseList(set).cases().find((c) => c.name === name)!)!.alg);
/** As a smart cube reports it: quarter turns of R, U and F, no rotations. */
const quarters = (alg: string) => parseAlg(alg).flatMap((m) => (m.amount === 2 ? [m.family, m.family] : [m.amount === -1 ? `${m.family}'` : m.family]));

let n = 0;
/** A 2x2 solve of these parts, each begun `pause` ms after the one before and turned 100 ms a quarter turn. */
function solveOf(parts: string[], pause = 1000): SolveRecord {
  const all = parts.join(" ");
  const scramble = formatAlg(invert(parseAlg(all)));
  let t = 0;
  const moves = parts.flatMap((p) =>
    quarters(p).map((move, i) => {
      t += i === 0 ? pause : 100;
      return { move, timestamp: t, relativeMs: t, phase: "active" as const };
    }),
  );
  return { id: `pocket-${n++}`, puzzle: "2x2", isDNF: false, scramble, moves, endedAt: 1000 + n, timeMs: t } as unknown as SolveRecord;
}

const SUNE = "R U R' U R U2 R'";
const SWAP = "R U R' U' R' F R2 U' R' U' R U R' F'";
const LAYER = "F' U F R2"; // undone, it leaves a layer on the bottom alone

describe("the steps of a 2x2 solve", () => {
  it("a layer, the top one colour, the corners home: each with its case, its moves and its times", () => {
    const told = pocketSolveSteps(solveOf([LAYER, SUNE, SWAP]))!;
    expect(told.solved).toBe(true);
    expect(told.steps.map((s) => s.id)).toEqual(["side", "orient", "permute"]);
    const [side, orient, permute] = told.steps;
    expect(side).toMatchObject({ made: "layer", moves: 4, recognitionMs: 1000, executionMs: 400, totalMs: 1400 });
    expect(side!.shortest).toBeLessThanOrEqual(4);
    expect(orient!.case).toMatchObject({ set: "2x2-ortega-oll" });
    expect(orient).toMatchObject({ moves: 7, recognitionMs: 1000, executionMs: 700 });
    expect(permute!.case).toMatchObject({ set: "2x2-ortega-pbl" });
    // The case found is the one whose own algorithm does the same.
    expect(applyMoves(applyMoves(solvedState(), invert(parseAlg(SWAP))), SWAP)).toEqual(solvedState());
    expect(permute!.shortest).toBe(permute!.case!.length);
  });

  it("the rest in one go is a case of CLL, by the name the set gives it", () => {
    const name = caseList("2x2-cll").cases()[5]!.name;
    const told = pocketSolveSteps(solveOf([LAYER, algOf("2x2-cll", name)]))!;
    expect(told.steps.map((s) => s.id)).toEqual(["side", "last"]);
    expect(told.steps[1]!.case).toMatchObject({ set: "2x2-cll", name });
  });

  it("every case of every set is found as itself — or, where two sides are whole at once, as the case it is over the other", () => {
    let twoSided = 0;
    for (const [set, lead] of [["2x2-cll", LAYER], ["2x2-eg1", ""], ["2x2-eg2", ""], ["2x2-ortega-pbl", ""]] as const) {
      for (const c of caseList(set).cases()) {
        const record = solveOf([lead, algOf(set, c.name)].filter(Boolean));
        const told = pocketSolveSteps(record)!;
        const last = told.steps[told.steps.length - 1]!;
        expect(last.case).not.toBeNull();
        if (set === "2x2-ortega-pbl") expect(last.case!.set).toBe(set);
        else if (last.case!.set !== set || last.case!.name !== c.name) {
          // Two sides of one colour at the step's start (beside the ones across from them): the position is a case over each.
          const at = pocketFacelets(applyMoves(applyMoves(solvedState(), record.scramble), record.moves.slice(0, last.from).map((m) => m.move).join(" ")));
          const whole = [0, 1, 2, 3, 4, 5].filter((f) => new Set(at.slice(f * 4, f * 4 + 4)).size === 1);
          expect(whole.length).toBeGreaterThanOrEqual(2);
          expect(whole.some((f) => whole.some((g) => g !== f && g !== (f + 3) % 6))).toBe(true);
          twoSided++;
        }
      }
    }
    expect(twoSided).toBeLessThan(8);
  });

  it("a 3x3 solve, or one with no moves, has none", () => {
    expect(pocketSolveSteps({ ...solveOf([LAYER, SUNE]), puzzle: undefined })).toBeNull();
    expect(pocketSolveSteps({ ...solveOf([LAYER, SUNE]), id: "none", moves: [] })).toBeNull();
  });
});

describe("the cases of many 2x2 solves", () => {
  it("counts each case with its times, and the first side apart; a DNF and an unfinished solve are left out", () => {
    const cll = caseList("2x2-cll").cases()[5]!.name;
    const a = solveOf([LAYER, algOf("2x2-cll", cll)], 1000);
    const b = solveOf([LAYER, algOf("2x2-cll", cll)], 2000);
    const dnf = { ...solveOf([LAYER, algOf("2x2-cll", cll)]), isDNF: true };
    const { cases, side, solves } = collectPocketCaseStats([a, b, dnf]);
    expect(solves).toBe(2);
    const got = cases.get(pocketCaseKey({ set: "2x2-cll", name: cll }))!;
    expect(got.count).toBe(2);
    expect(got.meanRecognitionMs).toBe(1500);
    expect(got.bestMs).toBeLessThan(got.meanMs);
    expect(side).toMatchObject({ count: 2, layers: 2, meanMoves: 4 });
  });
});
