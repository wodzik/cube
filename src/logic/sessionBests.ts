/** What a solve just beat in its session: best single, ao5, ao12 (GLOSSARY: New best). PURE FUNCTIONS. */

import { best, wcaAverage } from "./statistics";

export interface NewBest {
  what: "single" | "ao5" | "ao12";
  /** The new best itself: the solve, or the average it made. */
  value: number;
  /** By how much (the series' unit: ms or moves). */
  by: number;
}

/** From this solve of a session on: before it, nearly every solve is a best one. */
const FROM_SOLVE = 5;

/** `series`: the session's values in order, the solve judged last (DNF: Infinity). `averages`: look at ao5 / ao12 too. */
export function newBests(series: readonly number[], averages = true): NewBest[] {
  if (series.length < FROM_SOLVE || !Number.isFinite(series[series.length - 1])) return [];
  const before = series.slice(0, -1);
  const out: NewBest[] = [];
  const judge = (what: NewBest["what"], now: number | null, earlier: number | null) => {
    if (now !== null && earlier !== null && Number.isFinite(now) && now < earlier) out.push({ what, value: now, by: earlier - now });
  };
  judge("single", series[series.length - 1], best([...before]));
  if (!averages) return out;
  for (const [what, n] of [["ao5", 5], ["ao12", 12]] as const) {
    const averagesBefore = before.map((_, i) => wcaAverage(before.slice(Math.max(0, i + 1 - n), i + 1), n)).filter((v) => v !== null);
    judge(what, wcaAverage([...series], n), best(averagesBefore));
  }
  return out;
}
