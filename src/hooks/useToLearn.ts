/**
 * Drilling a list's To learn cases (GLOSSARY; logic/toLearn): which they
 * are, how each attempt went, and when a case leaves. The same shape as the
 * weak cases' (useWeakCases) — the page runs either through one drill — but
 * with no goal time: an attempt passes when it's done from memory (the moves
 * not asked for) and without a slip.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { algorithmStatus } from "../logic/algorithmTurns";
import { caseList } from "../services/caseList";
import { noteLearnAttempt, onToLearnChange, toLearn } from "../services/toLearnStore";
import type { AlgGroup, AlgorithmCase } from "../types/algorithm";
import type { WeakCases, WeakOutcome } from "./useWeakCases";

const NO_RATINGS: WeakCases["ratings"] = new Map();

/** A list's To learn cases → drill attempts from memory in a row; kept up with the store. */
export function useToLearnCases(group: AlgGroup, subgroup: string | null): Readonly<Record<string, number>> {
  const key = `${group}/${subgroup ?? ""}`;
  const [kept, setKept] = useState(() => ({ key, on: toLearn(group, subgroup) }));
  useEffect(() => {
    const sync = () =>
      setKept((was) => {
        const on = toLearn(group, subgroup);
        const names = Object.keys(on);
        // The same as before: the same object, so nothing is drawn again.
        return was.key === key && names.length === Object.keys(was.on).length && names.every((n) => was.on[n] === on[n]) ? was : { key, on };
      });
    sync();
    return onToLearnChange(sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Another list was opened: its own at once, not the one before's for a render.
  return useMemo(() => (kept.key === key ? kept.on : toLearn(group, subgroup)), [kept, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useToLearn(group: AlgGroup, subgroup: string | null, cases: AlgorithmCase[]): WeakCases {
  const on = useToLearnCases(group, subgroup);
  /** The cases drilled, in the order they came; null: the filter is off. */
  const [list, setList] = useState<string[] | null>(null);
  /** Finished, still listed until the drill moves on. */
  const finished = useRef<Set<string>>(new Set());
  const [last, setLast] = useState<WeakOutcome | null>(null);

  // The list follows the store: a case put on (a solve, by hand) joins, one taken off leaves.
  useEffect(() => {
    setList((names) => {
      if (!names) return names;
      const kept = names.filter((n) => n in on || finished.current.has(n));
      const next = [...kept, ...Object.keys(on).filter((n) => !kept.includes(n))];
      return next.length === names.length && next.every((n, i) => n === names[i]) ? names : next;
    });
  }, [on]);

  // A case hidden or deleted meanwhile is gone from here too.
  const names = useMemo(() => list && list.filter((n) => cases.some((c) => c.name === n && !c.hidden)), [list, cases]);
  const reviews = useMemo(() => Object.fromEntries(Object.entries(on).map(([name, streak]) => [name, { streak }])), [on]);

  return {
    names,
    ratings: NO_RATINGS,
    reviews,
    last,
    hasMore: false,
    start: () => {
      const now = Object.keys(toLearn(group, subgroup)).filter((n) => cases.some((c) => c.name === n && !c.hidden));
      // In the list's own order.
      const ordered = cases.flatMap((c) => (now.includes(c.name) ? [c.name] : [])).filter((n, i, all) => all.indexOf(n) === i);
      finished.current = new Set();
      setLast(null);
      setList(ordered);
      return ordered;
    },
    more: () => [],
    stop: () => {
      setList(null);
      setLast(null);
    },
    forget: () => {},
    isStale: () => false,
    record: (case_, attempt, variantId) => {
      const drilled = getDefaultVariant(case_);
      const used = case_.algList.find((v) => v.id === variantId) ?? drilled;
      const pass = !attempt.hinted && !attempt.hadErrors;
      // Marked before the store says it left: it stays listed until the drill moves on.
      const before = toLearn(group, subgroup)[case_.name];
      if (pass && before !== undefined) finished.current.add(case_.name);
      const step = noteLearnAttempt(group, subgroup, case_.name, pass);
      if (!step?.finished) finished.current.delete(case_.name);
      // Done from memory: its algorithm is being learned at least (Learned is the weak cases' to give, on time).
      const started = !!step?.finished && !!used && algorithmStatus(group, case_, used.alg) === "not-started";
      if (started) caseList(group, subgroup).setLearningStatus(case_.name, used.id, "learning");
      const outcome: WeakOutcome = {
        caseName: case_.name,
        verdict: pass ? "pass" : "fail",
        executionMs: attempt.executionMs,
        recognitionMs: attempt.recognitionMs,
        goalMs: null,
        streak: step?.finished ? 0 : (step?.streak ?? 0),
        finished: !!step?.finished,
        forgotten: false,
        due: "",
        result: "known",
        algorithm: used && used.id !== drilled?.id ? used.name : null,
        learnt: step?.finished ? true : undefined,
      };
      setLast(outcome);
      return outcome;
    },
    leave: (caseName) => {
      finished.current.delete(caseName);
      setList((n) => n && n.filter((x) => x !== caseName));
    },
  };
}
