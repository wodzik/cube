/**
 * Drilling the weak cases of a list (the Weakest filter): which ones today,
 * how each attempt went against its goal, and when a case leaves for the day
 * (logic/caseRating, logic/caseReview). The page runs the drill itself.
 */

import { useMemo, useRef, useState } from "react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { type CaseRating, type CaseResult, goalMs, rateCases } from "../logic/caseRating";
import { type AttemptVerdict, type CaseReview, type DrillAttempt, dayOf, judgeAttempt, moreWeakCases, reviewAttempt, weakCasesFor } from "../logic/caseReview";
import { caseKey, collectCaseStats } from "../logic/caseStats";
import type { CaseKind } from "../logic/solveCases";
import { caseList } from "../services/caseList";
import { caseReviews, saveCaseReview } from "../services/caseReviewStore";
import { getSolves } from "../services/solveStore";
import type { AlgGroup, AlgorithmCase } from "../types/algorithm";

/** The groups whose cases are recognised in solves; the others are rated by drills alone. */
const KIND_OF_GROUP: Record<string, CaseKind> = { f2l: "f2l", "advanced-f2l": "af2l", oll: "oll", pll: "pll", cmll: "cmll" };

export interface WeakOutcome {
  caseName: string;
  verdict: AttemptVerdict;
  executionMs: number;
  /** Null: not measured, or nothing to compare it with. */
  recognitionMs: number | null;
  goalMs: number | null;
  streak: number;
  finished: boolean;
  forgotten: boolean;
  /** Finished: the day it comes back. */
  due: string;
  /** Finished, and wasn't Learned before. */
  learned: boolean;
}

/** Results in solves per case name; read once per start (hundreds of solves). */
function solvedResults(group: AlgGroup): (caseName: string) => CaseResult[] {
  const kind = KIND_OF_GROUP[group];
  if (!kind) return () => [];
  const { cases } = collectCaseStats(getSolves());
  // Not the ones whose times include moves from before the case came up.
  return (name) => (cases.get(caseKey({ kind, name }))?.seen ?? []).filter((s) => !s.after).map((s) => ({ at: s.at, executionMs: s.executionMs, recognitionMs: s.recognitionMs }));
}

export interface WeakCases {
  /** Still to practise today, weakest first; null: the filter is off. */
  names: string[] | null;
  ratings: ReadonlyMap<string, CaseRating>;
  reviews: Readonly<Record<string, CaseReview>>;
  /** The last attempt's outcome. */
  last: WeakOutcome | null;
  /** More cases to go on with once today's are done. */
  hasMore: boolean;
  start: () => string[];
  more: () => string[];
  stop: () => void;
  /** A case was deleted: what's kept here of it goes. */
  forget: (caseName: string) => void;
  /** The list was made on an earlier day. */
  isStale: () => boolean;
  /** Judge a finished attempt (already recorded) and move its review on; the page reloads its cases after. `variantId`: the algorithm done (default: the case's default one); it becomes Learned when every pass in the row was made with it. */
  record: (case_: AlgorithmCase, attempt: DrillAttempt, variantId?: string) => WeakOutcome;
  /** A finished case leaves (as the drill moves on). */
  leave: (caseName: string) => void;
}

const NO_RATINGS: ReadonlyMap<string, CaseRating> = new Map();

