/**
 * Puts a modal on the modal stack while it's mounted: the page's own keys pause under it, and
 * Escape closes it only when it's the top modal. Given the modal's card, it also keeps keyboard
 * focus in it: focus moves into the card on open, Tab cycles within it (not to the page behind),
 * and focus returns where it was on close. The phone's Back closes it too (services/backStack). Every modal uses this — OverlayModal, and the few that
 * draw their own card.
 */

import { useEffect, useRef, type RefObject } from "react";
import { backLayer } from "../services/backStack";
import { isTop, modalOpened } from "../services/modalStack";

const FOCUSABLE = 'a[href], summary, button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function useModalLayer(onClose: () => void, card?: RefObject<HTMLElement | null>): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // In an effect, not a state initializer: StrictMode runs those twice and one would never close.
  useEffect(() => {
    const layer = modalOpened();
    // The phone's Back closes it, as Escape does.
    const gone = backLayer(() => onCloseRef.current());
    const before = document.activeElement as HTMLElement | null;
    const el = card?.current;
    // Into the card, unless something in it already took focus (an autofocused field).
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (!isTop(layer.id)) return;
      if (e.key === "Escape") onCloseRef.current();
      else if (e.key === "Tab" && el) {
        const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
        if (items.length === 0) return e.preventDefault();
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (!el.contains(active) || (e.shiftKey ? active === first || active === el : active === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      layer.closed();
      gone();
      // Unless it has moved on already: closing opened something else, with a field of its own.
      const now = document.activeElement;
      if (before?.isConnected && (!now || now === document.body || el?.contains(now))) before.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
