import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { pocketSolvedPositions } from "@wodzik/cubecore/solve";
import { readFileSync, readdirSync } from "node:fs";
import { caseWithoutLeadingY, withoutLeadingY } from "../../scripts/strip-leading-y";
import { stableVariantId, type RawCase } from "../services/algorithmStore";

// (Some two and a half thousand algorithms' positions: seconds on a slow machine.)
setDefaultTimeout(120_000);

const DIR = "src/algs/2x2";
const SETS = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const casesOf = (file: string) => JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")) as RawCase[];
const plain = (alg: string) => alg.replace(/[()]/g, "");
const positions = (alg: string) => pocketSolvedPositions(plain(alg)).map((p) => `${p.key} ${p.down}`).sort().join("|");

describe("the bundled 2x2 algorithms begin without a turn of the cube about its vertical axis", () => {
  it("none begins with a y, alone or among its first turns of the top", () => {
    let algs = 0;
    for (const file of SETS)
      for (const c of casesOf(file))
        for (const v of c.algList) {
          const tokens = plain(v.alg).split(/\s+/);
          const first = tokens.findIndex((t) => !/^[Uy]2?'?$/.test(t));
          expect(first, `${file} ${c.name}: ${v.alg}`).toBeGreaterThanOrEqual(0);
          expect(tokens.slice(0, first).some((t) => t.startsWith("y")), `${file} ${c.name}: ${v.alg}`).toBe(false);
          expect(withoutLeadingY(v.alg)).toBe(v.alg);
          algs++;
        }
    expect(algs).toBeGreaterThan(2500);
  });

  it("each is what it was but for that turn: the same turns, and the very positions solved, the same side down", () => {
    let changed = 0;
    for (const file of SETS)
      for (const c of casesOf(file))
        for (const v of c.algList)
          for (const was of v.was ?? []) {
            // The same moves in the same order once the y's are out.
            expect(withoutLeadingY(was), `${file} ${c.name}`).toBe(v.alg);
            expect(positions(v.alg), `${file} ${c.name}: ${v.alg}`).toBe(positions(was));
            changed++;
          }
    expect(changed).toBeGreaterThan(1000);
  });

  it("a case keeps one of two algorithms that came to the same text, with both former texts its own — its former ids are no algorithm's of the case now but its own", () => {
    const made = caseWithoutLeadingY({ name: "L", algList: [{ name: "Alg 1", alg: "y F' R U R'", isDefault: true }, { name: "Alg 2", alg: "F R U'", isDefault: false }, { name: "Alg 3", alg: "F' R U R'", isDefault: false }, { name: "Alg 4", alg: "y2 (F' R U R')", isDefault: false }] });
    expect<unknown>(made.algList).toEqual([{ name: "Alg 1", alg: "F' R U R'", isDefault: true, was: ["y F' R U R'", "y2 (F' R U R')"] }, { name: "Alg 2", alg: "F R U'", isDefault: false }]);
    for (const file of SETS)
      for (const c of casesOf(file)) {
        const ids = new Set(c.algList.map((v) => stableVariantId(c.name, v.alg)));
        expect(ids.size, `${file} ${c.name}`).toBe(c.algList.length);
        const former = c.algList.flatMap((v) => (v.was ?? []).map((was) => stableVariantId(c.name, was)));
        expect(new Set(former).size).toBe(former.length);
        expect(former.some((id) => ids.has(id)), `${file} ${c.name}`).toBe(false);
      }
  });
});
