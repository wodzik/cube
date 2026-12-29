/**
 * The bundled 2x2 algorithms without a turn of the whole cube about its
 * vertical axis (y) before their first turn of a face: a 2x2 case is the
 * same from each side, so such a y only said from where its source drew the
 * case — and the drill then asked for the cube to be turned in the hand
 * first. What an algorithm was is kept beside it (`was`): what you had
 * recorded with it is found by that (services/algorithmStore).
 *
 * A tilt (x, z) stays, and a y after one or inside the algorithm: there the
 * cube is turned in the hand on the way.
 *
 * Run from the app's folder, again after a set is imported:
 *   bun scripts/strip-leading-y.ts
 */
import { readdir, readFile, writeFile } from "node:fs/promises";

const bare = (token: string): string => token.replace(/[()]/g, "");
const isTop = (token: string): boolean => /^U2?'?$/.test(bare(token));
const isY = (token: string): boolean => /^y2?'?$/.test(bare(token));

/** The algorithm without the y's among its first turns of the top (the same turns, begun from another side). */
export function withoutLeadingY(alg: string): string {
  const tokens = alg.trim().split(/\s+/);
  let first = 0;
  while (first < tokens.length && (isTop(tokens[first]!) || isY(tokens[first]!))) first++;
  // (Nothing but turns of the top and of the cube: no algorithm to begin.)
  if (first === tokens.length) return alg;
  return [...tokens.slice(0, first).filter((t) => !isY(t)), ...tokens.slice(first)].join(" ");
}

interface Variant {
  name: string;
  alg: string;
  isDefault: boolean;
  was?: string[];
}
interface Case {
  name: string;
  algList: Variant[];
}

const same = (a: string, b: string): boolean => a.replace(/[()]/g, "").replace(/\s+/g, " ").trim() === b.replace(/[()]/g, "").replace(/\s+/g, " ").trim();

/** A case's algorithms so: one that comes to be another's text is that other (the first of them stays, the default if either was). */
export function caseWithoutLeadingY<C extends Case>(c: C): C {
  const kept: Variant[] = [];
  for (const v of c.algList) {
    const alg = withoutLeadingY(v.alg);
    const was = [...(v.was ?? []), ...(same(alg, v.alg) ? [] : [v.alg])];
    const twin = kept.find((k) => same(k.alg, alg));
    if (twin) {
      // (The one dropped had this very text or came to it: its own text, where it differs, is the kept one's too.)
      const more = was.filter((t) => !(twin.was ?? []).some((w) => same(w, t)));
      if (more.length) twin.was = [...(twin.was ?? []), ...more];
      if (v.isDefault && !kept.some((k) => k.isDefault)) twin.isDefault = true;
      continue;
    }
    const { was: _, ...rest } = v;
    kept.push({ ...rest, alg, ...(was.length ? { was } : {}) });
  }
  return { ...c, algList: kept };
}

if (import.meta.main) {
  const dir = "src/algs/2x2";
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".json")).sort()) {
    const text = await readFile(`${dir}/${file}`, "utf8");
    const cases = JSON.parse(text) as Case[];
    const out = cases.map(caseWithoutLeadingY);
    const changed = out.reduce((n, c, i) => n + c.algList.filter((v) => v.alg !== cases[i]!.algList.find((o) => o.name === v.name)?.alg).length, 0);
    const dropped = cases.reduce((n, c, i) => n + c.algList.length - out[i]!.algList.length, 0);
    // (As the file was written: on one line, or indented.)
    const pretty = text.includes("\n  ");
    await writeFile(`${dir}/${file}`, pretty ? JSON.stringify(out, null, 2) + "\n" : JSON.stringify(out) + (text.endsWith("\n") ? "\n" : ""));
    console.log(`${file}: ${changed} algorithms begin without a y now, ${dropped} became another of their case`);
  }
}
