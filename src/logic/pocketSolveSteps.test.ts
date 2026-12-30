import "../testSetup";
import { describe, expect, it } from "bun:test";
import { type Frame, IDENTITY_FRAME, applyMoves, formatAlg, invert, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import type { SolveRecord } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { EASIER_BY, algCost } from "./algCost";
import { POCKET_STEP_SETS, isPocketDetour, collectPocketCaseStats, pocketCaseKey, pocketCaseWays, pocketSolveSteps } from "./pocketSolveSteps";

const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
const algOf = (set: Parameters<typeof caseList>[0], name: string) => strip(getDefaultVariant(caseList(set).cases().find((c) => c.name === name)!)!.alg);
/** As a smart cube reports it: quarter turns of its faces, no turns of the whole cube (they only change which faces the next turns are of). */
function quarters(alg: string, frame: Frame): { moves: string[]; frame: Frame } {
  const turned = toFaceTurns(alg, frame);
  return { frame: turned.frame, moves: turned.moves.flatMap((m) => (Math.abs(m.amount) === 2 ? [m.family, m.family] : [m.amount < 0 ? `${m.family}'` : m.family])) };
}

let n = 0;
/** A 2x2 solve of these parts, each begun `pause` ms after the one before and turned 100 ms a quarter turn. */
function solveOf(parts: string[], pause = 1000): SolveRecord {
  const all = parts.join(" ");
  const scramble = formatAlg(invert(parseAlg(all)));
  let t = 0;
  let frame = IDENTITY_FRAME;
  const moves = parts.flatMap((p) => {
    const turned = quarters(p, frame);
    frame = turned.frame;
    return turned.moves.map((move, i) => {
      t += i === 0 ? pause : 100;
      return { move, timestamp: t, relativeMs: t, phase: "active" as const };
    });
  });
  return { id: `pocket-${n++}`, puzzle: "2x2", isDNF: false, scramble, moves, endedAt: 1000 + n, timeMs: t } as unknown as SolveRecord;
}

const SUNE = "R U R' U R U2 R'";
const SWAP = "R U R' U' R' F R2 U' R' U' R U R' F'";
const LAYER = "F' U F R2"; // undone, it leaves a layer on the bottom alone
const LAYER_FACE = "F' U F R2"; // (Ortega's first side may be a whole layer too)
let found = 0;
let twoSided = 0;

describe("the steps of a 2x2 solve", () => {
  it("a layer, the top one colour, the corners home: each with its case, its moves and its times", () => {
    const told = pocketSolveSteps(solveOf([LAYER, SUNE, SWAP]))!;
    expect(told.solved).toBe(true);
    expect(told.steps.map((s) => s.id)).toEqual(["side", "orient", "permute"]);
    const [side, orient, permute] = told.steps;
    expect(side).toMatchObject({ made: "layer", moves: 4, recognitionMs: 1000, executionMs: 400, totalMs: 1400 });
    expect(side!.shortest).toBe(3);
    expect(orient!.case).toMatchObject({ set: "2x2-ortega-oll", name: "Sune", length: 7 });
    expect(orient).toMatchObject({ moves: 7, own: 7, shortest: 7, recognitionMs: 1000, executionMs: 700 });
    expect(permute!.case).toMatchObject({ set: "2x2-ortega-pbl", name: "Adj" });
    expect(permute!.shortest).toBe(13);
    expect(told.steps.reduce((sum, s) => sum + s.totalMs, 0)).toBe(told.steps[2]!.totalMs + 1400 + 1700);
  });

  it("turns of the top before and after an algorithm are not counted against it", () => {
    const [, plain] = pocketSolveSteps(solveOf([LAYER, SUNE]))!.steps;
    const [, around] = pocketSolveSteps(solveOf([LAYER, `U2 ${SUNE} U'`]))!.steps;
    expect(plain!.case).toMatchObject({ set: "2x2-cll" });
    expect(around!.case).toEqual(plain!.case!);
    expect(plain).toMatchObject({ moves: 7, own: 7, shortest: 7 });
    expect(around).toMatchObject({ moves: 9, own: 7, shortest: 7 });
  });

  it("held another way — the first side on a side of the cube as it reports — the top's turns are told by that side", () => {
    for (const hold of ["x", "z", "x2"]) {
      const [, last] = pocketSolveSteps(solveOf([`${hold} ${LAYER}`, `U2 ${SUNE} U'`]))!.steps;
      expect(last).toMatchObject({ moves: 9, own: 7, shortest: 7 });
    }
    // An algorithm with a turn of the top written at its end is counted as the solver's turns are.
    const withTop = caseList("2x2-eg1").cases().map((c) => algOf("2x2-eg1", c.name)).find((a) => /U[2']?$/.test(a))!;
    const told = pocketSolveSteps(solveOf([withTop]))!;
    const last = told.steps[told.steps.length - 1]!;
    expect(last.case).not.toBeNull();
    expect(last.own).toBe(last.shortest!);
  });

  it("two sides whole where the rest begins: the case is the one whose algorithm was turned", () => {
    for (const [name, alg] of [["T 3", "F U' R U2 R' U' F2 R U R'"], ["U 2", "R' U' R2 U R' U2 R U2 R' U R'"]] as const) {
      expect(algOf("2x2-cll", name)).toBe(alg);
      const [, last] = pocketSolveSteps(solveOf([LAYER, `U2 ${alg} U2`]))!.steps;
      expect(last!.case).toMatchObject({ set: "2x2-cll", name });
      expect(last!.own).toBe(last!.shortest!);
    }
  });

  it("a slip in an algorithm doesn't rename its case to the one that is the same position held the other way", () => {
    // (Adj Opp's algorithm with two turns too many is as long as Opp Adj's.)
    const [, , permute] = pocketSolveSteps(solveOf([LAYER, SUNE, "R U' R F F' F2 R' U R'"]))!.steps;
    expect(permute!.case).toMatchObject({ set: "2x2-ortega-pbl", name: "Adj Opp" });
    expect(permute).toMatchObject({ own: 9, shortest: 7 });
  });

  it("each of Ortega's cases is found as itself, after a turn of the top too — the two PBLs that are one position held two ways by the side that was first", () => {
    for (const oll of caseList("2x2-ortega-oll").cases())
      for (const pbl of caseList("2x2-ortega-pbl").cases())
        for (const top of ["", "U"]) {
          const told = pocketSolveSteps(solveOf([LAYER_FACE, `${top} ${algOf("2x2-ortega-oll", oll.name)}`, `${top} ${algOf("2x2-ortega-pbl", pbl.name)}`]))!;
          const orient = told.steps.find((s) => s.id === "orient");
          const permute = told.steps.find((s) => s.id === "permute");
          if (!orient || !permute) continue; // (the two together are an algorithm of another set, or leave a turn)
          found++;
          if (orient.case?.name !== oll.name) {
            // Two sides whole when the first was made: the top is a case over each.
            twoSided++;
            continue;
          }
          expect(permute.case?.name).toBe(pbl.name);
          expect(permute.own).toBe(permute.shortest!);
        }
    expect(found).toBeGreaterThan(60);
    expect(twoSided).toBeLessThanOrEqual(1);
  });

  it("a solve not finished has the steps it got to; one begun by its first turn has no recognition there", () => {
    const whole = solveOf([LAYER, SUNE, SWAP]);
    const cut = { ...whole, id: "cut", moves: whole.moves.slice(0, 13).map((m) => ({ ...m, relativeMs: m.relativeMs - 1000 })) };
    const told = pocketSolveSteps(cut)!;
    expect(told.solved).toBe(false);
    expect(told.steps.map((s) => s.id)).toEqual(["side", "orient"]);
    expect(told.steps[0]).toMatchObject({ recognitionMs: 0, totalMs: 400 });
    expect(told.steps[1]!.case).toMatchObject({ name: "Sune" });
    // Another solve under the same id is another solve.
    expect(pocketSolveSteps({ ...whole, id: "cut" })!.solved).toBe(true);
  });

  it("the rest in one go is a case of CLL, by the name the set gives it", () => {
    const name = caseList("2x2-cll").cases()[5]!.name;
    const told = pocketSolveSteps(solveOf([LAYER, algOf("2x2-cll", name)]))!;
    expect(told.steps.map((s) => s.id)).toEqual(["side", "last"]);
    expect(told.steps[1]!.case).toMatchObject({ set: "2x2-cll", name });
  });

  it("every case of every set is found as itself — or, where two sides are whole at once, as the case it is over the other", () => {
    let other = 0;
    for (const [set, lead] of [["2x2-cll", LAYER], ["2x2-eg1", ""], ["2x2-eg2", ""], ["2x2-ortega-pbl", ""]] as const) {
      for (const c of caseList(set).cases()) {
        const record = solveOf([lead, algOf(set, c.name)].filter(Boolean));
        const told = pocketSolveSteps(record)!;
        const last = told.steps[told.steps.length - 1]!;
        expect(last.case).not.toBeNull();
        // (PBL alone begins with both faces whole, either the first: its names are pinned with Ortega's pairs above.)
        if (set === "2x2-ortega-pbl") expect(last.case!.set).toBe(set);
        else if (last.case!.set !== set || last.case!.name !== c.name) {
          // Two sides of one colour at the step's start (beside the ones across from them): the position is a case over each.
          const at = pocketFacelets(applyMoves(applyMoves(solvedState(), record.scramble), record.moves.slice(0, last.from).map((m) => m.move).join(" ")));
          const whole = [0, 1, 2, 3, 4, 5].filter((f) => new Set(at.slice(f * 4, f * 4 + 4)).size === 1);
          expect(whole.length).toBeGreaterThanOrEqual(2);
          expect(whole.some((f) => whole.some((g) => g !== f && g !== (f + 3) % 6))).toBe(true);
          other++;
        }
      }
    }
    expect(other).toBeLessThan(8);
  });

  it("LEG-1's cases are EG-1's positions: a step done by a LEG-1 algorithm is the EG-1 case it is — no step is named by LEG-1", () => {
    const eg1 = caseList("2x2-eg1").cases();
    for (const c of caseList("2x2-leg1").cases()) {
      const steps = pocketSolveSteps(solveOf([algOf("2x2-leg1", c.name)]))!.steps;
      // (The sheet's cases are numbered as EG-1's are: its Sune 1 is S 1.)
      const same = eg1.filter((e) => e.category === (c.category === "Sune" ? "S" : c.category === "Anti-Sune" ? "AS" : c.category))[Number(c.name.split(" ").at(-1)) - 1]!;
      expect(steps[steps.length - 1]!.case, c.name).toMatchObject({ set: "2x2-eg1", name: same.name });
    }
    expect(POCKET_STEP_SETS.map((s) => s.id)).not.toContain("2x2-leg1");
    expect(POCKET_STEP_SETS.map((s) => s.id).slice(0, 5)).toEqual(["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"]);
  });

  describe("a line by TCLL or LS: a layer twisted or a corner short, then one algorithm of its case, looked at first", () => {
    const FIRST = "F U' R F'";
    const ls = caseList("2x2-ls1").cases()[7]!;
    const tcll = caseList("2x2-tcll-plus").cases()[9]!;
    const turns = (alg: string) => toFaceTurns(alg).moves.length;

    it("is read so: the first side a layer a corner short or twisted, the rest the case — in its algorithm's turns, no detour", () => {
      for (const [set, c, made] of [["2x2-ls1", ls, "short"], ["2x2-tcll-plus", tcll, "twisted"]] as const) {
        const alg = strip(getDefaultVariant(c)!.alg);
        const told = pocketSolveSteps(solveOf([FIRST, alg]))!;
        expect(told.solved).toBe(true);
        expect(told.steps.map((s) => s.id)).toEqual(["side", "last"]);
        expect(told.steps[0]).toMatchObject({ made, moves: 4, recognitionMs: 1000 });
        expect(told.steps[1]!.case).toMatchObject({ set, name: c.name });
        expect(told.steps[1]).toMatchObject({ own: turns(alg), shortest: told.steps[1]!.case!.length, recognitionMs: 1000 });
        expect(isPocketDetour(told.steps[1]!)).toBe(false);
        // With a turn of the top before it, and by another algorithm of the case: the same case, the turn not its own.
        const other = c.algList.find((v) => v !== getDefaultVariant(c))!;
        const around = pocketSolveSteps(solveOf([FIRST, `U ${strip(other.alg)}`]))!.steps[1]!;
        expect(around.case).toMatchObject({ set, name: c.name });
        expect(around.own).toBe(turns(strip(other.alg)));
      }
    });

    it("not where the algorithm wasn't looked at (such a layer comes up on the way to any first side), nor where it wasn't done turn for turn", () => {
      const alg = strip(getDefaultVariant(ls)!.alg);
      // The same turns in one go.
      expect(pocketSolveSteps(solveOf([`${FIRST} ${alg}`]))!.steps[0]!.made).not.toBe("short");
      // A turn and its undoing in the middle of it.
      const tokens = alg.split(" ");
      const slipped = [...tokens.slice(0, 2), "F F'", ...tokens.slice(2)].join(" ");
      expect(pocketSolveSteps(solveOf([FIRST, slipped]))!.steps[0]!.made).not.toBe("short");
    });

    it("a look is a pause long enough to be one: over 400 ms, and over three times the usual between the solve's turns", () => {
      const alg = strip(getDefaultVariant(ls)!.alg);
      expect(pocketSolveSteps(solveOf([FIRST, alg], 300))!.steps[0]!.made).not.toBe("short");
      expect(pocketSolveSteps(solveOf([FIRST, alg], 450))!.steps[0]!.made).toBe("short");
      // Turned slowly, 250 ms a turn: 600 ms is no look, 800 ms is.
      const slow = (pause: number) => {
        const solve = solveOf([FIRST, alg]);
        let t = 0;
        const first = toFaceTurns(FIRST).moves.reduce((n, m) => n + (Math.abs(m.amount) === 2 ? 2 : 1), 0);
        const moves = solve.moves.map((m, i) => ({ ...m, timestamp: (t += i === first ? pause : 250), relativeMs: t }));
        return pocketSolveSteps({ ...solve, id: `${solve.id}-slow-${pause}`, moves, timeMs: t })!.steps[0]!.made;
      };
      expect(slow(600)).not.toBe("short");
      expect(slow(800)).toBe("short");
    });

    it("the scramble such a layer already: no first side to make, the case from the first turn", () => {
      const told = pocketSolveSteps(solveOf([strip(getDefaultVariant(ls)!.alg)]))!;
      expect(told.steps[0]).toMatchObject({ id: "side", made: "short", moves: 0, shortest: 0 });
      expect(told.steps[1]!.case).toMatchObject({ set: "2x2-ls1", name: ls.name });
    });

    it("every algorithm of the sets, after a first side — as written, a turn of the top before it, the cube held another way: its own case but for the few positions that are another's too, or a side and a case of its", () => {
      let algs = 0;
      const read = { own: 0, another: 0, sides: 0 };
      for (const set of POCKET_STEP_SETS.map((s) => s.id).filter((id) => /tcll|ls/.test(id)))
        for (const c of caseList(set).cases())
          for (const [i, v] of c.algList.entries()) {
            // (Each a third of the ways, in turn: the whole is some six thousand solves.)
            const before = ["", "U ", "x y' "][(algs++ + i) % 3]!;
            const told = pocketSolveSteps(solveOf([FIRST, before + strip(v.alg)]))!;
            expect(told.solved).toBe(true);
            const last = told.steps[told.steps.length - 1]!;
            if (told.steps[0]!.made !== "short" && told.steps[0]!.made !== "twisted") read.sides++;
            else if (last.case?.set === set && last.case.name === c.name) read.own++;
            else read.another++;
          }
      expect(algs).toBeGreaterThan(1800);
      expect(read.own / algs).toBeGreaterThan(0.94);
      expect(read.another / algs).toBeLessThan(0.025);
      expect(read.sides / algs).toBeLessThan(0.04);
    }, 30_000);

    it("a solve by its sides stays one: a layer and its CLL case, each looked at", () => {
      const told = pocketSolveSteps(solveOf([LAYER, algOf("2x2-cll", "AS 1")]))!;
      expect(told.steps.map((s) => [s.id, s.made ?? s.case?.set])).toEqual([["side", "layer"], ["last", "2x2-cll"]]);
    });

    it("its case is among the cases of Stats, its first side among the first sides", () => {
      const stats = collectPocketCaseStats([solveOf([FIRST, strip(getDefaultVariant(ls)!.alg)]), solveOf([FIRST, strip(getDefaultVariant(ls)!.alg)])]);
      expect(stats.cases.get(pocketCaseKey({ set: "2x2-ls1", name: ls.name }))).toMatchObject({ count: 2, set: "2x2-ls1" });
      expect(stats.side).toMatchObject({ count: 2, layers: 0, whole: 0 });
    });
  });

  it("a step by a LEG-1 algorithm far longer than its EG-1 case's is no detour: the case's algorithms are LEG-1's of the position too", () => {
    const eg1 = caseList("2x2-eg1").cases();
    let longer = 0;
    let overAnother = 0;
    for (const c of caseList("2x2-leg1").cases())
      for (const v of c.algList) {
        const step = pocketSolveSteps(solveOf([v.alg.replace(/[()]/g, "")]))!.steps.at(-1)!;
        // (A position with a layer on another side too is CLL's case over that one: which side was meant, the moves don't say.)
        if (step.case?.set === "2x2-cll" && ++overAnother) continue;
        expect(step.case?.set, `${c.name} ${v.alg}`).toBe("2x2-eg1");
        expect(isPocketDetour(step), `${c.name} ${v.alg}`).toBe(false);
        if (step.own >= step.case!.length + 4) longer++;
      }
    expect(longer).toBeGreaterThan(0);
    expect(overAnother).toBeLessThan(4);
    // A step that long by no algorithm of either set still is one.
    const as1 = eg1.find((c) => c.name === "AS 1")!;
    expect(isPocketDetour({ case: { set: "2x2-eg1", name: as1.name, length: 6 }, own: 17 })).toBe(true);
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
    const around = solveOf([LAYER, `U ${algOf("2x2-cll", cll)} U`]);
    expect(collectPocketCaseStats([around]).cases.get(pocketCaseKey({ set: "2x2-cll", name: cll }))!.meanMoves).toBe(got.meanMoves);
    expect(side).toMatchObject({ count: 2, layers: 2, meanMoves: 4 });
  });
});

describe("another way to do a 2x2 case", () => {
  it("the easiest of its algorithms where that isn't the default, a shorter one than the turns made", () => {
    let easier = 0;
    let shorter = 0;
    for (const set of ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"] as const)
      for (const c of caseList(set).cases()) {
        const chosen = getDefaultVariant(c)!;
        const costs = c.algList.map((v) => algCost(strip(v.alg), "last-layer", "right")!);
        const mine = costs[c.algList.indexOf(chosen)]!;
        const ways = pocketCaseWays({ set, name: c.name }, 99, "right");
        if (ways.easiest) {
          easier++;
          expect(ways.easiest.variantId).not.toBe(chosen.id);
          expect(ways.easiest.cost).toBe(Math.min(...costs));
          expect(ways.easiest.cost!).toBeLessThanOrEqual(mine * (1 - EASIER_BY));
        } else expect(Math.min(...costs)).toBeGreaterThan(mine * (1 - EASIER_BY));
        if (ways.shorter) {
          shorter++;
          expect(ways.shorter.variantId).not.toBe(chosen.id);
          expect(ways.shorter.variantId).not.toBe(ways.easiest?.variantId);
        }
        // Nothing is shorter than no turns made.
        expect(pocketCaseWays({ set, name: c.name }, 0, "right").shorter).toBeNull();
      }
    expect(easier).toBeGreaterThan(5);
    expect(shorter).toBeGreaterThan(0);
    expect(pocketCaseWays({ set: "2x2-cll", name: "no such case" }, 9, "right")).toEqual({ easiest: null, shorter: null });
    expect(EASIER_BY).toBe(0.1);
    // Easier, though a turn longer than the default (9): both are told.
    expect(pocketCaseWays({ set: "2x2-cll", name: "Pi 3" }, 9, "right").easiest).toMatchObject({ alg: "R U' R U' R' U R' F R2 F'", turns: 10 });
    // Shorter than the turns made, not as short as them; the turning hand's cost.
    const adj = (own: number, hand: "right" | "left" = "right") => pocketCaseWays({ set: "2x2-ortega-pbl", name: "Adj" }, own, hand);
    expect(adj(10).shorter).toMatchObject({ alg: "R' F R' F2 R U' R' F2 R2", turns: 9 });
    expect(adj(9).shorter).toBeNull();
    // A turn of the top at an end is no turn of the algorithm's.
    expect(pocketCaseWays({ set: "2x2-eg1", name: "H 1" }, 99, "right").shorter).toMatchObject({ alg: "R' F R2 U' R2 U' F U R", turns: 9 });
    expect(pocketCaseWays({ set: "2x2-ortega-oll", name: "T" }, 99, "right").easiest).toMatchObject({ alg: "R U R' U' F' U' F", turns: 7 });
    // The turning hand's cost: what is easier for one isn't for the other.
    let lefts = 0;
    let other = 0;
    for (const c of caseList("2x2-cll").cases()) {
      const way = pocketCaseWays({ set: "2x2-cll", name: c.name }, 99, "left").easiest;
      if (way?.variantId !== pocketCaseWays({ set: "2x2-cll", name: c.name }, 99, "right").easiest?.variantId) other++;
      if (!way) continue;
      lefts++;
      expect(way.cost).toBe(algCost(strip(way.alg), "last-layer", "left"));
    }
    expect(lefts).toBeGreaterThan(0);
    expect(other).toBeGreaterThan(0);
  });
});

describe("a 2x2 detour", () => {
  it("a case's step of 1.6 times its algorithm's turns and four over", () => {
    const step = (own: number, length = 7) => ({ own, case: { set: "2x2-cll" as const, name: "Sune 6", length } });
    expect([10, 11, 12].map((own) => isPocketDetour(step(own)))).toEqual([false, false, true]);
    expect([9, 10].map((own) => isPocketDetour(step(own, 6)))).toEqual([false, true]);
    expect([15, 16].map((own) => isPocketDetour(step(own, 10)))).toEqual([false, true]);
    // Four over at the least, whatever the ratio.
    expect([8, 9].map((own) => isPocketDetour({ own, case: { set: "2x2-cll", name: "none such", length: 5 } }))).toEqual([false, true]);
    // As many turns as another of the case's algorithms has: that one, done straight (an H by its 11 or its 14, against the default's 5).
    const h = (own: number) => isPocketDetour({ own, case: { set: "2x2-ortega-oll", name: "H", length: 5 } });
    expect([9, 10, 11, 12, 13, 14, 15].map(h)).toEqual([true, true, false, true, true, false, true]);
    expect(isPocketDetour({ own: 30, case: null })).toBe(false);
    expect(isPocketDetour({ own: 30 })).toBe(false);
  });
});
