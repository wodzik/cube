import { describe, expect, it } from "bun:test";
import { type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { FIRST_SOLVE, algorithmsIn, algorithmsInAll, stageAlgorithms, stageOfDrill } from "../data/academyPath";
import { ACADEMY_LESSONS } from "../data/academy";
import { guideById } from "../data/guides";
import { NO_PROGRESS, itemDone, nextItem, pathCount, stageCase, stageDone, stageReady, withDone } from "./academyPath";
import { WHITE_DOWN, cubeAlg } from "./heldAs";

/** A repeatable Math.random. */
function seeded(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}

describe("the first solve", () => {
  it("is seven stages, from the cross to the last edges", () => {
    expect(FIRST_SOLVE.map((s) => s.id)).toEqual(["cross", "first-layer", "second-layer", "corners-up", "edges-up", "corners-home", "edges-home"]);
  });

  it("takes nine algorithms: none for the cross, three and two for the layers, one a look", () => {
    expect(FIRST_SOLVE.map(algorithmsIn)).toEqual([0, 3, 2, 1, 1, 1, 1]);
    expect(algorithmsInAll()).toBe(9);
    expect(FIRST_SOLVE.slice(3).map((s) => stageAlgorithms(s)[0].id)).toEqual(["sun", "oll28", "a-plus-b", "ua"]);
  });

  it("points at guide sections and drill steps that exist, and a drill step knows its stage", () => {
    for (const stage of FIRST_SOLVE) {
      expect(guideById(stage.guide.id)?.sections.some((s) => s.id === stage.guide.section)).toBe(true);
      if (!stage.drill) continue;
      expect(ACADEMY_LESSONS.find((l) => l.id === stage.drill!.lessonId)?.steps.some((s) => s.id === stage.drill!.stepId)).toBe(true);
      expect(stageOfDrill(stage.drill.lessonId, stage.drill.stepId)).toBe(stage);
    }
  });

  it("counts a stage once done; not yet takes it back", () => {
    const [cross] = FIRST_SOLVE;
    let p = withDone(withDone(NO_PROGRESS, cross.id), cross.id);
    expect([itemDone(cross, p), pathCount(p)]).toEqual([true, { done: 1, total: 7 }]);
    expect(nextItem(p)?.id).toBe("first-layer");
    p = withDone(p, cross.id, false);
    expect(pathCount(p).done).toBe(0);
  });

  it("goes on to the next one not done, and back to one skipped at the end", () => {
    const p = withDone(withDone(NO_PROGRESS, "cross"), "second-layer");
    expect(nextItem(p, FIRST_SOLVE[0])?.id).toBe("first-layer");
    const rest = FIRST_SOLVE.filter((s) => s.id !== "first-layer").reduce((q, s) => withDone(q, s.id), NO_PROGRESS);
    expect(nextItem(rest, FIRST_SOLVE[6])?.id).toBe("first-layer");
    expect(nextItem(withDone(rest, "first-layer"))).toBeNull();
  });
});

describe("a stage's case, held white down", () => {
  const canon = (s: State) => view(s, WHITE_DOWN);
  const random = seeded(7);

  it("starts with the stage before it done and its own not, for every stage", () => {
    for (const [i, stage] of FIRST_SOLVE.entries()) {
      for (let n = 0; n < 20; n++) {
        const state = stageCase(stage.id, WHITE_DOWN, random);
        expect(stageReady(stage.id, state, WHITE_DOWN)).toBe(true);
        expect(stageDone(stage.id, state, WHITE_DOWN)).toBe(false);
        if (i > 0) expect(stageDone(FIRST_SOLVE[i - 1].id, state, WHITE_DOWN)).toBe(true);
      }
    }
  });

  it("the cross has nothing done; the corners' case has corners to turn, the last one more than a turn of the top to go", () => {
    for (let n = 0; n < 20; n++) {
      expect(checks.crossSolved(canon(stageCase("cross", WHITE_DOWN, random)))).toBe(false);
      expect(checks.topCornersOriented(canon(stageCase("corners-up", WHITE_DOWN, random)))).toBe(false);
      expect(checks.solvedUpToAuf(canon(stageCase("edges-home", WHITE_DOWN, random)))).toBe(false);
    }
  });

  it("the corners' case is done by Sune held by the rule, in at most three goes — whatever the case", () => {
    // As firstSolve.test, on the stage's own cases and through a smart cube's letters.
    const sune = cubeAlg("R U R' U R U2 R'", WHITE_DOWN);
    const top = (turn: string) => (turn ? cubeAlg(turn, WHITE_DOWN) : "");
    const yellowUp = (s: State, facelet: number) => Math.floor(canon(s)[facelet] / 9) === Math.floor(canon(s)[4] / 9); // the top centre's colour
    const held = (s: State) => {
      const count = [0, 2, 6, 8].filter((f) => yellowUp(s, f)).length;
      return count === 1 ? yellowUp(s, 6) : count === 0 ? yellowUp(s, 38) : count === 2 && yellowUp(s, 18);
    };
    for (let n = 0; n < 40; n++) {
      let state = stageCase("corners-up", WHITE_DOWN, random);
      let goes = 0;
      while (!stageDone("corners-up", state, WHITE_DOWN) && goes < 4) {
        const turn = ["", "U", "U2", "U'"].find((t) => held(t ? applyMoves(state, top(t)) : state))!;
        state = applyMoves(turn ? applyMoves(state, top(turn)) : state, sune);
        goes++;
      }
      expect(goes).toBeLessThanOrEqual(3);
      expect(stageDone("corners-up", state, WHITE_DOWN)).toBe(true);
    }
  });

  it("is done by the guide's own moves, turned as a smart cube reports them", () => {
    // One corner out with a sexy move, back in with five more: white down, the slot at the front-right.
    const sexy = cubeAlg("R U R' U'", WHITE_DOWN);
    let state = applyMoves(stageCase("second-layer", WHITE_DOWN, random), "U U'");
    for (let i = 0; i < 6; i++) {
      state = applyMoves(state, sexy);
      expect(stageDone("first-layer", state, WHITE_DOWN)).toBe(i === 5);
    }
  });
});