export function useWeakCases(group: AlgGroup, subgroup: string | null, cases: AlgorithmCase[]): WeakCases {
  const [today, setToday] = useState<string[] | null>(null);
  /** The day `today` was made for. */
  const dayRef = useRef("");
  // A case hidden or deleted meanwhile is gone from here too.
  const names = useMemo(() => today && today.filter((n) => cases.some((c) => c.name === n && !c.hidden)), [today, cases]);
  const [reviews, setReviews] = useState<Record<string, CaseReview>>({});
  // The same, at once (attempts can follow each other within a render) — and kept here when storage is full.
  const reviewsRef = useRef(reviews);
  const [last, setLast] = useState<WeakOutcome | null>(null);
  /** The algorithm the passes in a row were made with, per case; null: not one and the same. */
  const passedWith = useRef(new Map<string, string | null>());
  const [finished, setFinished] = useState<ReadonlySet<string>>(new Set());
  const solved = useRef<(caseName: string) => CaseResult[]>(() => []);

  const on = names !== null;
  const ratings = useMemo(() => (on ? rateCases(cases, solved.current) : NO_RATINGS), [on, cases]);
  const candidates = (rated: ReadonlyMap<string, CaseRating>, reviewed: Record<string, CaseReview>) =>
    cases
      // (An imported group can have two cases of one name; progress goes by name, to the first.)
      .filter((c, i) => !c.hidden && getDefaultVariant(c) && cases.findIndex((x) => x.name === c.name) === i)
      .map((c) => ({ name: c.name, rating: rated.get(c.name), review: reviewed[c.name], learning: getDefaultVariant(c)?.learningStatus === "learning" }));
  const hasMore = on && names.length === 0 && moreWeakCases(candidates(ratings, reviews), finished).length > 0;

  return {
    names,
    ratings,
    reviews,
    last,
    hasMore,
    start: () => {
      solved.current = solvedResults(group);
      const stored = caseReviews(group, subgroup);
      dayRef.current = dayOf(new Date());
      const today = weakCasesFor(candidates(rateCases(cases, solved.current), stored), dayRef.current);
      reviewsRef.current = stored;
      setReviews(stored);
      setLast(null);
      setFinished(new Set());
      setToday(today);
      return today;
    },
    more: () => {
      const next = moreWeakCases(candidates(ratings, reviews), finished);
      setToday(next);
      return next;
    },
    stop: () => {
      setToday(null);
      setLast(null);
    },
    forget: (caseName) => {
      const { [caseName]: _gone, ...rest } = reviewsRef.current;
      reviewsRef.current = rest;
      setReviews(rest);
    },
    isStale: () => on && dayRef.current !== dayOf(new Date()),
    record: (case_, attempt, variantId) => {
      const goal = ratings.get(case_.name)?.goal ?? null;
      const verdict = judgeAttempt(attempt, goal);
      const today = dayOf(new Date());
      const before = reviewsRef.current[case_.name];
      const step = reviewAttempt(before, verdict, attempt.hinted, today);
      if (verdict !== "none") {
        saveCaseReview(group, subgroup, case_.name, step.review);
        reviewsRef.current = { ...reviewsRef.current, [case_.name]: step.review };
        setReviews(reviewsRef.current);
      }

      const drilled = getDefaultVariant(case_);
      const used = case_.algList.find((v) => v.id === variantId) ?? drilled;
      if (verdict === "pass" && used) {
        const earlier = (before?.streak ?? 0) > 0 ? passedWith.current.get(case_.name) : undefined;
        passedWith.current.set(case_.name, earlier === undefined || earlier === used.id ? used.id : null);
      }
      // Forgotten is the drilled one; finished, the one every pass was made with (none: no status changes).
      const variant = step.forgotten ? drilled : step.finished && passedWith.current.get(case_.name) !== used?.id ? undefined : used;
      const status = variant?.learningStatus ?? "not-started";
      const learned = !!variant && step.finished && status !== "learned";
      const next = step.finished ? "learned" : step.forgotten || status === "not-started" ? "learning" : status;
      if (variant && next !== status) caseList(group, subgroup).setLearningStatus(case_.name, variant.id, next);

      if (step.finished) setFinished((f) => new Set(f).add(case_.name));
      const measured = attempt.recognitionMs !== null && (goal === null || goal.recognitionMs !== null);
      const outcome: WeakOutcome = {
        caseName: case_.name,
        verdict,
        executionMs: attempt.executionMs,
        recognitionMs: measured ? attempt.recognitionMs : null,
        goalMs: goal && goalMs(goal, measured),
        streak: step.finished ? 0 : step.review.streak,
        finished: step.finished,
        forgotten: step.forgotten,
        due: step.review.due,
        learned,
      };
      setLast(outcome);
      return outcome;
    },
    leave: (caseName) => setToday((n) => n && n.filter((x) => x !== caseName)),
  };
}
