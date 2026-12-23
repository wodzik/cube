/**
 * The first solve as a bar: its stages and algorithms in order, each one
 * done or not, the count beside them. A click opens the one clicked.
 */

import { Check } from "lucide-react";
import { FIRST_SOLVE, type PathItem } from "../data/academyPath";
import { PASSES_TO_LEARN, itemDone, passesOf, pathCount } from "../logic/academyPath";
import { useAcademyProgress } from "../services/academyProgress";

export function AcademyPathBar({ current, onOpen }: { current?: string; onOpen: (item: PathItem) => void }) {
  const progress = useAcademyProgress();
  const { done, total } = pathCount(progress);
  const stages = FIRST_SOLVE.filter((i) => i.kind === "stage").length;
  return (
    <nav aria-label="Your first solve" data-tour="first-solve" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-6 py-2 border-b border-white/[0.08]">
      <p className="text-xs text-gray-400 whitespace-nowrap">
        <span className="font-bold text-white">Your first solve</span> · {stages} steps, {total - stages} algorithms ·{" "}
        <span className={`font-semibold tabular-nums ${done === total ? "text-emerald-400" : "text-gray-200"}`}>
          {done} of {total} done
        </span>
      </p>
      <ol data-tour="first-solve-items" className="flex flex-wrap items-center gap-1.5">
        {FIRST_SOLVE.map((item, i) => {
          const isDone = itemDone(item, progress);
          const passes = item.kind === "alg" ? passesOf(item, progress) : 0;
          return (
            <li key={item.id}>
              <button
                onClick={() => onOpen(item)}
                aria-current={current === item.id ? "step" : undefined}
                title={item.kind === "stage" ? item.goal : `Do it ${PASSES_TO_LEARN} times in the drill`}
                className={`flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  current === item.id ? "border-white/40 bg-white/[0.10] text-white" : "border-white/[0.08] bg-white/[0.03] text-gray-300 hover:text-white hover:bg-white/[0.07]"
                }`}
              >
                <span
                  className={`flex items-center justify-center size-4 rounded-full text-[10px] font-bold tabular-nums ${isDone ? "bg-emerald-500 text-gray-950" : "bg-white/[0.10] text-gray-300"}`}
                >
                  {isDone ? <Check size={11} strokeWidth={3} aria-label="done" /> : i + 1}
                </span>
                {item.title}
                {!isDone && passes > 0 && (
                  <span className="text-[10px] text-gray-400 tabular-nums">
                    {passes}/{PASSES_TO_LEARN}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
