import { describe, expect, it } from "bun:test";
import "../testSetup";
import { CORNER_FACELETS, EDGE_FACELETS, IDENTITY_FRAME, MASK_STATES, applyMoves, parseAlg, solvedState, type State } from "@wodzik/cubecore/core";
import { ROUX_TRAINERS } from "@wodzik/cubecore/roux";
import { lseSolver } from "@wodzik/cubecore/solve";
import { edgesOfSet, lseEdges, setCaseMask } from "../logic/edgeView";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { getGroupMeta, resolveStickeringProps } from "../services/algGroupRegistry";
import cases from "./eolr.json";

const PLACES = ["UF", "UB", "DF", "DB", "UL", "UR"]; // lseEdges' order
const start = (setup: string) => applyMoves(solvedState(), parseAlg(setup));
const seen = (s: State) => {
  const edges = lseEdges(s, IDENTITY_FRAME)!;
  const at = (p: string) => edges[PLACES.indexOf(p)];
  return {
    top: ["UF", "UR", "UB", "UL"].filter((p) => !at(p).oriented),
    bottom: ["DF", "DB"].filter((p) => !at(p).oriented),
    sides: PLACES.filter((p) => at(p).side).sort(),
    key: JSON.stringify([edges.map((e) => [e.oriented, e.side]), s[4]]),
  };
};
/** The case whatever the top layer's turn: its four pictures. */
const angles = (s: State) => ["", "U", "U2", "U'"].map((u) => seen(applyMoves(s, parseAlg(u))).key).sort()[0];

describe("the EOLR set", () => {
  const solver = lseSolver(ROUX_TRAINERS.eolr());

  it("starts each case with the blocks and corners solved, and every algorithm of it does EOLR", () => {
    for (const c of cases) {
      const s = start(c.setup);
      expect([0, 1, 2, 3].every((corner) => CORNER_FACELETS[corner].every((f) => s[f] === f))).toBe(true);
      expect(solver.distance(s)).toBeGreaterThan(0);
      expect(c.algList.filter((v) => v.isDefault).length).toBe(1);
      for (const v of c.algList) expect([c.name, v.alg, solver.distance(applyMoves(s, parseAlg(v.alg)))]).toEqual([c.name, v.alg, 0]);
    }
  });

  it("names each case by its misoriented edges, top / bottom, and where UL and UR's edges are", () => {
    for (const c of cases) {
      const { top, bottom, sides } = seen(start(c.setup));
      const [, group, a, b] = c.name.match(/^(.+) \((\w+) (\w+)\)( mirror)?$/)!;
      expect([c.name, [a, b].sort()]).toEqual([c.name, sides]);
      expect(c.category).toBe(group);
      const opposite = top.length === 2 && ["UFUB", "URUL"].includes(top.join(""));
      const counts = group === "Arrow" ? "3 / 1" : group === "All 6" ? "4 / 2" : group.replace(/ (Adj|Opp)/, "");
      expect([c.name, `${top.length} / ${bottom.length}`]).toEqual([c.name, counts]);
      if (top.length === 2) expect([c.name, group.includes("Opp")]).toEqual([c.name, opposite]);
    }
  });

  it("has no case twice, at any turn of the top layer, and has an algorithm of the fewest M and U moves for each", () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    expect(new Set(cases.map((c) => angles(start(c.setup)))).size).toBe(cases.length);
    for (const c of cases) {
      const fewest = Math.min(...c.algList.filter((v) => /^[MU2' ]+$/.test(v.alg)).map((v) => v.alg.split(" ").length));
      expect([c.name, fewest]).toEqual([c.name, solver.distance(start(c.setup))]);
    }
  });

  it("shows UL and UR's edges whole in either edge view, the others by their white or yellow sticker or by orientation", () => {
    const edges = edgesOfSet("eolr")!;
    const base = orbitMaskToCubecore(resolveStickeringProps(getGroupMeta("eolr")!.displayConfig.stickering).stickeringMaskOrbits!);
    const state = (mask: Uint8Array, f: number) => MASK_STATES[mask[f]];
    for (const c of cases.slice(0, 12)) {
      const s = start(c.setup);
      for (const view of ["colours", "orientation"] as const) {
        const mask = setCaseMask(base, c.setup, c.algList[0].alg, edges, view, false)!;
        for (const e of lseEdges(s, IDENTITY_FRAME)!) {
          const states = e.stickers.map((f) => state(mask, f));
          if (e.side) expect(states).toEqual(["regular", "regular"]);
          else if (view === "orientation") expect(states).toEqual(e.oriented ? ["oriented", "oriented"] : ["misoriented", "misoriented"]);
          else expect([states[e.reference], states[1 - e.reference]]).toEqual(["regular", "ignored"]);
        }
      }
      // (the set's own mask already has them whole: the pictures and the algorithm window)
      for (const f of [...EDGE_FACELETS[0], ...EDGE_FACELETS[2]] /* UR, UL */) expect(state(base, f)).toBe("regular");
    }
  });
});
