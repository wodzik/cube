/**
 * Reads a share link (`#s=<payload>`, see logic/shareLink.ts) from the URL:
 * on load and whenever the hash changes (pasting another link into a tab that
 * is already open). `close` clears the hash without adding a history entry, so
 * neither a reload nor Back reopens the preview.
 */

import { useCallback, useEffect, useState } from "react";
import { decodeSolve, parseShareHash, type SharedSolve } from "../logic/shareLink";

export type SharedSolveState = { status: "ok"; shared: SharedSolve } | { status: "invalid" } | null;

function readHash(): SharedSolveState {
  if (typeof location === "undefined") return null;
  const payload = parseShareHash(location.hash);
  if (payload === null) return null;
  const shared = decodeSolve(payload);
  return shared ? { status: "ok", shared } : { status: "invalid" };
}

export function useSharedSolve(): { state: SharedSolveState; close: () => void } {
  const [state, setState] = useState<SharedSolveState>(readHash);

  useEffect(() => {
    const onHashChange = () => setState(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const close = useCallback(() => {
    setState(null);
    // The preview is a layer with a history entry of its own over the link's (services/backStack): the hash
    // is cleared once that entry is gone, on the link's own — else Back would come to the link and open it again.
    setTimeout(() => {
      if (parseShareHash(location.hash) !== null) history.replaceState(history.state, "", location.pathname + location.search);
    }, 300);
  }, []);

  return { state, close };
}
