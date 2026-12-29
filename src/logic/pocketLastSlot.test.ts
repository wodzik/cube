import { describe, expect, it } from "bun:test";
import { applyMoves, invert, parseAlg, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { pocketKey } from "@wodzik/cubecore/solve";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";
import { POCKET_SETS, isLastSlotSet } from "./pocketSets";
import { pocketPictureSetup } from "./puzzle";

const SETS = POCKET_SETS.filter((s) => isLastSlotSet(s.id));
const plain = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();

describe("the LS sets (2x2)", () => {
  it("nine sets of 54 cases, nine groups of six, each case with an algorithm that begins it", () => {
    expect(SETS.map((s): string => s.label)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `LS-${n}`));
    for (const set of SETS) {
      const cases = caseList(set.id).cases();
      expect(cases.length, set.id).toBe(54);
      const groups = new Map<string, number>();
      for (const c of cases) groups.set(c.category ?? "", (groups.get(c.category ?? "") ?? 0) + 1);
      expect([...groups.values()], set.id).toEqual(Array.from({ length: 9 }, () => 6));
      expect(new Set(cases.map((c) => c.name)).size).toBe(54);
      for (const c of cases) expect(getDefaultVariant(c)?.alg.trim(), `${set.id} ${c.name}`).toBeTruthy();
    }
  });

  it("a case is three corners of the bottom layer in their places and the fourth on top, a corner of the top in its place: so its default algorithm begins, the cube level", () => {
    for (const set of SETS)
      for (const c of caseList(set.id).cases()) {
        const alg = parseAlg(plain(getDefaultVariant(c)!.alg));
        // (The whole-cube turns the algorithm makes, undone: the bottom's colour is the cube's own bottom's.)
        const level = invert(alg.filter((m) => "xyz".includes(m.family)));
        const f = pocketFacelets(applyMoves(solvedState(), invert([...alg, ...level])));
        const count = (side: number, colour: string) => [...f.slice(side * 4, side * 4 + 4)].filter((x) => x === colour).length;
        expect(count(3, "D"), `${set.id} ${c.name}`).toBe(3);
        // The fourth bottom sticker is no corner of the bottom's turned over: its corner's D sticker is on the top layer — and the three in place agree around the sides (two pairs of side stickers alike, low on their sides).
        expect([0, 1, 2, 4, 5].reduce((n, side) => n + count(side, "D"), 0), `${set.id} ${c.name}`).toBe(1);
        const picture = pocketFacelets(applyMoves(solvedState(), pocketPictureSetup(getDefaultVariant(c)!.alg)));
        expect([...picture.slice(12, 16)].filter((x) => x === "D").length, `${set.id} ${c.name} pictured`).toBe(3);
      }
  });

  it("486 cases, no two of them one position — in a set or across the sets", () => {
    // (A case's positions: as its algorithm begins, the cube level and the bottom's colour down, at any turn of the top before it and after.)
    const TOPS = ["", "U", "U2", "U'"];
    const seen = new Map<string, string>();
    for (const set of SETS)
      for (const c of caseList(set.id).cases()) {
        const name = `${set.id} ${c.name}`;
        const alg = parseAlg(plain(getDefaultVariant(c)!.alg));
        const level = invert(alg.filter((m) => "xyz".includes(m.family)));
        for (const before of TOPS)
          for (const after of TOPS) {
            const key = pocketKey(applyMoves(solvedState(), invert([...parseAlg(before), ...alg, ...level, ...parseAlg(after)])));
            const other = seen.get(key);
            if (other && other !== name) throw new Error(`${name} and ${other} are one position`);
            seen.set(key, name);
          }
      }
    expect(new Set(seen.values()).size).toBe(486);
  });
});
