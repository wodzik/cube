/**
 * Drilling the weak cases of a list (the Weakest filter): which ones today,
 * how each attempt went against its goal, and when a case leaves for the day
 * (logic/caseRating, logic/caseReview). The page runs the drill itself.
 */

import { useMemo, useRef, useState } from "react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { type CaseRating, type CaseResult, goalFor, goalMs, rateCases } from "../logic/caseRating";
import { type AttemptVerdict, type CaseReview, type DrillAttempt, dayOf, judgeAttempt, moreWeakCases, reviewAttempt, statusesAfter, weakCasesFor } from "../logic/caseReview";
import { caseKey, collectCaseStats } from "../logic/caseStats";
import type { CaseKind } from "../logic/solveCases";
import { algorithmStatus, sameAlgorithm } from "../logic/algorithmTurns";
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
  /** Finished: its algorithm is Learned now, was already, or the passes were made with several (none is then). */
  result: "learned" | "known" | "mixed";
  /** The algorithm done, when it isn't the case's default one. */
  algorithm: string | null;
  /** Finished as a To learn case (useToLearn): it left that list; `due` and `result` say nothing. */
  learnt?: true;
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
  /** Each practised case's passes in a row so far. */
  reviews: Readonly<Record<string, Pick<CaseReview, "streak">>>;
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
      const drilled = getDefaultVariant(case_);
      const used = case_.algList.find((v) => v.id === variantId) ?? drilled;
      const caseGoal = ratings.get(case_.name)?.goal ?? null;
      const goal = caseGoal && drilled && used ? goalFor(caseGoal, drilled.alg, used.alg) : caseGoal;
      const verdict = judgeAttempt(attempt, goal);
      const today = dayOf(new Date());
      const before = reviewsRef.current[case_.name];
      const step = reviewAttempt(before, verdict, attempt.hinted, today);
      if (verdict === "pass" && used) {
        const earlier = !before?.streak ? used.id : before.with === undefined ? drilled?.id : before.with;
        // (Another way of writing it is the same algorithm.)
        const other = case_.algList.find((v) => v.id === earlier || (!!earlier && v.formerIds?.includes(earlier)));
        step.review.with = earlier === used.id || (other && sameAlgorithm(group, other.alg, used.alg)) ? used.id : null;
      }
      if (verdict !== "none") {
        saveCaseReview(group, subgroup, case_.name, step.review);
        reviewsRef.current = { ...reviewsRef.current, [case_.name]: step.review };
        setReviews(reviewsRef.current);
      }

      const statuses = drilled && used ? statusesAfter(step, case_.algList.map((v) => ({ id: v.id, learningStatus: algorithmStatus(group, case_, v.alg) })), drilled.id, used.id) : new Map<string, never>();
      for (const [id, status] of statuses) caseList(group, subgroup).setLearningStatus(case_.name, id, status);
      // Older data: known in another way of writing it only. The default shows it from now on.
      if (drilled && !statuses.has(drilled.id) && !(used && statuses.has(used.id) && sameAlgorithm(group, used.alg, drilled.alg))) {
        const status = algorithmStatus(group, case_, drilled.alg);
        if (status !== drilled.learningStatus) caseList(group, subgroup).setLearningStatus(case_.name, drilled.id, status);
      }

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
        result: statuses.size ? "learned" : step.review.with === used?.id ? "known" : "mixed",
        algorithm: used && used.id !== drilled?.id ? used.name : null,
      };
      setLast(outcome);
      return outcome;
    },
    leave: (caseName) => setToday((n) => n && n.filter((x) => x !== caseName)),
  };
}
