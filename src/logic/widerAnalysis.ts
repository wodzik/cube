import type { Analysis, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { Face } from "@wodzik/cubecore/core";
import type { AlgorithmCase } from "../types/algorithm";

/**
 * The analysis with the lines a wider search found put in where they are
 * shorter (one a cross colour) — never a longer one, and of two as long the
 * one already shown.
 */
export function withShorter(base: Analysis, found: Partial<Record<Face, CrossAnalysis>>): Analysis {
  const byCross = base.byCross.map((a) => {
    const other = found[a.face];
    return other && other.length < a.length ? other : a;
  });
  // (Stable: the order stays where nothing got shorter.)
  const sorted = [...byCross].sort((a, b) => a.length - b.length);
  return { byCross: sorted, best: sorted[0] ?? base.best };
}

/** Every algorithm of the last-layer cases (hidden ones left out), by case name — what the analyser takes the shortest of. */
export function lastLayerAlgs(...lists: AlgorithmCase[][]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of lists.flat()) {
    if (c.hidden) continue;
    const algs = c.algList.map((v) => v.alg.trim()).filter(Boolean);
    if (algs.length) out[c.name] = algs;
  }
  return out;
}
