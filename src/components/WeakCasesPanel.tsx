/**
 * What the Weakest filter shows around the drill: the cases left today (a
 * column beside the cube), how the last attempt went, and the notice when a
 * case is finished. The case being asked is never marked: its name is the
 * answer.
 */

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import type { CaseRating } from "../logic/caseRating";
import { type CaseReview, PASSES, dayOf } from "../logic/caseReview";
import { fmtMs } from "../logic/caseStats";
import { resolveStickeringProps } from "../services/algGroupRegistry";
import type { AlgorithmCase, DisplayConfig } from "../types/algorithm";
import type { WeakOutcome } from "../hooks/useWeakCases";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";

function Streak({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-1" title={`${n} of ${PASSES} in a row`} aria-label={`${n} of ${PASSES} in a row`}>
      {Array.from({ length: PASSES }, (_, i) => (
        <span key={i} className={`size-1.5 rounded-full ${i < n ? "bg-emerald-400" : "bg-white/15"}`} />
      ))}
    </span>
  );
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

function ratingTitle(r: CaseRating | undefined): string {
  if (!r || r.score === null) return "Too few results to rate yet";
  const parts = [`${percent(r.score)} of your goal speed`];
  if (r.recognition !== null) parts.push(`recognition ${percent(r.recognition)}`);
  if (r.execution !== null) parts.push(`turning ${percent(r.execution)}`);
  return `${parts.join(" · ")} — last ${r.results} results, solves and drills`;
}

export function WeakCasesList({
  cases,
  ratings,
  reviews,
  groupDisplayConfig,
  onPick,
  toLearn = false,
}: {
  cases: AlgorithmCase[];
  ratings: ReadonlyMap<string, CaseRating>;
  reviews: Readonly<Record<string, Pick<CaseReview, "streak">>>;
  /** The To learn cases instead: no ratings to them. */
  toLearn?: boolean;
  groupDisplayConfig: DisplayConfig;
  onPick: (caseName: string) => void;
}) {
  return (
    <div className="hidden lg:flex flex-col w-52 gap-2">
      <h3 className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">{toLearn ? "To learn" : "Left today"} · {cases.length}</h3>
      <ul className="flex flex-col gap-0.5 max-h-[60dvh] overflow-y-auto">
        {cases.map((c) => {
          const display = { ...groupDisplayConfig, ...c.displayConfigOverride };
          const rating = ratings.get(c.name);
          return (
            <li key={c.name}>
              <button
                onClick={() => onPick(c.name)}
                title={toLearn ? "Practise it now" : `Practise it now · ${ratingTitle(rating)}`}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left hover:bg-white/[0.04] transition-colors"
              >
                <span className="size-9 shrink-0">
                  <AlgCaseVisualisation
                    alg={getDefaultVariant(c)?.alg ?? ""}
                    setup={c.setup}
                    visualization={display.cardVisualization}
                    cameraLatitude={display.cameraLatitude}
                    cameraLongitude={display.cameraLongitude}
                    {...resolveStickeringProps(display.stickering)}
                    className="size-full"
                  />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-medium text-gray-300 truncate">{c.name}</span>
                  {!toLearn && <span className="block text-[10px] text-gray-500 tabular-nums">{rating?.score == null ? "not rated" : percent(rating.score)}</span>}
                </span>
                <Streak n={reviews[c.name]?.streak ?? 0} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The last attempt in one line; an empty line before the first, so nothing below moves. */
export function WeakLastAttempt({ last }: { last: WeakOutcome | null }) {
  if (!last) return <p className="text-xs h-4">&nbsp;</p>;
  const color = last.verdict === "pass" ? "text-emerald-400" : last.verdict === "fail" ? "text-orange-400" : "text-gray-500";
  return (
    <p className="text-xs h-4 flex items-center gap-2 text-gray-400 tabular-nums whitespace-nowrap">
      <span className="font-semibold text-gray-300">{last.caseName}</span>
      <span className={color} title={last.recognitionMs === null ? "Turning" : "Recognition + turning"}>
        {last.verdict === "none" ? "not counted (a break)" : last.recognitionMs === null ? fmtMs(last.executionMs) : `${fmtMs(last.recognitionMs)} + ${fmtMs(last.executionMs)}`}
      </span>
      {last.goalMs !== null && last.verdict !== "none" && <span className="text-gray-500">goal {fmtMs(last.goalMs)}</span>}
      <Streak n={last.finished ? PASSES : last.streak} />
    </p>
  );
}

const NOTICE_MS = 2600;

function daysUntil(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const [ty, tm, td] = dayOf(new Date()).split("-").map(Number);
  const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
  return n <= 1 ? "tomorrow" : `in ${n} days`;
}

function finishedText({ caseName, algorithm, result, learnt }: WeakOutcome): string {
  if (learnt) return `${caseName} is off To learn`;
  // The list shows the default algorithm's status: another one is named.
  const what = algorithm ?? caseName;
  if (result === "mixed") return `${caseName} done, with more than one algorithm`;
  return result === "learned" ? `${what} moved to Learned` : `${what} still known`;
}

/** A finished case, for a moment, over the page: the drill goes on under it. */
export function WeakFinishedNotice({ last }: { last: WeakOutcome | null }) {
  const [shown, setShown] = useState<WeakOutcome | null>(null);
  useEffect(() => {
    if (last === null) setShown(null);
    if (last?.finished) setShown(last);
  }, [last]);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [shown]);
  return (
    <div role="status" className="fixed inset-x-0 top-24 z-50 flex justify-center px-4 pointer-events-none">
      {shown && (
        <div key={`${shown.caseName}|${shown.due}`} className="weak-finished flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-gray-900 px-5 py-3 shadow-xl">
          <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
          <div>
            <p className="text-sm font-bold text-white">{finishedText(shown)}</p>
            <p className="text-xs text-gray-400">
              {PASSES} in a row{shown.learnt ? " from memory" : ` · back ${daysUntil(shown.due)}`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
