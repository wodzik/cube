import { describe, expect, it } from "bun:test";
import { applyMoves, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { ACADEMY_LESSONS, parseDecoratedAlg } from "../data/academy";
import { orbitMaskToCubecore } from "./cubecoreMask";
import { sequenceProgress, sequenceTarget } from "./cubecoreSequence";
import { cubeAlg, heldMask, heldOrientation, WHITE_DOWN } from "./heldAs";
import { buildCaseSetupAlg } from "./moveParser";
import { frameForBottom } from "./trainerCatalog";
import { academyStepMask } from "./trainer/trainerMasks";

describe("a cube held white down", () => {
  it("names the holder's turns by the cube's faces: their right is the orange (L) side", () => {
    expect(cubeAlg("R U R' U'", WHITE_DOWN)).toBe("L D L' D'");
    expect(cubeAlg("R U R'", frameForBottom("D"))).toBe("R U R'");
  });

  it("every Academy algorithm, done on a cube held white down, is followed to its end and solves the case shown", () => {
    for (const step of ACADEMY_LESSONS.flatMap((l) => l.steps)) {
      for (const a of step.algs) {
        const alg = parseDecoratedAlg(a.alg).tokens.join(" ");
        const turned = cubeAlg(alg, WHITE_DOWN);
        expect(statesEqual(applyMoves(applyMoves(solvedState(), cubeAlg(buildCaseSetupAlg(alg), WHITE_DOWN)), turned), solvedState())).toBe(true);
        if (/[a-zMES]/.test(turned)) continue; // a smart cube reports face turns only
        const progress = sequenceProgress(alg, sequenceTarget(null, heldOrientation(WHITE_DOWN)), turned.split(" "));
        expect(`${a.id}: ${progress?.complete} ${progress?.hadErrors}`).toBe(`${a.id}: true false`);
      }
    }
  });

  it("the first layer shown is the white one", () => {
    const mask = heldMask(orbitMaskToCubecore(academyStepMask("first-layer")), WHITE_DOWN);
    const shown = (from: number) => [0, 1, 2, 3, 5, 6, 7, 8].every((i) => mask[from + i] === mask[4]);
    expect(shown(0)).toBe(true); // U: white
    expect(shown(27)).toBe(false); // D: yellow
  });
});
