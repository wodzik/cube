/**
 * The step just done, on a phone (Practice → Steps): under the cube, where
 * the timer is — the time, the moves against the optimum and where they went.
 * (The page's full verdict, TrainerSummary, is below the fold there.) It never
 * covers the cube: in Recognize the next case is already on it. The cube's
 * next turn puts it away.
 */

import { Repeat2 } from "lucide-react";
import type { TrainerAttempt } from "../types/trainer";
import { formatTimeMs } from "../logic/statistics";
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
  return (
    <section aria-label="The step just done" className="step-result w-full flex flex-col items-center gap-1.5">
      <div className="flex flex-wrap items-baseline justify-center gap-x-3">
        <p className={`font-mono font-bold tabular-nums tracking-tight text-3xl ${tone}`}>{formatTimeMs(attempt.timeMs)}</p>
        <p className="font-mono tabular-nums text-base text-gray-200">
          {attempt.moveCount}
          {hasOptimal && <span className="text-gray-500"> / {attempt.optimalLength}</span>}
          <span className="text-xs text-gray-500"> moves</span>
        </p>
        {hasOptimal && <p className={`text-xs font-bold tracking-wide ${tone}`}>{isOptimal ? "Optimal!" : `+${attempt.overhead} over`}</p>}
      </div>
      {analysis.length > 0 && !isOptimal && (
        <div className="flex flex-wrap items-center justify-center gap-1" aria-label="Your solution">
          {analysis.map((a, i) => (
            <span key={i} className={`px-1.5 py-0.5 rounded-md text-xs font-mono ${a.wasted ? "bg-red-500/15 text-red-300 line-through decoration-red-400/60" : "bg-white/[0.05] text-gray-300"}`}>
              {a.move}
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-400">
        {hasOptimal && !isOptimal && optimalSolutions[0] && (
          <span>
            Shortest: <span className="font-mono font-semibold text-amber-200">{optimalSolutions[0]}</span>
          </span>
        )}
        {attempt.caseName && <span className="font-semibold text-gray-200">{attempt.caseName}</span>}
        {attempt.recognitionMs !== undefined && <span>recognised in {(attempt.recognitionMs / 1000).toFixed(2)} s</span>}
        {attempt.hintUsed && <span className="text-sky-300">hint used</span>}
        {onRetry && (
          <button onClick={onRetry} className="flex items-center gap-1 px-2 py-1 rounded-lg font-semibold text-gray-300 bg-white/[0.05] hover:bg-white/[0.1]" title="This exact case again">
            <Repeat2 size={12} /> Retry
          </button>
        )}
      </div>
    </section>
  );
}
