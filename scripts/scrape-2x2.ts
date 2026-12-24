/**
 * scrape-2x2.ts — the 2x2 algorithm sets from speedcubedb.com/a/2x2 (Ortega
 * OLL and PBL, CLL, EG-1, EG-2) into src/algs/2x2/<set>.json, in the same
 * RawCase[] shape as the 3x3 sets.
 *
 * Plain HTTP, no browser: a category page holds each case's first
 * algorithms, and its "More Algorithms" button is one GET
 * (category.algs.php?algname=…&d=0&cat=…) returning the rest as HTML.
 *
 * Every algorithm is checked on cubecore's 2x2 model: a case's algorithms
 * must all solve the same position (colours, the side it is seen from and U
 * turns before and after aside; for Ortega OLL only the orientation counts). Those that don't are left out and listed.
 *
 * Usage (from act/): bun scripts/scrape-2x2.ts
 */

import { writeFile } from "node:fs/promises";
import { FRAMES, applyMoves, invert, parseAlg, pocketFacelets, solvedState, view, type State } from "@wodzik/cubecore/core";

const BASE = "https://speedcubedb.com";
const SETS = [
  { slug: "OrtegaOLL", file: "ortega-oll", orientationOnly: true },
  { slug: "OrtegaPBL", file: "ortega-pbl" },
  { slug: "CLL", file: "cll" },
  { slug: "EG1", file: "eg1" },
  { slug: "EG2", file: "eg2" },
] as const;
const HEADERS = { "User-Agent": "Mozilla/5.0 (algorithm set import)" };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

const unescape = (s: string) => s.replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
const algsIn = (html: string) => [...html.matchAll(/class="cubedb-ftw-[^"]*"\s+data-puzzle="2x2"\s+data-alg="([^"]*)"/g)].map((m) => unescape(m[1])).filter(Boolean);

const SOLVED = pocketFacelets(solvedState());
/** Where the DBL corner's stickers are in a facelet text: those no R, U or F turn moves. */
const DBL = [...Array(SOLVED.length).keys()].filter((i) => ["R U F R2 U' F2", "U F' R U2 F R'", "F2 R U' F R2 U"].every((alg) => pocketFacelets(applyMoves(solvedState(), alg))[i] === SOLVED[i]));
/** The 24 ways to rename the colours: how a solved cube looks from each side. */
const RENAMES = FRAMES.map((frame) => {
  const seen = pocketFacelets(view(solvedState(), frame));
  return new Map([...SOLVED].map((letter, i) => [letter, seen[i]]));
});

/** A position with its colours renamed so the DBL corner's are its own: how it looks, whichever colours it is solved on. */
function recoloured(state: State): string {
  const text = pocketFacelets(state);
  for (const rename of RENAMES) {
    const renamed = [...text].map((letter) => rename.get(letter)!).join("");
    if (DBL.every((i) => renamed[i] === SOLVED[i])) return renamed;
  }
  throw new Error("no renaming brings the DBL corner home");
}

const TURNS = ["", "U", "U2", "U'"];
const ANGLES = ["", "y", "y2", "y'"];
/** The last turn left to make: of the top layer — whichever face that is once the algorithm has turned the cube over (x, z, an L for an R). */
const ENDS = [...TURNS, "F", "F2", "F'", "R", "R2", "R'"];

/**
 * The case an algorithm solves: the position before it, as held (its own
 * rotations included), colours aside — the same from any side (y) and for
 * any U turn before or after: every way it can look (two algorithms are for
 * one case when they share one). `orientationOnly` (Ortega OLL): only which
 * stickers face up and down count.
 */
function caseKeys(alg: string, orientationOnly: boolean): Set<string> | null {
  let undo: ReturnType<typeof parseAlg>;
  try {
    undo = invert(parseAlg(alg));
  } catch {
    return null;
  }
  const keys = new Set<string>();
  for (const after of ENDS)
    for (const before of TURNS)
      for (const angle of ANGLES) {
        const start = applyMoves(applyMoves(applyMoves(applyMoves(solvedState(), after), undo), before), angle);
        let key = recoloured(start);
        if (orientationOnly) key = key.replace(/[^UD]/g, "-");
        keys.add(key);
      }
  return keys;
}

interface RawCase {
  name: string;
  category: string;
  algList: { name: string; alg: string; isDefault: boolean }[];
}

for (const set of SETS) {
  const page = await get(`${BASE}/a/2x2/${set.slug}`);
  const rows = page.split('class="row singlealgorithm').slice(1);
  const orientation = "orientationOnly" in set;
  const cases: RawCase[] = [];
  const dropped: string[] = [];
  for (const row of rows) {
    const name = unescape(/data-alg="([^"]*)"/.exec(row)?.[1] ?? "");
    const category = unescape(/data-subgroup="([^"]*)"/.exec(row)?.[1] ?? "");
    const algs = algsIn(row);
    if (/class=['"]more-algs/.test(row)) {
      await pause(250);
      const more = await get(`${BASE}/category.algs.php?algname=${encodeURIComponent(name)}&d=0&cat=${encodeURIComponent(set.slug)}`);
      algs.push(...algsIn(more));
    }
    const unique = [...new Set(algs)];
    // The case is what the site's first algorithm solves; the others must agree.
    const keys = unique.length ? caseKeys(unique[0], orientation) : null;
    const kept = unique.filter((alg) => {
      const own = keys && caseKeys(alg, orientation);
      const ok = !!own && [...own].some((k) => keys!.has(k));
      if (!ok) dropped.push(`${name}: ${alg}`);
      return ok;
    });
    // ("CLL AS 1" in the CLL set is "AS 1".)
    const short = name.startsWith(`${set.slug} `) ? name.slice(set.slug.length + 1) : name;
    if (kept.length) cases.push({ name: short, category, algList: kept.map((alg, i) => ({ name: `Alg ${i + 1}`, alg, isDefault: i === 0 })) });
  }
  await writeFile(new URL(`../src/algs/2x2/${set.file}.json`, import.meta.url), JSON.stringify(cases) + "\n");
  console.log(`${set.slug}: ${cases.length} cases, ${cases.reduce((n, c) => n + c.algList.length, 0)} algorithms, ${dropped.length} left out`);
  for (const d of dropped) console.log(`  - ${d}`);
  await pause(500);
}
