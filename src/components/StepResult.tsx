/**
 * The step just done, on a phone (Practice → Steps): a small strip above the
 * cube, where the scramble goes — the time, the moves against the optimum and
 * where they went. (The page's full verdict, TrainerSummary, has no room
 * there.) It never covers the cube: in Recognize the next case is already on
 * it. The cube's next turn puts it away.
 */

import { Repeat2 } from "lucide-react";
import type { TrainerAttempt } from "../types/trainer";
import { ao5, ao12, best, mean, formatTimeMs } from "../logic/statistics";
import type { CrossMoveAnalysis } from "./TrainerSummary";

interface StepResultProps {
  attempt: TrainerAttempt;
  /** Turn by turn (empty: the step has no distance to measure). */
  analysis: CrossMoveAnalysis[];
  optimalSolutions: string[];
  onRetry?: () => void;
}

export function StepResult({ attempt, analysis, optimalSolutions, onRetry }: StepResultProps) {
  const hasOptimal = attempt.optimalLength > 0;
  const isOptimal = attempt.overhead <= 0;
  const tone = !hasOptimal || isOptimal ? "text-emerald-400" : "text-amber-300";
  const shortest = hasOptimal && !isOptimal ? optimalSolutions[0] : undefined;
  return (
    <section aria-label="The step just done" className="step-result w-full flex flex-col gap-1 px-1">
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <p className={`font-mono font-bold tabular-nums tracking-tight text-xl leading-none ${tone}`}>{formatTimeMs(attempt.timeMs)}</p>
        <p className="font-mono tabular-nums text-sm text-gray-200">
          {attempt.moveCount}
          {hasOptimal && <span className="text-gray-500">/{attempt.optimalLength}</span>}
          <span className="text-[11px] text-gray-500"> moves</span>
        </p>
        {hasOptimal && <p className={`text-[11px] font-bold tracking-wide ${tone}`}>{isOptimal ? "Optimal!" : `+${attempt.overhead} over`}</p>}
        {attempt.hintUsed && <p className="text-[11px] text-sky-300">hint</p>}
        {onRetry && (
          <button onClick={onRetry} className="self-center flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-gray-300 bg-white/[0.05] hover:bg-white/[0.1]" title="This exact case again">
            <Repeat2 size={11} /> Retry
          </button>
        )}
      </div>
      {(shortest || attempt.caseName) && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] text-gray-400">
          {attempt.caseName && <span className="mr-1 font-semibold text-gray-200">{attempt.caseName}</span>}
          {shortest &&
            analysis.map((a, i) => (
              <span key={i} className={`font-mono ${a.wasted ? "text-red-300 line-through decoration-red-400/60" : "text-gray-300"}`}>
                {a.move}
              </span>
            ))}
          {shortest && (
            <span className={analysis.length > 0 ? "ml-1" : ""}>
              {analysis.length > 0 ? "→ " : "Shortest: "}
              <span className="font-mono font-semibold text-amber-200">{shortest}</span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The session's figures on a phone, one small line under the cube and always
 * there (the chart with the same is further down the page).
 */
export function StepSession({ timesMs, avgMoves }: { timesMs: number[]; avgMoves: number | null }) {
  const time = (v: number | null) => (v === null ? "—" : formatTimeMs(v));
  const figures: [string, string][] = [
    ["ao5", time(ao5(timesMs))],
    ["ao12", time(ao12(timesMs))],
    ["mean", time(mean(timesMs))],
    ["best", time(best(timesMs))],
  ];
  if (avgMoves !== null) figures.push(["moves", avgMoves.toFixed(1)]);
  figures.push(["n", String(timesMs.length)]);
  return (
    <p aria-label="This session" className="step-session w-full flex justify-center gap-x-2.5 whitespace-nowrap text-[11px] text-gray-500">
      {figures.map(([label, value]) => (
        <span key={label}>
          {label} <span className="font-mono tabular-nums text-gray-300">{value}</span>
        </span>
      ))}
    </p>
  );
}
