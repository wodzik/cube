/**
 * import-best2x2algs.ts — the 2x2 sets speedcubedb doesn't have (TCLL+, TCLL-,
 * LEG-1, LS-1 to LS-9) from the community sheet "Best 2x2 Algs" (best2x2algs.com) into
 * src/algs/2x2/<set>.json, in the same RawCase[] shape as the other sets.
 *
 * It reads the sheet's tabs saved as CSV (File → Download → .csv, or
 * …/gviz/tq?tqx=out:csv&sheet=<tab>), named after their tabs: "TCLL+.csv",
 * "TCLL-.csv", "LEG-1.csv", "LS-1.csv"…. A tab is groups of cases: a row with the group's
 * name, then rows of algorithms — a column is a case, the first row its
 * algorithm of choice, the rows below it the others.
 *
 * The sheet names no case: a case is its group and its column ("Hammer 3").
 * Every algorithm is checked on cubecore's 2x2 model: a case's algorithms
 * must all solve the same position (the first one's; the others', where it alone solves its own), as the app has it (cubecore
 * `pocketSolvedBy`): from the layer down, the side it is seen from and a U
 * turn before aside, and but for a last turn of the top as the algorithm
 * began (one that turns the cube over ends with the top elsewhere). Those
 * that don't are left out and listed.
 *
 * Usage (from act/): bun scripts/import-best2x2algs.ts <folder with the CSVs>
 */

import { caseWithoutLeadingY } from "./strip-leading-y";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyMoves, formatAlg, invert, isPocketSolved, parseAlg, solvedState, type State } from "@wodzik/cubecore/core";

const SETS = [
  { tab: "TCLL+", file: "tcll-plus" },
  { tab: "TCLL-", file: "tcll-minus" },
  { tab: "LEG-1", file: "leg1" },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ tab: `LS-${n}`, file: `ls${n}` })),
];
/** The cases of a row: the sheet's columns B to G. */
const COLUMNS = [1, 2, 3, 4, 5, 6];
/** As many of a case's algorithms as the other sets keep at the most. */
const KEPT = 10;

function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n") row.push(cell), rows.push(row), (row = []), (cell = "");
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

/** An algorithm as the sheet writes it — a first turn of the top in brackets, "(U/U')" where either does, typed apostrophes — as plain notation. */
const plain = (alg: string): string =>
  alg
    .replace(/[’´`]/g, "'")
    .replace(/[XYZ]/g, (c) => c.toLowerCase())
    .replace(/\(U\/U'\)/g, "U")
    .replace(/[()]/g, " ")
    .replace(/2'/g, "2")
    .replace(/\s+/g, " ")
    .trim();

const AROUND = ["", "y", "y2", "y'"].flatMap((y) => ["", "U", "U2", "U'"].map((u) => parseAlg(`${y} ${u}`.trim())));
const AFTER = ["", "U", "U2", "U'"].map((u) => parseAlg(u));
/** Does the algorithm solve the position, from some side of it and a turn of the top before aside, but for a last turn of the top as the algorithm began? */
const solves = (state: State, alg: ReturnType<typeof parseAlg>): boolean => {
  // (The whole-cube turns it made, undone: the top is the top again.)
  const level = invert(alg.filter((m) => m.family === "x" || m.family === "y" || m.family === "z"));
  return AROUND.some((before) => {
    const done = applyMoves(applyMoves(applyMoves(state, before), alg), level);
    return AFTER.some((after) => isPocketSolved(applyMoves(done, after)));
  });
};

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun scripts/import-best2x2algs.ts <folder with the CSVs>");

for (const set of SETS) {
  const rows = csv(await readFile(join(dir, `${set.tab}.csv`), "utf8"));
  const groups: { name: string; columns: string[][] }[] = [];
  for (const row of rows) {
    const name = row[0]?.trim();
    // (Not a group: the tab's title.)
    if (name === set.tab) continue;
    // One more algorithm for a case, written in the first column as "Spaceship 5 : …".
    const more = name?.match(/^(.+?) (\d) *: *(.+)$/);
    if (more) {
      const of = groups.find((g) => g.name === more[1]);
      if (of?.columns[Number(more[2]) - 1]) of.columns[Number(more[2]) - 1]!.push(more[3]!);
      else console.log(`  left out — ${name} (no such case)`);
      continue;
    }
    if (name) {
      // (A group's letter is written "Gun-A" in one tab and "Pinwheel-Poser A" in another: with the hyphen in both.)
      groups.push({ name: name.replace(/ ([A-C])$/, "-$1"), columns: COLUMNS.map(() => []) });
      continue;
    }
    const group = groups[groups.length - 1];
    if (!group) continue;
    COLUMNS.forEach((column, k) => {
      const alg = row[column]?.trim();
      if (alg) group.columns[k]!.push(alg);
    });
  }
  const cases: { name: string; category: string; algList: { name: string; alg: string; isDefault: boolean }[] }[] = [];
  const left: string[] = [];
  for (const group of groups) {
    let n = 0;
    for (const column of group.columns) {
      if (!column.length) continue;
      const name = `${group.name} ${++n}`;
      const read: { written: string; moves: ReturnType<typeof parseAlg> }[] = [];
      for (const written of column) {
        try {
          read.push({ written, moves: parseAlg(plain(written)) });
        } catch {
          left.push(`${name}: ${written} (not read)`);
        }
      }
      // The case is its first algorithm's — unless no other of the column solves that position and two or more agree on another: one miswritten at the top of a column doesn't name the case.
      const positions = read.map(({ moves }) => applyMoves(solvedState(), invert(moves)));
      const agree = positions.map((at) => read.filter((other) => solves(at, other.moves)).length);
      const outvoted = read.length > 2 && agree[0] === 1 ? agree.findIndex((n) => n >= 2) : -1;
      const state: State | null = positions[outvoted > 0 ? outvoted : 0] ?? null;
      const kept: string[] = [];
      for (const { written, moves } of read) {
        if (!state || !solves(state, moves)) {
          left.push(`${name}: ${written} (another position)`);
          continue;
        }
        const alg = formatAlg(moves);
        if (!kept.includes(alg)) kept.push(alg);
      }
      if (!kept.length) continue;
      // (Without a y before the first turn — scripts/strip-leading-y: what the sheet wrote is kept beside it.)
      cases.push(caseWithoutLeadingY({ name, category: group.name, algList: kept.slice(0, KEPT).map((alg, i) => ({ name: `Alg ${i + 1}`, alg, isDefault: i === 0 })) }));
    }
  }
  await writeFile(`src/algs/2x2/${set.file}.json`, JSON.stringify(cases, null, 2) + "\n");
  const algs = cases.reduce((sum, c) => sum + c.algList.length, 0);
  console.log(`${set.tab}: ${cases.length} cases, ${algs} algorithms — ${groups.map((g) => `${g.name} ${g.columns.filter((c) => c.length).length}`).join(", ")}`);
  for (const line of left) console.log(`  left out — ${line}`);
}
