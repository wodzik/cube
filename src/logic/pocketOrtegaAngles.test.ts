import "../testSetup";
import { describe, expect, it } from "bun:test";
import { IDENTITY_FRAME, type State, applyMoves, formatAlg, invert, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { layer } from "../../scripts/ortega-angles";
import { costRuleOf } from "../services/algCostRule";
import { caseList } from "../services/caseList";
import { algCost } from "./algCost";
import { getDefaultVariant } from "./algGroupConfig";
import { POCKET_RECOG_MODES, isPocketRecogMode } from "./pocketRecognition";
import { isAngleSet, isOrientSet } from "./pocketSets";
import { canonical } from "./turns";

const before = (alg: string): State => applyMoves(solvedState(), formatAlg(invert(parseAlg(alg))));
/** Where the top's and the bottom's colours are, whatever else. */
const shape = (s: State) => [...pocketFacelets(s)].map((c) => (c === "U" || c === "D" ? c : "x")).join("");
const TURNS = ["", "U", "U2", "U'"];
/** Solved but for a turn of the top, top and bottom where they were. */
const done = (s: State) => /^UUUU.{8}DDDD/.test(pocketFacelets(s)) && TURNS.some((t) => isPocketSolved(applyMoves(s, t)));
const base = (name: string) => name.split(" · ")[0]!;
const standard = (set: "2x2-ortega-oll" | "2x2-ortega-pbl", name: string) => getDefaultVariant(caseList(set).cases().find((c) => c.name === base(name))!)!.alg;

describe("Ortega by angle: a standard case as it is seen from each side, its algorithms from there with no turn of the cube", () => {
  const oll = caseList("2x2-ortega-oll-angles").cases();
  const pbl = caseList("2x2-ortega-pbl-angles").cases();

  it("the sets: every OLL from each side it looks another from, every PBL by where its bars are", () => {
    expect(oll.length).toBe(26);
    expect(pbl.length).toBe(30);
    const count = (cases: typeof oll) => Object.fromEntries([...new Set(cases.map((c) => base(c.name)))].map((b) => [b, cases.filter((c) => base(c.name) === b).length]));
    expect(count(oll)).toEqual({ Sune: 4, "Anti Sune": 4, Pi: 4, P: 4, L: 4, T: 4, H: 2 });
    expect(count(pbl)).toEqual({ Adj: 4, Opp: 1, "Opp Opp": 1, "Adj Adj": 16, "Adj Opp": 4, "Opp Adj": 4 });
    for (const c of [...oll, ...pbl]) {
      expect(c.algList.length).toBeGreaterThanOrEqual(2);
      expect(c.algList.length).toBeLessThanOrEqual(4);
      for (const v of c.algList) expect(v.alg).toMatch(/^([RUFLDB][2']?)( [RUFLDB][2']?)*$/);
      // No two the same turns of the cube held another way (on a 2x2 an L is an R with the other hand, and a U next to a D one turn of the cube).
      const turns = c.algList.map((v) => formatAlg(canonical(toFaceTurns(v.alg, IDENTITY_FRAME, { pocket: true }).moves)));
      expect(new Set(turns).size).toBe(turns.length);
    }
    // One in R U F alone in nearly every case (not where its turns are a cheaper one's, held another way).
    expect([...oll, ...pbl].filter((c) => c.algList.some((v) => !/[LDB]/.test(v.alg))).length).toBeGreaterThanOrEqual(54);
  });

  it("an OLL case is its standard case seen from that side, each from another; every algorithm of it makes the top one colour from exactly there, the side made staying the cube's bottom", () => {
    const seen = new Set<string>();
    for (const c of oll) {
      const start = before(getDefaultVariant(c)!.alg);
      const side = c.name.includes(" · ") ? c.name.split(" · ")[1]! : "";
      expect(shape(start)).toBe(shape(before(`${side} ${standard("2x2-ortega-oll", c.name)}`.trim())));
      seen.add(shape(start));
      for (const v of c.algList) {
        const end = pocketFacelets(applyMoves(start, v.alg));
        expect(end.slice(0, 4)).toBe("UUUU");
        expect(end.slice(12, 16)).toBe("DDDD");
        expect(toFaceTurns(v.alg, IDENTITY_FRAME, { pocket: true }).frame.face.D).toBe("D");
      }
    }
    expect(seen.size).toBe(oll.length);
  });

  it("a PBL case is where its layers' bars are; every algorithm of it leaves the cube solved but for a turn of the top, however the layers' colours met", () => {
    for (const c of pbl) {
      const usual = standard("2x2-ortega-pbl", c.name);
      const starts = TURNS.flatMap((top) => ["", "D", "D2", "D'"].map((bottom) => before(`${top} ${bottom} ${usual}`.trim()))).filter((s) => {
        const [above, below] = [layer(pocketFacelets(s), true), layer(pocketFacelets(s), false)];
        const where = [above !== "whole" && above !== "none" ? `top ${above}` : "", below !== "whole" && below !== "none" ? `bottom ${below}` : ""].filter(Boolean).join(", ");
        return (where ? `${base(c.name)} · ${where}` : base(c.name)) === c.name;
      });
      expect(starts.length).toBe({ Adj: 4, Opp: 16, "Opp Opp": 16, "Adj Adj": 1, "Adj Opp": 4, "Opp Adj": 4 }[base(c.name)]!);
      for (const v of c.algList) {
        expect(done(applyMoves(before(getDefaultVariant(c)!.alg), v.alg))).toBe(true);
        for (const s of starts) expect(done(applyMoves(s, v.alg))).toBe(true);
      }
    }
  });

  it("every turn of an algorithm counts — one of the top first too — and the default is the cheapest to execute", () => {
    for (const set of ["2x2-ortega-oll-angles", "2x2-ortega-pbl-angles"] as const) {
      expect(costRuleOf(set)).toBe("whole");
      for (const c of caseList(set).cases()) {
        const costs = c.algList.map((v) => algCost(v.alg, "whole", "right")!);
        expect(costs[c.algList.indexOf(getDefaultVariant(c)!)]).toBe(Math.min(...costs));
      }
    }
    expect(costRuleOf("2x2-ortega-oll")).toBe("last-layer");
  });

  it("they are no modes of Recognition (a case is shown from a random side there), and an OLL of them is done when the top is one colour", () => {
    expect(POCKET_RECOG_MODES.some((m) => isAngleSet(m.id))).toBe(false);
    expect(isPocketRecogMode("2x2-ortega-oll-angles")).toBe(false);
    expect(isPocketRecogMode("2x2-ortega-oll")).toBe(true);
    expect(isOrientSet("2x2-ortega-oll-angles")).toBe(true);
    expect(isOrientSet("2x2-ortega-pbl-angles")).toBe(false);
  });
});
