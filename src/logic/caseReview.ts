/**
 * The weak cases to practise today, and when each comes back (spaced
 * repetition).
 *
 * A case is finished for the day after PASSES passes in a row; it then
 * comes back after 1, 3, 7, 16 and 35 days. Forgotten at a review — the
 * moves were asked for, or MISSES failed attempts before it was finished —
 * it starts over at 1 day. (One slow attempt only starts the row over: even
 * the user's good cases miss their goal four times in ten.)
 *
 * Days are local calendar days ("2026-12-22"), not 24-hour spans.
 */

import { type CaseGoal, type CaseRating, goalMs } from "./caseRating";

export interface CaseReview {
  /** Passes in a row so far. */
  streak: number;
  /** Failed attempts since it last came due. */
  misses: number;
  /** Which interval it's on (index into INTERVALS); -1: not finished yet, or forgotten. */
  step: number;
  /** The day it comes back. */
  due: string;
  /** The day it was first practised. */
  since: string;
  /** The algorithm (variant id) the passes in a row were made with; null: not one and the same; absent: the drilled one (reviews from before it was kept). */
  with?: string | null;
}

export const PASSES = 3;
export const MISSES = 3;
export const INTERVALS = [1, 3, 7, 16, 35] as const;
export const NEW_PER_DAY = 5;
/** A longer look at a case than this was a break, not recognition. */
export const PAUSE_MS = 10_000;

export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(new Date(y, m - 1, d + n, 12));
}

// ─── one attempt ───

export interface DrillAttempt {
  executionMs: number;
  /** Null: not measured (the case was known before it was shown). */
  recognitionMs: number | null;
  hadErrors: boolean;
  /** The moves were shown on request. */
  hinted: boolean;
}

/** "none": a break before the first turn — says nothing either way. */
export type AttemptVerdict = "pass" | "fail" | "none";

export function judgeAttempt(a: DrillAttempt, goal: CaseGoal | null): AttemptVerdict {
  if (a.hinted || a.hadErrors) return "fail";
  if (a.recognitionMs !== null && a.recognitionMs > PAUSE_MS) return "none";
  if (!goal) return "pass"; // nothing to compare with yet: done from memory, without a slip
  const measured = a.recognitionMs !== null && goal.recognitionMs !== null;
  return a.executionMs + (measured ? a.recognitionMs! : 0) <= goalMs(goal, measured) ? "pass" : "fail";
}

export interface ReviewStep {
  review: CaseReview;
  /** Enough passes in a row: it leaves today's cases. */
  finished: boolean;
  /** Forgotten at this attempt: its intervals start over. */
  forgotten: boolean;
}

export function reviewAttempt(before: CaseReview | undefined, verdict: AttemptVerdict, hinted: boolean, today: string): ReviewStep {
  const r: CaseReview = before ?? { streak: 0, misses: 0, step: -1, due: today, since: today };
  const due = r.due <= today;
  if (verdict === "none") return { review: r, finished: false, forgotten: false };
  if (verdict === "fail") {
    const misses = r.misses + 1;
    // Practised ahead of its day: the schedule stays.
    const forgotten = due && r.step >= 0 && (hinted || misses >= MISSES);
    return { review: { ...r, streak: 0, misses: due ? misses : 0, step: forgotten ? -1 : r.step }, finished: false, forgotten };
  }
  if (r.streak + 1 < PASSES) return { review: { ...r, streak: r.streak + 1 }, finished: false, forgotten: false };
  if (!due) return { review: { ...r, streak: 0 }, finished: true, forgotten: false };
  const step = Math.min(r.step + 1, INTERVALS.length - 1);
  return { review: { ...r, streak: 0, misses: 0, step, due: addDays(today, INTERVALS[step]) }, finished: true, forgotten: false };
}

// ─── learning statuses ───

type Status = "not-started" | "learning" | "learned";

/**
 * What an attempt does to the statuses of the case's algorithms (id → status).
 * They're each algorithm's own: finishing makes Learned the one every pass was made with (none when
 * they were mixed); a forgotten case has no Learned one left.
 */
export function statusesAfter(step: ReviewStep, algs: readonly { id: string; learningStatus?: Status }[], drilled: string, used: string): Map<string, Status> {
  const out = new Map<string, Status>();
  const statusOf = (id: string): Status => algs.find((a) => a.id === id)?.learningStatus ?? "not-started";
  if (step.forgotten) {
    for (const a of algs) if (a.id === drilled || statusOf(a.id) === "learned") out.set(a.id, "learning");
  } else if (step.finished) {
    if (step.review.with === used) out.set(used, "learned");
  } else if (statusOf(used) === "not-started") out.set(used, "learning");
  for (const [id, status] of out) if (statusOf(id) === status) out.delete(id);
  return out;
}

// ─── today's cases ───

export interface WeakCandidate {
  name: string;
  rating: CaseRating | undefined;
  review: CaseReview | undefined;
  learning: boolean;
}

/** Weakest first; unrated cases after the rated ones, those being learned before the rest. */
function byWeakness(a: WeakCandidate, b: WeakCandidate): number {
  const x = a.rating?.score ?? null;
  const y = b.rating?.score ?? null;
  if (x !== null && y !== null) return x - y;
  if (x !== null || y !== null) return x !== null ? -1 : 1;
  return Number(b.learning) - Number(a.learning);
}

/** The cases due today, then up to NEW_PER_DAY a day never practised here: below their goal, or without enough results to tell. */
export function weakCasesFor(candidates: readonly WeakCandidate[], today: string): string[] {
  const due = candidates.filter((c) => c.review && c.review.due <= today).sort(byWeakness);
  const startedToday = candidates.filter((c) => c.review?.since === today).length;
  const fresh = candidates
    .filter((c) => !c.review && !((c.rating?.score ?? 0) >= 1))
    .sort(byWeakness)
    .slice(0, Math.max(0, NEW_PER_DAY - startedToday));
  return [...due, ...fresh].map((c) => c.name);
}

/** More on request, once today's are done: the weakest cases below their goal (or not rated), whatever their day; `skip`: the ones just finished. */
export function moreWeakCases(candidates: readonly WeakCandidate[], skip: ReadonlySet<string>): string[] {
  return candidates
    .filter((c) => !skip.has(c.name) && !((c.rating?.score ?? 0) >= 1))
    .sort(byWeakness)
    .slice(0, NEW_PER_DAY)
    .map((c) => c.name);
}
