import { describe, expect, it } from "bun:test";
import { FRAMES, applyMoves, colorAt, isSolved, maskStateAt, toFaceTurns, view } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { AUFS, drawRecogCase, pllPicture, recogGroups, recogPlayable, recogPool, resultSummary, withAnswer } from "./recognition";

/** A seeded random, so each run draws the same cases. */
function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}
const builtIn = (id: string) => PLL_CASES.find((c) => c.id === id)!.alg;

describe("recognition pool", () => {
  it("PLL and AUF: all 21 cases; OLL: all 57", () => {
    expect(recogPool("pll", null)).toHaveLength(21);
    expect(recogPool("auf", null)).toHaveLength(21);
    const oll = recogPool("oll", null);
    expect(oll).toHaveLength(57);
  });

  it("a selection narrows it; groups cover the pool", () => {
    expect(recogPool("pll", ["T", "Ja", "nope"])).toEqual(["Ja", "T"]);
    expect(recogGroups("oll").flatMap((g) => g.ids).sort()).toEqual(recogPool("oll", null).sort());
    expect(recogGroups("pll").map((g) => g.group)).toEqual(["Adj Swap", "Opp Swap", "EPLL"]);
  });
});

describe("drawing a case", () => {
  it("PLL: the case drawn, held with the chosen colour down, recognised as itself", () => {
    const rand = seeded(1);
    for (let i = 0; i < 100; i++) {
      const c = drawRecogCase("pll", recogPool("pll", null), "D", builtIn, rand)!;
      expect(c.frame.face.D).toBe("D");
      expect(recognizePll(view(c.state, c.frame))?.id).toBe(c.caseId);
      expect(c.choices).toHaveLength(21);
      expect(c.correct).toEqual([c.caseId]);
    }
  });

  it("the face in front varies", () => {
    const rand = seeded(2);
    const fronts = new Set(Array.from({ length: 40 }, () => drawRecogCase("pll", ["T", "Ja"], "U", builtIn, rand)!.frame.face.F));
    expect(fronts.size).toBe(4);
  });

  it("OLL: recognised as itself; the choices are its group", () => {
    const rand = seeded(3);
    for (let i = 0; i < 100; i++) {
      const c = drawRecogCase("oll", recogPool("oll", null), "U", builtIn, rand)!;
      expect(recognizeOll(view(c.state, c.frame))?.id).toBe(c.caseId);
      const group = OLL_CASES.find((k) => k.id === c.caseId)!.group;
      expect(c.choices).toEqual(OLL_CASES.filter((k) => k.group === group).map((k) => k.id));
      expect(c.choices).toContain(c.caseId);
    }
  });

  it("AUF: every correct answer, then the algorithm, solves the last layer up to a U turn", () => {
    const rand = seeded(4);
    for (let i = 0; i < 100; i++) {
      const c = drawRecogCase("auf", recogPool("auf", null), "U", builtIn, rand)!;
      expect(c.choices).toEqual(AUFS);
      expect(c.correct.length).toBeGreaterThan(0);
      const held = view(c.state, c.frame);
      for (const pre of c.correct) {
        expect(AUFS.some((post) => isSolved(applyMoves(held, toFaceTurns(`${pre} ${c.alg} ${post}`).moves)))).toBe(true);
      }
    }
  });

  it("AUF: for the user's own algorithm — a Jb started from another angle has another AUF", () => {
    const rand = seeded(5);
    const c = drawRecogCase("auf", ["Jb"], "U", () => `U ${builtIn("Jb")}`, rand)!;
    expect(c.alg).toBe(`U ${builtIn("Jb")}`);
    const builtInAufs = drawRecogCase("auf", ["Jb"], "U", builtIn, seeded(5))!.correct;
    expect(c.correct).not.toEqual(builtInAufs);
  });

  it("AUF: an algorithm that doesn't solve the case falls back to the built-in one", () => {
    const c = drawRecogCase("auf", ["Jb"], "U", () => builtIn("T"), seeded(6))!;
    expect(c.alg).toBe(builtIn("Jb"));
    expect(c.correct.length).toBeGreaterThan(0);
  });

  it("AUF: an algorithm that doesn't parse falls back to the built-in one", () => {
    const c = drawRecogCase("auf", ["Jb"], "U", () => "R U (R' F", seeded(7))!;
    expect(c.alg).toBe(builtIn("Jb"));
  });

  it("a name is asked among the selected cases only: PLL all of them, OLL those of its group", () => {
    const rand = seeded(3);
    for (let i = 0; i < 20; i++) expect(drawRecogCase("pll", ["T", "Ja"], "U", builtIn, rand)!.choices).toEqual(["T", "Ja"]);
    // OLL 1 and 2 are Dot cases, OLL 5 a Square on its own here: never asked.
    const pool = ["OLL 1", "OLL 2", "OLL 5"];
    expect(recogPlayable("oll", pool)).toEqual(["OLL 1", "OLL 2"]);
    for (let i = 0; i < 20; i++) expect(drawRecogCase("oll", pool, "U", builtIn, rand)!.choices).toEqual(["OLL 1", "OLL 2"]);
  });

  it("nothing to tell a case from: nothing asked — one PLL, OLLs of different groups; AUF needs no second", () => {
    expect(drawRecogCase("pll", ["T"], "U", builtIn)).toBeNull();
    expect(drawRecogCase("oll", ["OLL 1", "OLL 5", "OLL 33"], "U", builtIn)).toBeNull();
    expect(drawRecogCase("auf", ["T"], "U", builtIn)!.caseId).toBe("T");
  });

  it("an empty pool: nothing", () => {
    expect(drawRecogCase("pll", [], "U", builtIn)).toBeNull();
  });
});

describe("PLL answer pictures", () => {
  it("only the telling side stickers in colour, held as chosen: T shows 6, the top grey", () => {
    const frame = FRAMES.find((f) => f.face.D === "F" && f.face.F === "U")!;
    const p = pllPicture("T", frame)!;
    const held = view(p.state, frame);
    expect(recognizePll(held)?.id).toBe("T");
    let shown = 0;
    for (let i = 0; i < 54; i++) if (maskStateAt(p.mask, p.state, frame.map[i]) === "regular") shown++;
    expect(shown).toBe(6);
    for (let i = 0; i < 9; i++) expect(maskStateAt(p.mask, p.state, frame.map[i])).toBe("ignored");
    expect(colorAt(held, 4)).toBe(colorAt(held, 0));
  });

  it("an unknown case: none", () => {
    expect(pllPicture("OLL 1", FRAMES[0])).toBeNull();
  });
});

describe("results", () => {
  it("count answers, keep the right ones' times (the latest 20)", () => {
    let r = withAnswer({}, "T", false, 900);
    for (let i = 0; i < 25; i++) r = withAnswer(r, "T", true, 1000 + i);
    expect(r.T.n).toBe(26);
    expect(r.T.right).toBe(25);
    expect(r.T.ms).toHaveLength(20);
    expect(r.T.ms[19]).toBe(1024);
    const s = resultSummary(r.T);
    expect(s.accuracy).toBeCloseTo(25 / 26);
    expect(s.avgMs).toBeCloseTo((1005 + 1024) / 2);
    expect(resultSummary(undefined)).toEqual({ accuracy: null, avgMs: null });
  });
});
