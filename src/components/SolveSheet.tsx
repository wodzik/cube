/**
 * A phone's summary of the solve just done: a card from the bottom edge,
 * over the next scramble's cube — the time (a tap on it opens the full
 * analysis), the way there and the stages. Part of the page, not a window: the cube's next turn puts it
 * away (the page does), and so does its X.
 */

import { BarChart3, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { SolveRecord } from "../types/solve";
import { formatTimeMs, seriesTimeMs } from "../logic/statistics";
import { useBackLayer } from "../hooks/useBackLayer";
import { useViewportBottomInset } from "../hooks/useViewportBottomInset";
import { SolveSummary } from "./SolveSummary";

interface SolveSheetProps {
  record: SolveRecord;
  moveCountOnly: boolean;
  /** A line over the time: a new best. */
  note?: ReactNode;
  onClose: () => void;
  onAnalysis: () => void;
  onDelete: () => void;
  /** Brought up by a tap: the phone's Back closes it. One that came up by itself has no history entry —
   *  a browser may skip, on Back, a page that added one with no touch, and leave the app. */
  byHand: boolean;
}

export function SolveSheet({ record, moveCountOnly, note, onClose, onAnalysis, onDelete, byHand }: SolveSheetProps) {
  useBackLayer(byHand, onClose);
  const [sure, setSure] = useState(false);
  // (Above a toolbar the browser draws over the page.)
  const bottom = useViewportBottomInset();
  return (
    <section
      aria-label="The solve just done"
      style={{ bottom, maxHeight: `calc(100dvh - ${bottom}px - 4rem)` }}
      className="fixed inset-x-0 bottom-0 mx-auto max-w-xl z-40 overflow-y-auto flex flex-col items-center gap-3 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] rounded-t-2xl border-t border-white/10 bg-gray-900 shadow-[0_-12px_40px_rgba(0,0,0,0.6)]"
    >
      <button onClick={onClose} aria-label="Close" title="Close" className="absolute top-2 right-2 p-2 rounded-lg text-gray-500 hover:text-white hover:bg-white/5">
        <X size={16} />
      </button>
      {note}
      <button onClick={onAnalysis} title="Open the full analysis" className="font-mono font-bold tabular-nums tracking-tight text-5xl text-emerald-400">
        {moveCountOnly ? `${record.moveCount}` : formatTimeMs(seriesTimeMs(record))}
      </button>
      {/* The buttons before the stages: whatever a short screen cuts off, it isn't the way on. */}
      <div className="w-full flex items-center gap-2">
        <button onClick={onAnalysis} className="btn-primary flex-1 justify-center py-2.5">
          <BarChart3 size={14} /> Full analysis
        </button>
        <button
          onClick={() => (sure ? onDelete() : setSure(true))}
          className={`btn-secondary py-2.5 ${sure ? "!text-red-300 !border-red-400/40" : ""}`}
          title={sure ? "Tap again to delete" : "Delete this solve"}
        >
          <Trash2 size={14} /> {sure ? "Sure?" : "Delete"}
        </button>
      </div>
      <div className="w-full overflow-x-auto [&_p]:text-xs [&_p]:text-center [&_p]:leading-relaxed">
        <SolveSummary record={record} moveCountOnly={moveCountOnly} />
      </div>
    </section>
  );
}
