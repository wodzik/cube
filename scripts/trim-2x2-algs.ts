/**
 * The bundled 2x2 algorithms from their first turn of their own: without
 * the turns of the top (U) and of the whole cube about its vertical axis (y)
 * before it.
 *
 * A 2x2 case is the same from each side and at each turn of the top, so
 * those only said how the source drew the case: they cost nothing and are not counted among an algorithm's turns,
 * but the case's picture was drawn from before them and a drill asked for
 * them. Without them the picture is the position the algorithm is done
 * from. What an algorithm was is kept beside it (`was`): what you had
 * recorded with it is found by that (services/algorithmStore).
 *
 * A tilt (x, z) stays, and a y after one or inside the algorithm: there the
 * cube is turned in the hand on the way. So does a turn of the top after
 * the last turn: it is what leaves the cube solved from the position the
 * case is drawn in, its layer in the bottom's colour.
 *
 * Run from the app's folder, again after a set is imported:
 *   bun scripts/trim-2x2-algs.ts
 */
import { readdir, readFile, writeFile } from "node:fs/promises";

const bare = (token: string): string => token.replace(/[()]/g, "");
const isTop = (token: string): boolean => /^U2?'?$/.test(bare(token));
const isY = (token: string): boolean => /^y2?'?$/.test(bare(token));

/** The algorithm from its first turn that is not of the top or a y (the same turns, begun from another side or turn of the top). */
export function trimmedAlg(alg: string): string {
  const tokens = alg.trim().split(/\s+/);
  let first = 0;
  while (first < tokens.length && (isTop(tokens[first]!) || isY(tokens[first]!))) first++;
  // (Nothing but turns of the top and of the cube: no algorithm to begin.)
  if (first === tokens.length) return alg;
  const kept = tokens.slice(first);
  // (A bracket opened or closed in what went: the rest is left as written.)
  const open = (text: string, c: string) => text.split(c).length - 1;
  return open(kept.join(" "), "(") === open(kept.join(" "), ")") ? kept.join(" ") : alg;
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

const plain = (alg: string): string => alg.replace(/[()]/g, "").replace(/\s+/g, " ").trim();
const same = (a: string, b: string): boolean => plain(a) === plain(b);

/** A case's algorithms so: those that come to one text are one algorithm (the first of them, the default if any was), with what each of them was. */
export function caseTrimmed<C extends Case>(c: C): C {
  const kept: Variant[] = [];
  for (const v of c.algList) {
    const alg = trimmedAlg(v.alg);
    const was = [...(v.was ?? []), ...(same(alg, v.alg) ? [] : [v.alg])];
    const twin = kept.find((k) => same(k.alg, alg));
    if (twin) {
      const more = was.filter((t) => !(twin.was ?? []).some((w) => same(w, t)));
      if (more.length) twin.was = [...(twin.was ?? []), ...more];
      if (v.isDefault && !kept.some((k) => k.isDefault)) twin.isDefault = true;
      continue;
    }
    const { was: _, ...rest } = v;
    kept.push({ ...rest, alg, ...(was.length ? { was } : {}) });
  }
  // (Numbered as they stand, where they were: "Alg 3" is the third still.)
  const numbered = c.algList.every((v, i) => v.name === `Alg ${i + 1}`);
  return { ...c, algList: numbered ? kept.map((v, i) => ({ ...v, name: `Alg ${i + 1}` })) : kept };
}

if (import.meta.main) {
  const dir = "src/algs/2x2";
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".json") && !f.endsWith("-angles.json")).sort()) {
    const text = await readFile(`${dir}/${file}`, "utf8");
    const cases = JSON.parse(text) as Case[];
    const out = cases.map(caseTrimmed);
    const changed = out.reduce((n, c, i) => n + c.algList.filter((v) => v.alg !== cases[i]!.algList.find((o) => o.name === v.name)?.alg).length, 0);
    const dropped = cases.reduce((n, c, i) => n + c.algList.length - out[i]!.algList.length, 0);
    // (As the file was written: on one line, or indented.)
    const pretty = text.includes("\n  ");
    await writeFile(`${dir}/${file}`, pretty ? JSON.stringify(out, null, 2) + "\n" : JSON.stringify(out) + (text.endsWith("\n") ? "\n" : ""));
    console.log(`${file}: ${changed} algorithms begin with a turn of their own now, ${dropped} became another of their case`);
  }
}
