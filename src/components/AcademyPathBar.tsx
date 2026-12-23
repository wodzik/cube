/**
 * The first solve as a line of steps, as the Solve page shows a solve's
 * stages (StageStepper): a round marker a step, ticked once done, the one
 * open lit, the algorithms it takes under its name — and the sum of them
 * beside the count. A click opens the step. At Christmas the markers are
 * baubles on a string.
 */

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { FIRST_SOLVE, type PathItem, algorithmsIn, algorithmsInAll } from "../data/academyPath";
import { itemDone, pathCount } from "../logic/academyPath";
import { useAcademyProgress } from "../services/academyProgress";
import { useSeason } from "../hooks/useSeason";

/** Bauble colours, in turn: glass, and its shine. */
const BAUBLES = [
  ["#dc2626", "#fca5a5"],
  ["#d97706", "#fde68a"],
  ["#16a34a", "#86efac"],
  ["#2563eb", "#93c5fd"],
] as const;

const algorithmsLabel = (n: number) => (n === 0 ? "no algorithm" : n === 1 ? "1 algorithm" : `${n} algorithms`);

function Marker({ index, done, current, bauble }: { index: number; done: boolean; current: boolean; bauble: boolean }) {
  const content = done ? <Check size={14} strokeWidth={3} aria-label="done" /> : index + 1;
  if (!bauble) {
    return (
      <span
        className={`size-8 rounded-full flex items-center justify-center text-[11px] font-bold border transition ${
          done
            ? `bg-emerald-500 border-emerald-400 text-white ${current ? "ring-2 ring-amber-300 ring-offset-2 ring-offset-gray-950" : ""}` // done, and the one open
            : current
              ? "bg-amber-500 border-amber-400 text-black shadow-[0_0_10px_rgba(251,191,36,0.5)]"
              : "bg-gray-800/80 border-gray-700 text-gray-400"
        }`}
      >
        {content}
      </span>
    );
  }
  const [glass, shine] = BAUBLES[index % BAUBLES.length];
  // Done: the glass lit. Not yet: the same glass, dark. The open one glows.
  return (
    <span className="flex flex-col items-center">
      <span className="w-2.5 h-1.5 rounded-t-[3px] bg-amber-300/90" />
      <span
        className="size-8 -mt-px rounded-full flex items-center justify-center text-[11px] font-bold text-white transition"
        style={{
          background: `radial-gradient(circle at 32% 28%, ${shine} 0%, ${glass} 38%, ${glass} 100%)`,
          filter: done || current ? undefined : "saturate(0.5) brightness(0.6)",
          boxShadow: current ? `0 0 0 2px #fcd34d, 0 0 14px 3px ${shine}` : done ? `0 0 8px ${glass}` : undefined,
          textShadow: "0 1px 2px rgba(0,0,0,0.6)",
        }}
      >
        {content}
      </span>
    </span>
  );
}

export function AcademyPathBar({ current, onOpen }: { current?: string; onOpen: (item: PathItem) => void }) {
  const progress = useAcademyProgress();
  const bauble = useSeason() === "christmas";
  const { done, total } = pathCount(progress);
  // The one to do next is lit, as the stage a solve is at; an open one too.
  const next = FIRST_SOLVE.find((i) => !itemDone(i, progress))?.id;
  // On a phone the line is wider than the screen: the lit step is brought into sight.
  const litRef = useRef<HTMLButtonElement>(null);
  const litId = current ?? next;
  useEffect(() => {
    const [el, line] = [litRef.current, litRef.current?.closest("ol")];
    if (el && line) line.scrollTo({ left: el.offsetLeft - line.offsetLeft - (line.clientWidth - el.offsetWidth) / 2 });
  }, [litId]);
  return (
    <nav aria-label="Your first solve" data-tour="first-solve" className="flex flex-col gap-2 px-4 sm:px-6 pt-2.5 pb-2 border-b border-white/[0.08]">
      <p className="text-xs text-gray-400 text-center">
        <span className="font-bold text-white">Your first solve</span> ·{" "}
        <span className={`font-semibold tabular-nums ${done === total ? "text-emerald-400" : "text-gray-200"}`}>
          {done} of {total} steps done
        </span>{" "}
        · {algorithmsInAll()} algorithms to learn in all
      </p>
      <ol data-tour="first-solve-items" className="flex items-start w-full max-w-4xl mx-auto overflow-x-auto pb-1">
        {FIRST_SOLVE.map((item, i) => {
          const isDone = itemDone(item, progress);
          const lit = current ? current === item.id : next === item.id;
          return (
            <li key={item.id} className="flex items-start flex-1 min-w-[5.5rem] last:flex-none">
              <button
                onClick={() => onOpen(item)}
                aria-current={current === item.id ? "step" : undefined}
                title={item.goal}
                className="group flex flex-col items-center gap-1 shrink-0 w-[5.5rem] rounded-lg outline-offset-2"
                ref={lit ? litRef : undefined}
              >
                <Marker index={i} done={isDone} current={lit} bauble={bauble} />
                <span className={`text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap group-hover:text-white ${lit ? "text-amber-300" : isDone ? "text-emerald-400" : "text-gray-400"}`}>
                  {item.title}
                </span>
                <span className="text-[10px] text-gray-500 whitespace-nowrap tabular-nums -mt-0.5">
                  {algorithmsLabel(algorithmsIn(item))}
                </span>
              </button>
              {i < FIRST_SOLVE.length - 1 && (
                // A line between plain markers; a string the baubles hang from, at their caps.
                <span className={`flex-1 rounded transition-colors ${bauble ? "h-px mt-0.5 -mx-7" : "h-0.5 mt-4 -mx-6"} ${isDone ? (bauble ? "bg-amber-300/70" : "bg-emerald-500") : "bg-gray-700"}`} />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
