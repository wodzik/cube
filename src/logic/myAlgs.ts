/**
 * My algs (GLOSSARY): of a case's algorithms, the ones the user has to do with — on top of the list, apart from the
 * rest of the set.
 */

import type { AlgorithmCase, AlgorithmVariant } from "../types/algorithm";

/** Drilled, tried in its window (`tried`: algorithms as written), or added to a built-in case by the user. The default is not told here: it goes with them (splitMyAlgs). */
export const isMyAlg = (kase: Pick<AlgorithmCase, "builtIn">, v: AlgorithmVariant, tried: readonly string[]): boolean =>
  v.times.length > 0 || tried.includes(v.alg) || (!!kase.builtIn && !v.builtIn);

/** The heading of each part. */
export const MY_ALGS = "My algs";
export const OTHER_ALGS = "Other algs";

/** A list in two parts, each in the order it came: mine with the default, and the rest. Null: nothing but the default is mine, or nothing is left over — one list, as it is. */
export function splitMyAlgs<T>(rows: readonly T[], mine: (row: T) => boolean, isDefault: (row: T) => boolean): { mine: T[]; others: T[] } | null {
  if (!rows.some(mine)) return null;
  const top = rows.filter((r) => mine(r) || isDefault(r));
  return top.length === rows.length ? null : { mine: top, others: rows.filter((r) => !top.includes(r)) };
}
