/**
 * Popover — a button with a small window of options by it: the cube's View
 * options, a solve's rarer actions. Opens under its button, or over it when
 * there's no room, and stays with it while the page scrolls. Closed by
 * Escape, a click elsewhere or the button; while open it's the top layer
 * (useModalLayer), so its keys aren't the page's.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useModalLayer } from "../hooks/useModalLayer";

const GAP = 6;
const EDGE = 8;

function Panel({ button, label, className, onClose, children }: { button: RefObject<HTMLButtonElement | null>; label: string; className: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, ref);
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
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(ref.current!);
    sizes.observe(document.body);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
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
  children: (close: () => void) => ReactNode;
}

export function Popover({ label, trigger, buttonClassName, className = "", children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button ref={button} onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open} aria-label={label} title={label} className={buttonClassName}>
        {trigger}
      </button>
      {open && (
        <Panel button={button} label={label} className={className} onClose={close}>
          {children(close)}
        </Panel>
      )}
    </>
  );
}
