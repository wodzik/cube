import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { applyMoves, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { pocketSolvedPositions } from "@wodzik/cubecore/solve";
import { pocketPictureSetup } from "./puzzle";
import { readFileSync, readdirSync } from "node:fs";
import { caseTrimmed, trimmedAlg } from "../../scripts/trim-2x2-algs";
import { stableVariantId, type RawCase } from "../services/algorithmStore";

// (Some two and a half thousand algorithms' positions: seconds on a slow machine.)
setDefaultTimeout(120_000);

const DIR = "src/algs/2x2";
// (Not Ortega by angle: a turn of the top one of its algorithms begins with is its own — scripts/ortega-angles.)
const SETS = readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.endsWith("-angles.json"));
const casesOf = (file: string) => JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")) as RawCase[];
const plain = (alg: string) => alg.replace(/[()]/g, "");
const down = (alg: string) => [...pocketFacelets(applyMoves(solvedState(), pocketPictureSetup(alg))).slice(12, 16)].filter((sticker) => sticker === "D").length;
const positions = (alg: string) => pocketSolvedPositions(plain(alg)).map((p) => `${p.key} ${p.down}`).sort().join("|");

describe("the bundled 2x2 algorithms begin with a turn of their own", () => {
  it("an algorithm without the turns of the top and the y's before its first other turn", () => {
    expect(trimmedAlg("y R U R'")).toBe("R U R'");
    expect(trimmedAlg("U' y2 U R U R' U2")).toBe("R U R' U2");
    expect(trimmedAlg("(U2) R U R' U")).toBe("R U R' U");
    // A tilt stays, and what comes after it; a y at the end or inside too.
    expect(trimmedAlg("x U R U' y")).toBe("x U R U' y");
    expect(trimmedAlg("U x y R y' U R")).toBe("x y R y' U R");
    expect(trimmedAlg("U x R2 U' R2 U")).toBe("x R2 U' R2 U");
    // (Nothing else in it, or a bracket half in what would go: as written.)
    expect(trimmedAlg("U y")).toBe("U y");
    expect(trimmedAlg("(U R) U' R'")).toBe("(U R) U' R'");
    expect(trimmedAlg("R")).toBe("R");
  });

  it("none begins with a turn of the top or a y", () => {
    let algs = 0;
    for (const file of SETS)
      for (const c of casesOf(file))
        for (const v of c.algList) {
          const tokens = plain(v.alg).split(/\s+/);
          expect(/^[Uy]2?'?$/.test(tokens[0]!), `${file} ${c.name}: ${v.alg}`).toBe(false);
          expect(trimmedAlg(v.alg)).toBe(v.alg);
          algs++;
        }
    expect(algs).toBeGreaterThan(2500);
  });

  it("each is what it was but for those turns, solves the very positions it did, the same side down, and is pictured as much of the bottom's colour down", () => {
    let changed = 0;
    for (const file of SETS)
      for (const c of casesOf(file))
        for (const v of c.algList)
          for (const was of v.was ?? []) {
            expect(trimmedAlg(was), `${file} ${c.name}`).toBe(v.alg);
            expect(positions(v.alg), `${file} ${c.name}: ${v.alg}`).toBe(positions(was));
            expect(down(v.alg), `${file} ${c.name}: ${v.alg}`).toBe(down(was));
            changed++;
          }
    expect(changed).toBeGreaterThan(1800);
  });

  it("a case keeps one of the algorithms that came to one text, with what each was — its former ids are no algorithm's of the case now but its own", () => {
    const made = caseTrimmed({ name: "L", algList: [{ name: "Alg 1", alg: "y F' R U R'", isDefault: true }, { name: "Alg 2", alg: "F R U' F", isDefault: false }, { name: "Alg 3", alg: "F' R U R'", isDefault: false }, { name: "Alg 4", alg: "U2 (F' R U R')", isDefault: false }] });
    expect<unknown>(made.algList).toEqual([{ name: "Alg 1", alg: "F' R U R'", isDefault: true, was: ["y F' R U R'", "U2 (F' R U R')"] }, { name: "Alg 2", alg: "F R U' F", isDefault: false }]);
    // Numbered on where one in the middle went.
    expect(caseTrimmed({ name: "T", algList: [{ name: "Alg 1", alg: "R F", isDefault: true }, { name: "Alg 2", alg: "U R F", isDefault: false }, { name: "Alg 3", alg: "F R", isDefault: false }] }).algList.map((v) => v.name)).toEqual(["Alg 1", "Alg 2"]);
    expect(caseTrimmed(made)).toEqual(made);
    for (const file of SETS)
      for (const c of casesOf(file)) {
        const ids = new Set(c.algList.map((v) => stableVariantId(c.name, v.alg)));
        expect(ids.size, `${file} ${c.name}`).toBe(c.algList.length);
        // (One of them may be what another of the case was before it came to this text: that one's progress is this one's now.)
        const former = c.algList.flatMap((v) => (v.was ?? []).map((was) => stableVariantId(c.name, was)));
        expect(new Set(former).size).toBe(former.length);
        expect(former.some((id) => ids.has(id)), `${file} ${c.name}`).toBe(false);
      }
  });
});
