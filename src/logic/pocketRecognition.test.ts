import "../testSetup";
import { describe, expect, test } from "bun:test";
import { applyMoves, isPocketSolved, pocketFacelets } from "@wodzik/cubecore/core";
import { POCKET_RECOG_MODES, drawPocketRecogCase, pocketRecogAlg, pocketRecogCases, pocketRecogChoices, pocketRecogGroups, pocketRecogPlayable, pocketRecogPool } from "./pocketRecognition";
import { isShortLayerSet } from "./pocketSets";

describe("2x2 recognition", () => {
  test("every set's cases, by shape", () => {
    const shapes = Object.fromEntries(POCKET_RECOG_MODES.map((m) => [m.id, pocketRecogGroups(pocketRecogCases(m.id)).map((g) => `${g.group}:${g.ids.length}`)]));
    expect(shapes["2x2-ortega-oll"]).toEqual(["OLL:7"]);
    expect(shapes["2x2-ortega-pbl"]).toEqual(["PBL:6"]);
    for (const set of ["2x2-cll", "2x2-eg1", "2x2-eg2"]) {
      expect(shapes[set].length).toBe(7);
      expect(pocketRecogCases(set as "2x2-cll").length).toBe(40);
    }
  });

  test("a case is asked among the selected ones of its shape, and among at least two", () => {
    const all = pocketRecogCases("2x2-cll");
    const ls = all.filter((c) => c.group === "L").map((c) => c.id);
    expect(pocketRecogChoices(ls[0], all)).toEqual(ls);
    const pool = pocketRecogPool(all, [ls[0], ls[1], all.find((c) => c.group === "H")!.id]);
    expect(pocketRecogChoices(ls[0], pool)).toEqual([ls[0], ls[1]]);
    // The lone H has nothing to be told from.
    expect(pocketRecogPlayable(pool).map((c) => c.id)).toEqual([ls[0], ls[1]]);
    expect(drawPocketRecogCase(pocketRecogPool(all, [ls[0]]))).toBeNull();
  });

  test("the case shown is the one named: bottom colour down, solved by its algorithm from the side and turn drawn", () => {
    for (const m of POCKET_RECOG_MODES) {
      const cases = pocketRecogCases(m.id);
      for (let i = 0; i < 40; i++) {
        let n = i * 7;
        const rand = () => ((n = (n * 31 + 17) % 97), n / 97);
        const k = drawPocketRecogCase(cases, rand)!;
        expect(k.choices).toContain(k.caseId);
        expect(isPocketSolved(k.state)).toBe(false);
        // (TCLL: a corner of the layer is twisted where it sits — the layer's three other stickers are down.)
        const down = [...pocketFacelets(k.state).slice(12, 16)].filter((c) => c === "D").length;
        if (m.id !== "2x2-ortega-pbl") expect(down).toBe(isShortLayerSet(m.id) ? 3 : 4);
        const alg = cases.find((c) => c.id === k.caseId)!.alg;
        // Some turn of the top and of the whole cube before the algorithm solves it.
        const solved = ["", "U", "U2", "U'"].some((u) => ["", "y", "y2", "y'"].some((y) => isPocketSolved(applyMoves(k.state, `${y} ${u} ${alg}`))));
        expect(solved).toBe(true);
      }
    }
  });

  test("within a shape no two cases look the same from every side", () => {
    // Two cases a player could not tell apart would be the same position up to a turn of the top and of the cube.
    for (const m of POCKET_RECOG_MODES) {
      const cases = pocketRecogCases(m.id);
      for (const g of pocketRecogGroups(cases)) {
        const looks = g.ids.map((id) => {
          const alg = cases.find((c) => c.id === id)!.alg;
          const base = drawPocketRecogCase([{ id, group: "x", alg }, { id: "other", group: "x", alg }], () => 0)!.state;
          return new Set(["", "U", "U2", "U'"].flatMap((u) => ["", "y", "y2", "y'"].map((y) => pocketFacelets(applyMoves(base, `${u} ${y}`)))));
        });
        for (let a = 0; a < looks.length; a++) for (let b = a + 1; b < looks.length; b++) expect([...looks[a]].some((x) => looks[b].has(x))).toBe(false);
      }
    }
  });

  test("a mistyped default algorithm of the user's own gives way to the bundled one", () => {
    const bundled = { alg: "R U R' U R U2 R'", builtIn: true };
    const own = (alg: string) => [bundled, { alg, isDefault: true }];
    expect(pocketRecogAlg(own("R U R' U R U2 R' )("))).toBe(bundled.alg);
    expect(pocketRecogAlg(own("R U R' U'"))).toBe(bundled.alg);
    expect(pocketRecogAlg(own("R R'"))).toBe(bundled.alg);
    // Another algorithm for the same case, from another side and ending a turn off, stays.
    expect(pocketRecogAlg(own("y U2 R U R' U R U2 R' U"))).toBe("y U2 R U R' U R U2 R' U");
    // A case of the user's own: its algorithm, if it is one.
    expect(pocketRecogAlg([{ alg: "R U R' U'", isDefault: true }])).toBe("R U R' U'");
    expect(pocketRecogAlg([{ alg: "R R'", isDefault: true }])).toBeNull();
    expect(pocketRecogAlg([])).toBeNull();
  });
});
