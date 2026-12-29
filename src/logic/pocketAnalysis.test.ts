import { describe, expect, it } from "bun:test";
import { FACES, IDENTITY_FRAME, applyMoves, formatAlg, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { pocketGoalDistance, pocketGoalDone, pocketGoalSolutions, pocketScramble, solvePocket } from "@wodzik/cubecore/solve";
import { POCKET_FIRST_EXTRA, POCKET_METHODS, type PocketLine, pocketAlgCore, pocketLines, pocketRowText } from "./pocketAnalysis";
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";

/** The turns saved where a line's steps meet: one for each pair of rows that do, two where they undo each other. */
const turnsOf = (line: PocketLine) => line.rows.flatMap((r) => r.moves).filter((m) => !"xyz".includes(m.family)).length;

/** A small generator, so that a failure can be made again. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("a 2x2 scramble by method", () => {
  it("every line of every method solves the scramble: a line for every first side there is, in each colour, up to two turns longer than the colour's shortest", () => {
    const random = seeded(7);
    for (let i = 0; i < 12; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      const start = applyMoves(solvedState(), scramble);
      for (const method of POCKET_METHODS) {
        const lines = pocketLines(scramble, method);
        const goal = method === "cll" ? "layer" : "face";
        expect([...new Set(lines.map((l) => l.face))].sort()).toEqual([...FACES].sort());
        expect(lines.map((l) => l.length)).toEqual(lines.map((l) => l.length).sort((a, b) => a - b));
        // Every way to the first side is a line (but one that is another colour's too, which is that colour's), and no line twice.
        const firsts = FACES.flatMap((face) => pocketGoalSolutions(start, goal, face, Infinity, POCKET_FIRST_EXTRA).map((w) => formatAlg(w)));
        expect(new Set(lines.map((l) => formatAlg(l.rows[0]!.moves)))).toEqual(new Set(firsts));
        const whole = lines.map((l) => `${l.first} ${formatAlg(l.rows.flatMap((r) => r.moves))}`);
        expect(new Set(whole).size).toBe(whole.length);
        for (const line of lines) {
          expect(isPocketSolved(applyMoves(start, line.rows.flatMap((r) => r.moves)))).toBe(true);
          expect(line.length).toBeGreaterThanOrEqual(solvePocket(start).length);
          expect(line.rows[0]!.label).toBe(method === "cll" ? "Layer" : "Face");
          // The first side is made in the line's colour, in no more than two turns over the fewest there are to it.
          const made = applyMoves(start, line.rows[0]!.moves);
          expect(pocketGoalDone(made, goal, line.face)).toBe(true);
          expect(line.first).toBe(line.rows[0]!.moves.length);
          expect(line.first).toBeLessThanOrEqual(pocketGoalDistance(start, goal, line.face) + POCKET_FIRST_EXTRA);
          // Its length: its turns, less what is saved where steps meet — marked on both rows, and only where they do.
          const meets = line.rows.filter((r) => r.joinsNext).length;
          expect(line.rows.filter((r) => r.joinsLast).length).toBe(meets);
          for (const [k, row] of line.rows.entries()) if (row.joinsNext) expect(line.rows[k + 1]?.joinsLast).toBe(true);
          expect(turnsOf(line) - line.length).toBeGreaterThanOrEqual(meets);
          expect(turnsOf(line) - line.length).toBeLessThanOrEqual(2 * meets);
          // In a row, no turn of a face twice running (a turn of the top written in an algorithm and the one before it are one).
          for (const row of line.rows) expect(formatAlg(row.moves)).not.toMatch(/\b([RUFLDB])[2']? \1[2']?( |$)/);
          for (const row of line.rows.slice(1)) {
            if (!row.case || row.other) continue;
            // An algorithm row is its case's algorithm and at most a turn of the top before it and after.
            expect(row.moves.filter((m) => !"xyz".includes(m.family)).length).toBeLessThanOrEqual(row.case.length + 2);
          }
          // Ortega's OLL is done over the first side: it is still whole after it.
          const oll = line.rows.findIndex((r) => r.case?.set === "2x2-ortega-oll");
          if (oll > 0) expect(pocketGoalDone(applyMoves(start, line.rows.slice(0, oll + 1).flatMap((r) => r.moves)), "face", line.face)).toBe(true);
        }
      }
    }
  });

  it("the steps are the method's: Ortega's OLL then PBL, CLL's one algorithm of CLL, EG's one of its three sets", () => {
    const random = seeded(11);
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(scramble, method)) {
          const sets = line.rows.slice(1).map((r) => r.case?.set ?? "turn");
          for (const s of sets) seen.add(s);
          if (method === "ortega") expect(sets.every((s) => s === "2x2-ortega-oll" || s === "2x2-ortega-pbl" || s === "turn")).toBe(true);
          if (method === "cll") expect(sets.every((s) => s === "2x2-cll" || s === "2x2-ortega-pbl" || s === "turn")).toBe(true);
          if (method === "eg") expect(sets.every((s) => s !== "2x2-ortega-oll")).toBe(true);
          if (method !== "ortega") expect(sets.filter((s) => s !== "turn").length).toBeLessThanOrEqual(1);
        }
    }
    for (const set of ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2"]) expect(seen.has(set)).toBe(true);
  });

  it("a cube with a layer made and a Sune left: CLL's line is the Sune, no first step", () => {
    const lines = pocketLines("R U2 R' U' R U' R'", "cll");
    expect(lines[0]!.length).toBe(7);
    const best = lines.find((l) => l.first === 0);
    expect(best!.rows[0]).toMatchObject({ moves: [], detail: "made already" });
    expect(best!.rows[1]!.case).toMatchObject({ set: "2x2-cll" });
    expect(best!.length).toBe(7);
  });

  it("turns of the whole cube that follow each other are written as one", () => {
    const random = seeded(3);
    for (let i = 0; i < 20; i++)
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(formatAlg(pocketScramble({ random }).moves), method))
          for (const row of line.rows) expect(formatAlg(row.moves)).not.toMatch(/\b([xyz])[2']? \1/);
  });

  it("an algorithm with a turn of the top written at its start is not turned back first", () => {
    // (the reviewer's scramble: the EG line over yellow was U U' … U' U, 19 turns for 15)
    const lines = pocketLines("R2 F' U' R2 U2 F2 U' R", "eg").filter((l) => l.face === "D");
    expect(lines[0]!.length).toBeLessThanOrEqual(15);
    for (const l of lines) expect(l.rows.map((r) => formatAlg(r.moves)).join(" | ")).not.toMatch(/\bU[2']? U/);
  });

  it("where two sides are whole after the first, the algorithm is the one over the first side", () => {
    const line = pocketLines("R2 F' U' R2 U2 F2 U' R", "cll").find((l) => l.face === "B")!;
    expect(line.rows[1]!.case).toBeDefined();
    const before = applyMoves(applyMoves(solvedState(), "R2 F' U' R2 U2 F2 U' R"), line.rows[0]!.moves);
    // Held as the row holds it, the blue layer is down: the side under is one colour, blue's.
    const hold = line.rows[1]!.moves.filter((m, i, all) => "xyz".includes(m.family) && all.slice(0, i).every((x) => "xyz".includes(x.family)));
    expect(pocketFacelets(applyMoves(before, hold)).slice(12, 16)).toBe("BBBB");
  });

  it("an algorithm that tilts the cube keeps its turns as written: its U is not the top's all through", () => {
    const tilted = parseAlg("x L U R' U' L' U R U'");
    expect(pocketAlgCore(tilted)).toEqual(tilted);
    // (What is before the tilt is the top's.)
    expect(formatAlg(pocketAlgCore(parseAlg("y' U2 x R' U' R U' R' U' R U' R' U2 R")))).toBe("y' x R' U' R U' R' U' R U' R' U2 R");
    expect(formatAlg(pocketAlgCore(parseAlg("R U z R U")))).toBe("R U z R U");
    expect(formatAlg(pocketAlgCore(parseAlg("y U2 R U R' U R U2 R' U' y'")))).toBe("y R U R' U R U2 R' y'");
    expect(formatAlg(pocketAlgCore(parseAlg("U R U' R' F' U' F2 R U' R'")))).toBe("R U' R' F' U' F2 R U' R'");
  });

  it("a PBL is of both faces: it is done over the first side or the one across, whichever is shorter", () => {
    const lines = pocketLines("R2 F' U' R2 U2 F2 U' R", "ortega").filter((l) => l.face === "R");
    /** The colour down as the line's PBL is held. */
    const under = (line: PocketLine) => {
      const pbl = line.rows.findIndex((r) => r.case?.set === "2x2-ortega-pbl");
      if (pbl < 0) return null;
      const before = applyMoves(applyMoves(solvedState(), "R2 F' U' R2 U2 F2 U' R"), line.rows.slice(0, pbl).flatMap((r) => r.moves));
      const hold = line.rows[pbl]!.moves.filter((m, i, all) => "xyz".includes(m.family) && all.slice(0, i).every((x) => "xyz".includes(x.family)));
      return pocketFacelets(applyMoves(before, hold)).slice(12, 16);
    };
    const held = lines.map(under).filter((u) => u !== null);
    expect(held.every((u) => u === "RRRR" || u === "LLLL")).toBe(true);
    expect(held).toContain("LLLL");
    expect(held).toContain("RRRR");
  });

  it("one turn from solved, whichever side's: the line is that turn", () => {
    for (const turn of ["R", "F2", "U'"])
      for (const method of POCKET_METHODS) {
        const [best] = pocketLines(turn, method);
        expect(best!.length).toBe(1);
        // (Over the side the turn leaves whole, the first side is made already and the turn is the last.)
        expect(pocketLines(turn, method).some((l) => l.length === 1 && l.rows[0]!.moves.length === 0 && l.rows[1]?.label === "Last turn")).toBe(true);
      }
  });

  it("not a scramble: it says so", () => {
    expect(() => pocketLines("R U bogus", "cll")).toThrow();
  });

  it("turns that meet between steps are one turn of the line's length, written with a bracket to each other", () => {
    const random = seeded(21);
    let met = 0;
    let undone = 0;
    for (let i = 0; i < 6; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(scramble, method)) {
          const text = line.rows.map(pocketRowText);
          for (const [k, row] of line.rows.entries()) {
            expect(text[k]!.includes("(")).toBe(!!row.joinsNext);
            expect(text[k]!.includes(")")).toBe(!!row.joinsLast);
            if (!row.joinsNext) continue;
            // The two turns are of one face to the cube: as it reports them, the one letter running.
            const upTo = line.rows.slice(0, k + 1).flatMap((r) => r.moves);
            const turns = toFaceTurns(line.rows.flatMap((r) => r.moves), IDENTITY_FRAME, { pocket: true }).moves;
            const at = toFaceTurns(upTo, IDENTITY_FRAME, { pocket: true }).moves.length;
            expect(turns[at - 1]!.family).toBe(turns[at]!.family);
            met++;
            if ((turns[at - 1]!.amount + turns[at]!.amount) % 4 === 0) undone++;
          }
          // Without the brackets, the moves as they are.
          expect(text.join(" ").replace(/[()]/g, "")).toBe(line.rows.map((r) => formatAlg(r.moves)).filter(Boolean).join(" "));
        }
    }
    expect(met).toBeGreaterThan(500);
    expect(undone).toBeGreaterThan(0);
  });

  it("an algorithm that isn't the case's default is taken only where it is shorter, and says so", () => {
    const random = seeded(33);
    let others = 0;
    for (let i = 0; i < 6; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(scramble, method))
          for (const row of line.rows) {
            if (!row.case) continue;
            const c = caseList(row.case.set).cases().find((x) => x.name === row.case!.name)!;
            // (By its turns of faces: a turn of the whole cube it begins with and the hold's can be written as one.)
            const faces = (moves: readonly { family: string }[]) => formatAlg(moves.filter((m) => !"xyz".includes(m.family)) as never);
            const core = (alg: string) => faces(pocketAlgCore(parseAlg(alg.replace(/[()[\]]/g, " "))));
            const written = faces(row.moves);
            const of = c.algList.find((v) => written.includes(core(v.alg)));
            expect(of).toBeDefined();
            if (row.other) others++;
            else expect(written).toContain(core(getDefaultVariant(c)!.alg));
          }
    }
    expect(others).toBeGreaterThan(100);
  });
});
