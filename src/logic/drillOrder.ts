/**
 * Which case a drill shows next: down the list, or at random — every case
 * once before any comes again, and never the same one twice running (unless
 * it's the only one).
 */

export type DrillOrder = "list" | "random";

/** A key per case for nextCase: its name — a second case of the same name (an imported group can have them) gets "~2". */
export function caseKeys(cases: readonly { name: string }[]): string[] {
  const seen = new Map<string, number>();
  return cases.map(({ name }) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name}~${n}` : name;
  });
}

export interface NextCase {
  name: string | null;
  /** Random order: the cases still to come this round (hand back on the next call). */
  round: string[];
}

export function nextCase(order: DrillOrder, names: readonly string[], current: string | null, round: readonly string[], random: () => number = Math.random): NextCase {
  if (names.length === 0) return { name: null, round: [] };
  if (order === "list") {
    // Gone from the list (-1): from the top.
    return { name: names[(names.indexOf(current ?? "") + 1) % names.length], round: [] };
  }
  const listed = new Set(names);
  let left = round.filter((n) => listed.has(n) && n !== current);
  if (left.length === 0) {
    left = names.filter((n) => n !== current || names.length === 1);
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
  }
  return { name: left[0], round: left.slice(1) };
}
