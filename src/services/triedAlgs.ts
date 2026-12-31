/**
 * Algorithms tried in a variant's window ("Try"): its attempts aren't kept, only that there was one — for My algs
 * (GLOSSARY). By the algorithm as written, so a rewritten one is another. localStorage only.
 */

import type { AlgGroup } from "../types/algorithm";

const KEY = "nact_tried_algs";

/** Group → case name → algorithms. */
type Stored = Record<string, Record<string, string[]>>;

function read(): Stored {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Stored) : {};
  } catch {
    return {};
  }
}

export const triedAlgs = (group: AlgGroup, caseName: string): readonly string[] => read()[group]?.[caseName] ?? [];

export function noteTried(group: AlgGroup, caseName: string, alg: string): void {
  const all = read();
  const before = all[group]?.[caseName] ?? [];
  if (before.includes(alg)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...all, [group]: { ...all[group], [caseName]: [...before, alg] } }));
  } catch (err) {
    console.error("Tried algorithm not noted", err); // storage full
  }
}
