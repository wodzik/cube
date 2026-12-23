import { describe, expect, it } from "bun:test";
import { applyMoves, checks, view } from "@wodzik/cubecore/core";
import { FIRST_SOLVE } from "../data/academyPath";
import { ACADEMY_LESSONS } from "../data/academy";
import { guideById } from "../data/guides";
import { NO_PROGRESS, PASSES_TO_LEARN, itemDone, nextItem, pathCount, stageCase, stageDone, withDone, withPass } from "./academyPath";
import { WHITE_DOWN, cubeAlg } from "./heldAs";

/** A repeatable Math.random. */
function seeded(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}

describe("the first solve", () => {
  it("is three stages, then one algorithm a look", () => {
    expect(FIRST_SOLVE.map((i) => i.id)).toEqual(["cross", "first-layer", "second-layer", "co/sun", "eo/oll28", "cp/a-plus-b", "epll/ua"]);
  });

  it("points at guide sections and drill steps that exist", () => {
    for (const item of FIRST_SOLVE) {
      if (item.kind === "alg") {
        expect(ACADEMY_LESSONS.find((l) => l.id === item.lessonId)?.steps.find((s) => s.id === item.stepId)?.algs.some((a) => a.id === item.algId)).toBe(true);
        continue;
      }
      expect(guideById(item.guide.id)?.sections.some((s) => s.id === item.guide.section)).toBe(true);
      if (item.drill) expect(ACADEMY_LESSONS.find((l) => l.id === item.drill!.lessonId)?.steps.some((s) => s.id === item.drill!.stepId)).toBe(true);
    }
  });

  it("counts a stage once done and an algorithm after its passes; not yet takes both back", () => {
    const [cross, , , sune] = FIRST_SOLVE;
    let p = withDone(NO_PROGRESS, cross.id);
    for (let i = 0; i < PASSES_TO_LEARN - 1; i++) p = withPass(p, sune.id);
    expect([itemDone(cross, p), itemDone(sune, p), pathCount(p).done]).toEqual([true, false, 1]);
    expect(nextItem(p)?.id).toBe("first-layer");
    p = withPass(p, sune.id);
    expect([itemDone(sune, p), pathCount(p)]).toEqual([true, { done: 2, total: 7 }]);
    p = withDone(withDone(p, sune.id, false), cross.id, false);
    expect(pathCount(p).done).toBe(0);
  });

  it("goes on to the next one not done, and back to one skipped at the end", () => {
    const p = withDone(withDone(NO_PROGRESS, "cross"), "second-layer");
    expect(nextItem(p, FIRST_SOLVE[0])?.id).toBe("first-layer");
    const rest = FIRST_SOLVE.filter((i) => i.id !== "first-layer").reduce((q, i) => withDone(q, i.id), NO_PROGRESS);
    expect(nextItem(rest, FIRST_SOLVE[6])?.id).toBe("first-layer");
    expect(nextItem(withDone(rest, "first-layer"))).toBeNull();
  });
});

describe("a stage's case, held white down", () => {
  const canon = (s: Parameters<typeof view>[0]) => view(s, WHITE_DOWN);
  const random = seeded(7);

  it("the cross: nothing done yet", () => {
    for (let i = 0; i < 20; i++) expect(checks.crossSolved(canon(stageCase("cross", WHITE_DOWN, random)))).toBe(false);
  });

  it("the first layer: the cross is there, the corners aren't; the second: the first layer is, the middle edges aren't", () => {
    for (let i = 0; i < 20; i++) {
      const first = canon(stageCase("first-layer", WHITE_DOWN, random));
      expect([checks.crossSolved(first), checks.firstLayerSolved(first)]).toEqual([true, false]);
      const second = canon(stageCase("second-layer", WHITE_DOWN, random));
      expect([checks.firstLayerSolved(second), checks.f2lSolved(second)]).toEqual([true, false]);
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
