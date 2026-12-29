import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { FACES, IDENTITY_FRAME, applyMoves, formatAlg, invert, isPocketSolved, parseAlg, pocketFacelets, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { pocketGoalDistance, pocketGoalDone, pocketGoalSolutions, pocketOrientWith, pocketOriented, pocketScramble, pocketSolveWith, solvePocket } from "@wodzik/cubecore/solve";
import { POCKET_FIRST_EXTRA, POCKET_METHODS, pocketAlgCore, pocketLineLength, pocketLines, pocketRowText, type PocketLine } from "./pocketAnalysis";
import { pocketCasesAt, pocketOrientCases } from "./pocketSolveSteps";
import { POCKET_SETS, type PocketSet, isLastSlotSet, isShortLayerSet, isTwistedLayerSet } from "./pocketSets";

const LS_SETS = POCKET_SETS.map((s) => s.id).filter(isLastSlotSet);
import { caseList } from "../services/caseList";
import { getDefaultVariant } from "./algGroupConfig";

// (A scramble's lines over five methods, the first with the 2x2's tables to build: seconds on a slow machine.)
setDefaultTimeout(120_000);

/** A small generator, so that a failure can be made again. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("a 2x2 scramble by method", () => {
  it("every line of every method solves the scramble: a line for every first side there is, in each colour, up to two turns longer than the colour's shortest", () => {
    const random = seeded(7);
    for (let i = 0; i < 8; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      const start = applyMoves(solvedState(), scramble);
      for (const method of POCKET_METHODS) {
        const lines = pocketLines(scramble, method);
        const goal = method === "cll" ? "layer" : method === "tcll" ? "twisted" : method === "ls" ? "short" : "face";
        expect([...new Set(lines.flatMap((l) => l.faces))].sort()).toEqual([...FACES].sort());
        for (const l of lines) expect(l.faces[0]).toBe(l.face);
        expect(lines.map((l) => l.length)).toEqual(lines.map((l) => l.length).sort((a, b) => a - b));
        // Every way to the first side is a line of its colour (one that makes two colours' sides: one line, of both), and no line twice.
        for (const face of FACES) {
          const mine = new Set(lines.filter((l) => l.faces.includes(face)).map((l) => formatAlg(l.rows[0]!.moves)));
          expect(mine).toEqual(new Set(pocketGoalSolutions(start, goal, face, Infinity, POCKET_FIRST_EXTRA).map((w) => formatAlg(w))));
        }
        const whole = lines.map((l) => `${l.first} ${formatAlg(l.rows.flatMap((r) => r.moves))}`);
        expect(new Set(whole).size).toBe(whole.length);
        for (const line of lines) {
          expect(isPocketSolved(applyMoves(start, line.rows.flatMap((r) => r.moves)))).toBe(true);
          expect(line.length).toBeGreaterThanOrEqual(solvePocket(start).length);
          expect(line.rows[0]!.label).toBe(method === "cll" ? "Layer" : method === "tcll" ? "Twisted layer" : method === "ls" ? "Short layer" : "Face");
          // The first side is made in the line's colour, in no more than two turns over the fewest there are to it.
          const made = applyMoves(start, line.rows[0]!.moves);
          expect(pocketGoalDone(made, goal, line.face)).toBe(true);
          expect(line.first).toBe(line.rows[0]!.moves.length);
          expect(line.first).toBeLessThanOrEqual(pocketGoalDistance(start, goal, line.face) + POCKET_FIRST_EXTRA);
          // Its length: each row's turns as the cube reports them, and where rows meet — one face — one turn, or none and on to the turns behind.
          const all = line.rows.flatMap((r) => r.moves);
          const told = toFaceTurns(all, IDENTITY_FRAME, { pocket: true }).moves;
          const left: { family: string; amount: number; row: number }[] = [];
          let seen = 0;
          for (const row of line.rows.keys()) {
            const upTo = toFaceTurns(line.rows.slice(0, row + 1).flatMap((x) => x.moves), IDENTITY_FRAME, { pocket: true }).moves.length;
            for (const m of told.slice(seen, upTo)) {
              const before = left[left.length - 1];
              if (!before || before.family !== m.family || before.row === row) left.push({ family: m.family, amount: m.amount, row });
              else {
                left.pop();
                const sum = (((before.amount + m.amount) % 4) + 4) % 4;
                if (sum) left.push({ family: m.family, amount: sum, row });
              }
            }
            seen = upTo;
          }
          expect(line.length).toBe(left.length);
          expect(pocketLineLength(line.rows.map((r) => r.moves))).toBe(left.length);
          // No more is saved than the rows that meet can give, and no less than one each.
          const meets = line.rows.filter((r) => r.joinsNext).length;
          expect(told.length - line.length).toBeGreaterThanOrEqual(meets);
          if (!meets) expect(line.length).toBe(told.length);
          // Rows are marked as meeting exactly where the turn one ends in and the next one's first are of one face to the cube.
          let at = 0;
          for (const [k, row] of line.rows.entries()) {
            at += toFaceTurns(row.moves, IDENTITY_FRAME, { pocket: true }).moves.length;
            const next = line.rows[k + 1];
            const meet = !!next && at > 0 && at < told.length && told[at - 1]!.family === told[at]!.family;
            expect(!!row.joinsNext, `${scramble} | ${line.rows.map((r) => formatAlg(r.moves)).join(" | ")}`).toBe(meet);
            if (next) expect(!!next.joinsLast).toBe(meet);
          }
          expect(line.rows[0]!.joinsLast).toBeUndefined();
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

  it("the steps are the method's: Ortega's OLL then PBL, CLL's one algorithm of CLL, EG's one of its sets (LEG-1's among them), TCLL's one of its two, LS's one of its nine", () => {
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
          if (method === "eg") expect(sets.every((s) => s !== "2x2-ortega-oll" && !isShortLayerSet(s))).toBe(true);
          // (A layer a corner short is never a turn from solved either.)
          if (method === "ls") expect(sets.length === 1 && isLastSlotSet(sets[0]!)).toBe(true);
          // (A layer with a corner twisted is never a turn from solved: always its algorithm.)
          if (method === "tcll") expect(sets.length === 1 && isTwistedLayerSet(sets[0]!)).toBe(true);
          if (method !== "eg") expect(sets.includes("2x2-leg1")).toBe(false);
          if (method !== "ortega") expect(sets.filter((s) => s !== "turn").length).toBeLessThanOrEqual(1);
        }
    }
    for (const set of ["2x2-ortega-oll", "2x2-ortega-pbl", "2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-leg1", "2x2-tcll-plus", "2x2-tcll-minus", ...LS_SETS]) expect(seen.has(set)).toBe(true);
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
      // (Not TCLL or LS: their first step is a layer with a corner twisted or out of it, which a cube a turn from solved has to be taken apart for.)
      for (const method of POCKET_METHODS.filter((m) => m !== "tcll" && m !== "ls")) {
        const [best] = pocketLines(turn, method);
        expect(best!.length).toBe(1);
        // (Over the side the turn leaves whole, the first side is made already and the turn is the last.)
        expect(pocketLines(turn, method).some((l) => l.length === 1 && l.rows[0]!.moves.length === 0 && l.rows[1]?.label === "Last turn")).toBe(true);
      }
  });

  it("TCLL: the first step leaves a layer but for a corner twisted in its place, and the algorithm is of the set that corner's twist is", () => {
    // What TCLL+ Hammer 1 solves: no first step, the line is that algorithm (or another of the case as short).
    const hammer = getDefaultVariant(caseList("2x2-tcll-plus").cases()[0]!)!.alg.replace(/[()]/g, "");
    const at = formatAlg(invert(parseAlg(hammer)));
    const [best] = pocketLines(at, "tcll");
    expect(best!.rows[0]).toMatchObject({ moves: [], detail: "made already" });
    expect(best!.rows[1]!.case).toMatchObject({ set: "2x2-tcll-plus", name: caseList("2x2-tcll-plus").cases()[0]!.name });
    expect(best!.length).toBeLessThanOrEqual(parseAlg(hammer).length);
    // A cube a turn from solved has no layer twisted: the method takes it apart first.
    const far = pocketLines("R", "tcll");
    expect(far.length).toBeGreaterThan(0);
    for (const l of far) {
      expect(l.first).toBeGreaterThan(0);
      expect(isPocketSolved(applyMoves(applyMoves(solvedState(), "R"), l.rows.flatMap((r) => r.moves)))).toBe(true);
    }
  });

  it("LS: the first step leaves a layer a corner short, and the algorithm is of the LS set the position is", () => {
    // What LS-1's first case solves: no first step, the line is that algorithm (or another as short).
    const first = caseList("2x2-ls1").cases()[0]!;
    const alg = getDefaultVariant(first)!.alg.replace(/[()]/g, "");
    const [best] = pocketLines(formatAlg(invert(parseAlg(alg))), "ls");
    expect(best!.rows[0]).toMatchObject({ moves: [], detail: "made already" });
    expect(isLastSlotSet(best!.rows[1]!.case!.set)).toBe(true);
    expect(best!.length).toBeLessThanOrEqual(parseAlg(alg).length);
    expect(pocketLines(formatAlg(invert(parseAlg(alg))), "ls").some((l) => l.rows[1]?.case?.set === "2x2-ls1" && l.rows[1].case.name === first.name)).toBe(true);
  });

  it("EG with LEG-1: every EG-1 position has its LEG-1 case, and the line is by whichever set's algorithm is shorter there (as short: the default one, EG-1's first)", () => {
    const random = seeded(77);
    let leg = 0;
    let eg1 = 0;
    for (let i = 0; i < 6; i++) {
      const scramble = formatAlg(pocketScramble({ random }).moves);
      const start = applyMoves(solvedState(), scramble);
      for (const line of pocketLines(scramble, "eg")) {
        const row = line.rows[1];
        if (row?.case?.set !== "2x2-leg1" && row?.case?.set !== "2x2-eg1") continue;
        const state = applyMoves(start, line.rows[0]!.moves);
        // The shortest line by each of the two sets' algorithms for the position, over the first side.
        const least = (set: PocketSet) =>
          Math.min(
            ...pocketCasesAt(state, [set]).flatMap((hit) =>
              hit.algs.flatMap((alg) => {
                const use = pocketSolveWith(state, pocketAlgCore(alg), [line.face]);
                return use ? [pocketLineLength([line.rows[0]!.moves, [...use.hold, ...use.top, ...use.alg, ...use.last]])] : [];
              }),
            ),
          );
        expect(pocketCasesAt(state, ["2x2-leg1"]).length, scramble).toBeGreaterThan(0);
        expect(line.length, scramble).toBe(Math.min(least("2x2-leg1"), least("2x2-eg1")));
        if (row.case.set === "2x2-leg1") {
          expect(least("2x2-leg1"), scramble).toBeLessThanOrEqual(least("2x2-eg1"));
          // As short by EG-1's: only where that is by an algorithm that isn't its case's default, and LEG-1's is by its default.
          if (least("2x2-leg1") === least("2x2-eg1")) expect(row.other).toBeUndefined();
          leg++;
        } else {
          expect(least("2x2-eg1"), scramble).toBeLessThanOrEqual(least("2x2-leg1"));
          eg1++;
        }
      }
    }
    expect(leg).toBeGreaterThan(50);
    expect(eg1).toBeGreaterThan(50);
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
          // Without the brackets, the moves as they are. (A first side made already is a row of no moves.)
          expect(text.filter(Boolean).join(" ").replace(/[()]/g, "")).toBe(line.rows.map((r) => formatAlg(r.moves)).filter(Boolean).join(" "));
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

  it("a line is the shortest there is after its first side: no algorithm the sets have for what it leaves gives fewer turns — and by default algorithms where they do as well", () => {
    const random = seeded(55);
    const across = (face: string) => FACES[(FACES.indexOf(face as (typeof FACES)[number]) + 3) % 6]!;
    type Way = { rows: ReturnType<typeof parseAlg>[]; other: number };
    /** Every way to solve a position by one algorithm of the sets (or the turn that is left), tried one by one. */
    const solved = (state: ReturnType<typeof solvedState>, sets: readonly PocketSet[], face: string): Way[] => {
      if (isPocketSolved(state)) return [{ rows: [], other: 0 }];
      const turn = ["R", "R2", "R'", "U", "U2", "U'", "F", "F2", "F'"].find((t) => isPocketSolved(applyMoves(state, t)));
      if (turn) return [{ rows: [parseAlg(turn)], other: 0 }];
      const out: Way[] = [];
      for (const hit of pocketCasesAt(state, sets))
        for (const [i, alg] of hit.algs.entries()) {
          const use = pocketSolveWith(state, pocketAlgCore(alg), isShortLayerSet(hit.case.set) ? undefined : hit.case.set === "2x2-ortega-pbl" ? [face, across(face)] : [face]);
          if (use) out.push({ rows: [[...use.hold, ...use.top, ...use.alg, ...use.last]], other: i > 0 ? 1 : 0 });
        }
      return out;
    };
    let checked = 0;
    let tied = 0;
    // (With the scrambles where a review found a line that wasn't the shortest, or not by the default algorithm.)
    const scrambles = [...Array.from({ length: 3 }, () => formatAlg(pocketScramble({ random }).moves)), "U F' U' R F2 R2 U2", "F2 R2 U' F U' F", "R2 F2 U F2 U' R2 U' F U", "F2 U' R2 U'", "U2 R2 F U R U' R2 U R"];
    for (const scramble of scrambles) {
      const start = applyMoves(solvedState(), scramble);
      for (const method of POCKET_METHODS)
        for (const line of pocketLines(scramble, method)) {
          const first = line.rows[0]!.moves;
          const state = applyMoves(start, first);
          let ways: Way[];
          if (method === "tcll") ways = solved(state, ["2x2-tcll-plus", "2x2-tcll-minus"], line.face);
          else if (method === "ls") ways = solved(state, LS_SETS, line.face);
          else if (method !== "ortega") ways = solved(state, method === "cll" ? ["2x2-cll", "2x2-ortega-pbl"] : ["2x2-cll", "2x2-eg1", "2x2-eg2", "2x2-leg1", "2x2-ortega-pbl"], line.face);
          else if (pocketOriented(state, [line.face])) ways = solved(state, ["2x2-ortega-pbl"], line.face);
          else {
            ways = [];
            for (const c of pocketOrientCases())
              for (const [k, alg] of c.algs.entries()) {
                const use = pocketOrientWith(state, pocketAlgCore(alg), [line.face]);
                if (!use) continue;
                const oll = [...use.hold, ...use.top, ...use.alg, ...use.last];
                for (const rest of solved(applyMoves(state, oll), ["2x2-ortega-pbl"], line.face)) ways.push({ rows: [oll, ...rest.rows], other: (k > 0 ? 1 : 0) + rest.other });
              }
          }
          expect(ways.length).toBeGreaterThan(0);
          const lengths = ways.map((w) => pocketLineLength([first, ...w.rows]));
          const least = Math.min(...lengths);
          expect(line.length, `${scramble} ${method} ${formatAlg(first)}`).toBe(least);
          // By default algorithms, as far as a way that short is: no more rows by another one than the fewest there are.
          const others = ways.filter((_, k) => lengths[k] === least).map((w) => w.other);
          expect(line.rows.filter((r) => r.other).length, `${scramble} ${method} ${formatAlg(first)}`).toBe(Math.min(...others));
          if (Math.min(...others) < Math.max(...others)) tied++;
          checked++;
        }
    }
    expect(checked).toBeGreaterThan(2500);
    expect(tied).toBeGreaterThan(20);
  }, 120_000);

  it("turns that undo each other where steps meet leave the turns behind them to meet: the line is as long as it is on the cube", () => {
    // (the reviewer's: F' U F2 U' R' U2 R' | R U2 R' U' R U' R' | U2 was listed as 13 turns — it is 10)
    const lines = pocketLines("R2 F2 U F2 U' R2 U' F U", "ortega");
    const line = lines.find((l) => formatAlg(l.rows[0]!.moves) === "F' U F2 U' R' U2 R'")!;
    expect(line.length).toBe(pocketLineLength(line.rows.map((r) => r.moves)));
    expect(line.length).toBeLessThanOrEqual(10);
    // The tab's number is the shortest line there is.
    expect(lines[0]!.length).toBe(Math.min(...lines.map((l) => pocketLineLength(l.rows.map((r) => r.moves)))));
  });

  it("an algorithm is as long as it is written: turns within a step are never taken as one, only where steps meet", () => {
    const [R, U] = [parseAlg("R"), parseAlg("U")];
    expect(pocketLineLength([parseAlg("R U R'")])).toBe(3);
    // (A top turn and a wide one the other way are the cube turned over to a 2x2: two written turns all the same.)
    expect(pocketLineLength([parseAlg("U u' R")])).toBe(3);
    expect(pocketLineLength([parseAlg("F U R"), parseAlg("R U")])).toBe(4);
    expect(pocketLineLength([parseAlg("F U R"), parseAlg("R' F")])).toBe(3);
    // Undone, and the turns behind them meet: U and U are U2; U and U' undone too, and F and F meet.
    expect(pocketLineLength([parseAlg("F U R"), parseAlg("R' U")])).toBe(2);
    expect(pocketLineLength([parseAlg("F U R"), parseAlg("R' U' F")])).toBe(1);
    // After a turn of the whole cube the face has another name.
    expect(pocketLineLength([parseAlg("F U R"), parseAlg("y F U")])).toBe(4);
    expect(pocketLineLength([R, U])).toBe(2);
    expect(pocketLineLength([[], R, [], R])).toBe(1);
    // What is left where two rows met is the later row's: its own next turn of that face is another turn.
    expect(pocketLineLength([parseAlg("F U"), parseAlg("U u' R")])).toBe(4);
    expect(pocketLineLength([parseAlg("F U"), parseAlg("U' u R")])).toBe(3);
  });

  it("a first side that makes two colours' sides at once is one line, of both colours: neither colour loses it", () => {
    // (the reviewer's: the 12-turn line leaves white and yellow whole; yellow's shortest was shown as 15)
    const lines = pocketLines("F2 R' U R2 U' F2 R' F U'", "ortega");
    const both = lines.filter((l) => l.faces.includes("U") && l.faces.includes("D"));
    expect(both.length).toBeGreaterThan(0);
    const shortest = (face: (typeof FACES)[number]) => lines.find((l) => l.faces.includes(face))!.length;
    expect(shortest("D")).toBe(shortest("U"));
    expect(shortest("D")).toBeLessThanOrEqual(12);
  });

  it("equal lines: the one by default algorithms first, then the shorter first side", () => {
    const random = seeded(77);
    let byDefault = 0;
    let byFirst = 0;
    for (let i = 0; i < 5; i++)
      for (const method of POCKET_METHODS) {
        const lines = pocketLines(formatAlg(pocketScramble({ random }).moves), method);
        for (let k = 1; k < lines.length; k++) {
          const [a, b] = [lines[k - 1]!, lines[k]!];
          if (a.length !== b.length) continue;
          const other = (l: PocketLine) => Number(l.rows.some((r) => r.other));
          expect(other(a)).toBeLessThanOrEqual(other(b));
          if (other(a) < other(b)) byDefault++;
          else {
            expect(a.first).toBeLessThanOrEqual(b.first);
            if (a.first < b.first) byFirst++;
          }
        }
      }
    expect(byDefault).toBeGreaterThan(10);
    expect(byFirst).toBeGreaterThan(10);
  });

  it("Ortega's PBL chosen on the whole line: its rows meet as written, with the brackets, and a row says so where it isn't by the default algorithm", () => {
    // (the reviewer's: the first side undoes the OLL from its front, the PBL from its back — 8 turns were listed, 4 it is)
    const start = applyMoves(solvedState(), "F2 U' R2 U'");
    const line = pocketLines("F2 U' R2 U'", "ortega").find((l) => l.faces.includes("U") && formatAlg(l.rows[0]!.moves) === "U' F2 U F R2 F2")!;
    expect(line.length).toBe(4);
    expect(line.rows.map((r) => r.label)).toEqual(["Face", "OLL", "PBL"]);
    expect(isPocketSolved(applyMoves(start, line.rows.flatMap((r) => r.moves)))).toBe(true);
    // Each row meets the next: marked on both, and written so.
    expect(line.rows.map((r) => [!!r.joinsLast, !!r.joinsNext])).toEqual([[false, true], [true, true], [true, false]]);
    const text = line.rows.map(pocketRowText);
    expect(text[0]).toMatch(/\(F2$/);
    expect(text[1]).toMatch(/R2\) .* \(R2$/);
    expect(text[2]).toMatch(/^R2\) [^(]*$/);
    // A row by another algorithm than its case's default one says so, and no other row does.
    for (const row of line.rows.slice(1)) {
      const c = caseList(row.case!.set).cases().find((x) => x.name === row.case!.name)!;
      const faces = (moves: readonly { family: string }[]) => formatAlg(moves.filter((m) => !"xyz".includes(m.family)) as never);
      const isDefault = faces(row.moves).includes(faces(pocketAlgCore(parseAlg(getDefaultVariant(c)!.alg.replace(/[()[\]]/g, " ")))));
      expect(!!row.other).toBe(!isDefault);
    }
  });
});
