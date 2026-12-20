/**
 * An overlay the phone's Back closes: opening it adds a history entry
 * (marked `key`), closing it goes back off that entry.
 *
 * - One close at a time: a second close before the first one's popstate
 *   (a double tap on the backdrop, X then Escape) would go back twice and
 *   leave the app.
 * - A reload keeps history.state, so a marked entry left by an overlay open
 *   at the reload is cleared on mount — else the next close would land on it
 *   and reopen the overlay.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export function useBackClosable(key: string): { open: boolean; show: () => void; close: () => void } {
  const [open, setOpen] = useState(false);
  const closing = useRef(false);
  const marked = () => Boolean((history.state as Record<string, unknown> | null)?.[key]);

  useEffect(() => {
    if (marked()) history.replaceState(null, "");
    const onPop = () => {
      closing.current = false;
      setOpen(marked());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const show = useCallback(() => {
    if (marked()) return; // already open (its entry is current)
    history.pushState({ [key]: true }, "");
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    if (marked()) {
      closing.current = true;
      history.back(); // popstate closes it
    } else setOpen(false);
  }, []);

  return { open, show, close };
}
