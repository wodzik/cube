/**
 * OverlayModal — the ONE popup shell for "open this bigger" views (the
 * fullscreen stats chart, the full recent-times table), so every such
 * popup looks and behaves the same: centered card over a dimmed backdrop,
 * a header row (caller-provided content + close button), closed by the
 * close button, the Escape key, or clicking the backdrop.
 *
 * placement "right": a panel along the right edge, full height (Settings —
 * opened from the header's top-right corner); full screen on phones.
 */

import { useEffect, useRef } from "react";
import { isTop, modalOpened } from "../services/modalStack";
import type { ReactNode } from "react";
import { X } from "lucide-react";

interface OverlayModalProps {
  onClose: () => void;
  /** Left side of the header row (title, chips, controls). */
  header?: ReactNode;
  /** Size classes for the card, e.g. "w-[97vw] h-full" or "w-[min(97vw,40rem)] max-h-full" — NOT vh heights: on a phone `vh` ignores the browser toolbars, so a centered card taller than the visible area loses its header (and close button) off the top. */
  className?: string;
  /** Extra classes on the scrollable body (defaults to padded + vertical scroll). */
  bodyClassName?: string;
  /** Stacking layer — raise it for a modal opened from another modal (e.g. "z-[90]" over SolveAnalysis's z-[80]). */
  layerClassName?: string;
  /** "center" (default): a card. "right": a full-height panel on the right, full screen on phones. */
  placement?: "center" | "right";
  children: ReactNode;
}

export function OverlayModal({ onClose, header, className = "", bodyClassName = "p-5 overflow-y-auto overscroll-contain", layerClassName = "z-[70]", placement = "center", children }: OverlayModalProps) {
  const right = placement === "right";
  // On the modal stack while open: the page's keys pause, and Escape closes only the top modal.
  // (In an effect, not a state initializer: StrictMode runs those twice and one would never close.)
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const layer = modalOpened();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isTop(layer.id)) onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      layer.closed();
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 ${layerClassName} flex bg-black/70 backdrop-blur-sm ${right ? "items-stretch justify-end overlay-pad-right" : "items-center justify-center overlay-pad"}`}
      onClick={onClose}
    >
      <div
        className={`bg-gray-900/95 backdrop-blur-xl border border-white/10 shadow-2xl shadow-black/60 flex flex-col overflow-hidden max-h-full ${
          right ? "overlay-panel-right w-full h-full sm:rounded-2xl" : "rounded-2xl"
        } ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 shrink-0">
          <div className="flex items-center gap-1 min-w-0">{header}</div>
          <button onClick={onClose} className="p-1.5 text-gray-500 hover:text-gray-200 transition-colors shrink-0" title="Close">
            <X size={18} />
          </button>
        </div>
        <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
      </div>
    </div>
  );
}
