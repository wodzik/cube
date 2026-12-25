/**
 * Where a built-in set's default algorithm costs clearly more to turn than
 * another of the case's (cubecore's executionCost) — a list to look through by
 * hand; nothing is changed. `bun scripts/execution-cost-report.ts [left] > report.md`
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { executionCost } from "@wodzik/cubecore/core";

const arg = process.argv[2] ?? "right";
if (arg !== "left" && arg !== "right") {
  console.error(`execution-cost-report: "${arg}" is not a hand (left, right)`);
  process.exit(1);
}
const hand = arg;
/** Clearly more: by this share, and by this much. */
const SHARE = 1.15, BY = 1.5;

/**
 * Sets of the whole last layer: a U at either end of their algorithms is an AUF, the case's and not the algorithm's, so
 * it isn't counted. Everywhere else (an F2L pair, a last slot) a U at the end is a turn the algorithm asks for.
 */
const LAST_LAYER = new Set(["anti-pll.json", "cmll.json", "coll.json", "edges-of-the-last-layer.json", "formatted_oll.json", "formatted_pll.json", "zbll.json"]);

interface Variant { name?: string; alg: string; isDefault?: boolean }
interface Case { name: string; algList: Variant[] }

/** Every case under a node, named with the subgroup it's in (case names repeat across a set's slots). */
const casesIn = (node: unknown, out: Case[] = [], within = ""): Case[] => {
  if (Array.isArray(node)) for (const n of node) casesIn(n, out, within);
  else if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (Array.isArray(o.algList)) out.push({ ...(o as unknown as Case), name: within ? `${within} / ${String(o.name)}` : String(o.name) });
    else {
      const here = Array.isArray(o.cases) && typeof o.name === "string" ? o.name : within;
      for (const v of Object.values(o)) casesIn(v, out, here);
    }
  }
  return out;
};

const dir = join(import.meta.dir, "../src/algs");
let total = 0, unknown = 0, flagged = 0, casesSeen = 0;
const lines: string[] = [];
const t0 = performance.now();
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const cases = casesIn(JSON.parse(readFileSync(join(dir, file), "utf8")));
  const countAuf = !LAST_LAYER.has(file);
  const rows: string[] = [];
  let setUnknown = 0, variants = 0;
  for (const c of cases) {
    casesSeen++;
    const costed = c.algList.map((v) => ({ v, cost: executionCost(v.alg, { hand, countAuf }) }));
    variants += costed.length;
    setUnknown += costed.filter((x) => x.cost === null).length;
    const def = costed.find((x) => x.v.isDefault) ?? costed[0];
    const best = costed.filter((x) => x.cost !== null).sort((a, b) => a.cost! - b.cost!)[0];
    if (!def || !best || def.cost === null || best === def) continue;
    if (def.cost >= best.cost! * SHARE && def.cost - best.cost! >= BY) rows.push(`- **${c.name}**: default ${def.cost} \`${def.v.alg}\` → ${best.cost} \`${best.v.alg}\``);
  }
  total += variants; unknown += setUnknown; flagged += rows.length;
  lines.push(`\n## ${file} — ${cases.length} cases, ${variants} algorithms, ${rows.length} flagged${countAuf ? ", U at the ends counted" : ""}${setUnknown ? `, ${setUnknown} without a cost` : ""}\n`, ...rows);
}
console.log(`# Execution cost of the built-in defaults (${hand} hand)\n\n${casesSeen} cases, ${total} algorithms, ${flagged} defaults flagged (≥ ${Math.round((SHARE - 1) * 100)}% and ≥ ${BY} dearer than the case's cheapest), ${unknown} algorithms without a cost. Costed in ${Math.round(performance.now() - t0)} ms. The 3×3×3 sets with variants only: not the 2×2×2 sets, nor the blind ones.`);
console.log(lines.join("\n"));
