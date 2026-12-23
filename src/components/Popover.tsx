/**
 * Popover — a button with a small window of options by it: the cube's
 * options, a solve's rarer actions. Opens under its button, or over it when
 * there's no room, and stays with it while the page scrolls. Closed by
 * Escape, a click elsewhere or the button; one on the page also
 * by a window opening. In a window it's that window's top
 * layer (useModalLayer); with `onPage` it's part of the page, whose own keys
 * keep working — the timer's Space above all.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useBackLayer } from "../hooks/useBackLayer";
import { useModalLayer } from "../hooks/useModalLayer";
import { isModalOpen } from "../services/modalStack";

const GAP = 6;
const EDGE = 8;

/** Keys of a popover in a window. */
function ModalKeys({ panel, onClose }: { panel: RefObject<HTMLElement | null>; onClose: () => void }) {
  useModalLayer(onClose, panel);
  return null;
}

/** Keys of a popover on the page: only Escape is its own. */
function PageKeys({ onClose }: { onClose: () => void }) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBackLayer(true, onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || isModalOpen()) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  // A window opened over the page (from the keyboard: no click elsewhere) is over this too.
  useEffect(() => {
    let frame = 0;
    const look = () => {
      if (isModalOpen()) onCloseRef.current();
      else frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}

function Panel({ button, label, className, onPage, onClose, children }: { button: RefObject<HTMLButtonElement | null>; label: string; className: string; onPage: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const place = () => {
      const panel = ref.current;
      const by = button.current?.getBoundingClientRect();
      if (!panel || !by) return;
      const { offsetWidth: w, offsetHeight: h } = panel;
      const left = by.left + by.width / 2 - w / 2;
      const under = by.bottom + GAP;
      const fits = under + h <= window.innerHeight - EDGE || by.top < h + GAP + EDGE;
      panel.style.left = `${Math.max(EDGE, Math.min(left, document.documentElement.clientWidth - w - EDGE))}px`;
      panel.style.top = `${Math.max(EDGE, Math.min(fits ? under : by.top - GAP - h, window.innerHeight - h - EDGE))}px`;
    };
    // Each frame while it's open: an option can move the button without a scroll or a resize (Flat view puts a
    // second picture beside the cube).
    let frame = 0;
    const follow = () => {
      place();
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [button]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !button.current?.contains(t)) onCloseRef.current();
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [button]);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={label}
      // Clicks in it aren't clicks on what it was opened from.
      onClick={(e) => e.stopPropagation()}
      className={`fixed z-[95] max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-gray-900 shadow-2xl shadow-black/60 outline-none text-left ${className}`}
    >
      {onPage ? <PageKeys onClose={onClose} /> : <ModalKeys panel={ref} onClose={onClose} />}
      {children}
    </div>
  );
}

interface PopoverProps {
  /** What it's called: the window's name, and the button's tooltip. */
  label: string;
  /** In the button. */
  trigger: ReactNode;
  buttonClassName: string;
  className?: string;
  /** On a page, not in a window: the page's keys keep working while it's open. */
  onPage?: boolean;
  children: (close: () => void) => ReactNode;
}

export function Popover({ label, trigger, buttonClassName, className = "", onPage = false, children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button ref={button} onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open} aria-label={label} title={label} className={buttonClassName}>
        {trigger}
      </button>
      {open && (
        <Panel button={button} label={label} className={className} onPage={onPage} onClose={close}>
          {children(close)}
        </Panel>
      )}
    </>
  );
}
