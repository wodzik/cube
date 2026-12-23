/**
 * A tour: one note after another, each beside the part of the page it's
 * about, which is lit while the rest is dimmed. Next, Back, or leave at any
 * note (Escape too). The page keeps which note it's at: a note may be about
 * another view, which the page opens for it. A note whose part isn't there
 * stands in the middle.
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useModalLayer } from "../hooks/useModalLayer";

export interface TourNote {
  /** The part it's about: its `data-tour` name. */
  target: string;
  title: string;
  text: string;
  /** The view its part is in, for the page to open (its own names). */
  view?: string;
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const find = (target: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
const MARGIN = 6;
const CARD_WIDTH = 340;

export function Tour({ notes, at, onAt, onDone }: { notes: readonly TourNote[]; at: number; onAt: (at: number) => void; onDone: () => void }) {
  const note = notes[at];
  /** null: not looked for yet; "none": its part isn't on the page. */
  const [box, setBox] = useState<Box | "none" | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useModalLayer(onDone, card);

  const measure = useCallback(() => {
    const el = note && find(note.target);
    if (!el) return setBox("none");
    const r = el.getBoundingClientRect();
    setBox({ top: r.top - MARGIN, left: r.left - MARGIN, width: r.width + 2 * MARGIN, height: r.height + 2 * MARGIN });
  }, [note]);

  useLayoutEffect(() => {
    if (!note) return onDone();
    // To the middle: at the top it would be under the page's sticky bars.
    find(note.target)?.scrollIntoView({ block: "center" });
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [note, measure, onDone]);

  if (!note || !box) return null;
  const width = Math.min(CARD_WIDTH, window.innerWidth - 16);
  const last = at === notes.length - 1;
  const place = (): React.CSSProperties => {
    if (box === "none") return { width, left: (window.innerWidth - width) / 2, top: "30%" };
    const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8));
    // On the side of its part with more room, and no taller than that room: a short screen scrolls the note, the buttons stay reachable.
    const [above, below] = [box.top - 10, window.innerHeight - (box.top + box.height) - 10];
    const under = below >= above;
    return { width, left, maxHeight: Math.max(120, (under ? below : above) - 8), ...(under ? { top: box.top + box.height + 10 } : { bottom: window.innerHeight - box.top + 10 }) };
  };

  return (
    <div className="fixed inset-0 z-[85]">
      {/* The lit part: its shadow is what dims everything else. */}
      {box === "none" ? (
        <div className="absolute inset-0 bg-black/70" />
      ) : (
        <div className="absolute rounded-xl border border-white/60 pointer-events-none" style={{ ...box, boxShadow: "0 0 0 9999px rgba(0,0,0,0.72)" }} />
      )}
      <div
        ref={card}
        role="dialog"
        aria-label={note.title}
        tabIndex={-1}
        className="absolute panel bg-gray-900 p-4 flex flex-col gap-2 shadow-2xl outline-none"
        style={place()}
      >
        <div className="flex items-start gap-3">
          <h2 className="text-sm font-bold text-white flex-1">{note.title}</h2>
          <button onClick={onDone} className="p-1 -m-1 rounded-md text-gray-400 hover:text-white" title="Leave the tour">
            <X size={14} />
          </button>
        </div>
        {/* The text scrolls on a short screen; the buttons under it stay in sight. */}
        <p className="text-sm text-gray-300 leading-relaxed min-h-0 overflow-y-auto">{note.text}</p>
        <div className="flex items-center gap-2 mt-1 shrink-0">
          <span className="text-[11px] text-gray-400 tabular-nums mr-auto">
            {at + 1} of {notes.length}
          </span>
          {at > 0 && (
            <button onClick={() => onAt(at - 1)} className="btn-secondary text-xs">
              <ArrowLeft size={13} /> Back
            </button>
          )}
          <button onClick={() => (last ? onDone() : onAt(at + 1))} className="btn-primary text-xs">
            {last ? "Got it" : "Next"} {!last && <ArrowRight size={13} />}
          </button>
        </div>
      </div>
    </div>
  );
}
