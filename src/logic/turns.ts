/**
 * Face turns, as every reader of them counts: which turns are about one axis (and so commute),
 * what is left of a run of turns once everything taken back is cancelled, and the four turns of
 * the top a last layer can be off by.
 */
import type { Move, MoveFamily } from "@wodzik/cubecore/core";

/** The axis a face turns about (opposite faces: the same one); none for what isn't a face turn. */
export const AXIS: Readonly<Partial<Record<MoveFamily, number>>> = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 };

/** The turns of the top (GLOSSARY: AUF), none first. */
export const AUFS = ["", "U", "U2", "U'"] as const;

/** Face turns with everything taken back cancelled — across turns of the opposite face too (R L R' = L). */
export function canonical(moves: readonly Move[]): Move[] {
  const groups: { axis: number | undefined; quarters: Map<MoveFamily, number> }[] = [];
  for (const m of moves) {
    const axis = AXIS[m.family];
    let g = groups.at(-1);
    if (!g || g.axis !== axis) groups.push((g = { axis, quarters: new Map() }));
    const q = (((g.quarters.get(m.family) ?? 0) + m.amount) % 4 + 4) % 4;
    if (q) g.quarters.set(m.family, q);
    else g.quarters.delete(m.family);
    if (!g.quarters.size) groups.pop();
  }
  return groups.flatMap((g) => [...g.quarters].map(([family, q]): Move => ({ family, amount: q === 3 ? -1 : (q as 1 | 2) })));
}
