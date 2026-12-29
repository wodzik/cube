import { describe, expect, test } from "bun:test";
import { applyMoves, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { pocketPictureSetup, pocketSetup, puzzleOf, puzzleSolved, samePosition, setupFor } from "./puzzle";
import eg1 from "../algs/2x2/eg1.json";
import cll from "../algs/2x2/cll.json";
import eg2 from "../algs/2x2/eg2.json";
import leg1 from "../algs/2x2/leg1.json";
import tcllPlus from "../algs/2x2/tcll-plus.json";
import tcllMinus from "../algs/2x2/tcll-minus.json";
import ortegaOll from "../algs/2x2/ortega-oll.json";
import ortegaPbl from "../algs/2x2/ortega-pbl.json";
import { buildCaseSetupAlg } from "./moveParser";

const bottom = (setup: string) => pocketFacelets(applyMoves(solvedState(), setup)).slice(12, 16);

describe("puzzle", () => {
  test("a record without the field is a 3x3", () => {
    expect(puzzleOf({})).toBe("3x3");
    expect(puzzleOf({ puzzle: "2x2" })).toBe("2x2");
  });

  test("a 2x2 is solved, and the same position, however it is turned", () => {
    const rolled = applyMoves(solvedState(), "R L'"); // on a 2x2: the cube rolled over
    expect(puzzleSolved("2x2", rolled)).toBe(true);
    expect(puzzleSolved("3x3", rolled)).toBe(false);
    expect(samePosition("2x2", rolled, solvedState())).toBe(true);
    expect(samePosition("2x2", applyMoves(solvedState(), "R"), solvedState())).toBe(false);
  });

  test("a setup that is already white-down is left alone", () => {
    expect(pocketSetup("R U R' U R U2 R'")).toBe("R U R' U R U2 R'");
    expect(setupFor("3x3", "F R U")).toBe("F R U");
  });

  test("every bundled 2x2 case is pictured with the bottom colour on the bottom", () => {
    for (const set of [cll, eg1, eg2, leg1, ortegaOll, ortegaPbl])
      for (const c of set) for (const v of c.algList) expect(bottom(pocketPictureSetup(v.alg))).toBe("DDDD");
  });

  test("a TCLL case has a corner of its layer twisted where it sits: pictured with the layer's three other stickers down", () => {
    let tilting = 0;
    for (const set of [tcllPlus, tcllMinus])
      for (const c of set)
        for (const v of c.algList) {
          if (/[xz]/.test(v.alg)) tilting++;
          expect([...bottom(pocketPictureSetup(v.alg))].filter((sticker) => sticker === "D").length, `${c.name} ${v.alg}`).toBe(3);
        }
    // (Some of its algorithms turn the cube over: those too.)
    expect(tilting).toBeGreaterThan(0);
  });

  test("a setup that leaves the bottom colour's side whole elsewhere is meant tilted: left as it is, though three of its stickers could be put down", () => {
    // (CLL AS 5 and EG-2 T 6 have such algorithms: the made layer stays one colour, on the side.)
    for (const alg of ["y' z F R2 F' R' U' R' U z' y' R U' R'", "y z' U' R2 U' R2 U R2 U R2 z"]) {
      const setup = buildCaseSetupAlg(alg);
      expect(pocketSetup(setup)).toBe(setup);
    }
  });

  test("a practice setup follows the algorithm's own first turn of the cube: tilted when it starts with one", () => {
    expect(bottom(pocketSetup(buildCaseSetupAlg("R U2 R' U' R U' R'")))).toBe("DDDD");
    expect(pocketSetup(buildCaseSetupAlg("x' R' F R U' R U R'"))).toBe("R U' R' U R' F' R");
  });
});
