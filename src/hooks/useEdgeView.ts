/**
 * The edge view (GLOSSARY) chosen for edge-orientation exercises, kept in this browser. Until one is chosen each
 * exercise shows its own: the Roux ones the edges' own colours, the ZZ ones their orientation.
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { EdgeView } from "../logic/edgeView";

export const EDGE_VIEW_KEY = "nact_edge_view";
const EVENT = "nact-edge-view";

function read(): EdgeView | null {
  try {
    const v = localStorage.getItem(EDGE_VIEW_KEY);
    return v === "colours" || v === "orientation" ? v : null;
  } catch {
    return null;
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

/** What the exercise offers under the cube: the view in force and its switch. */
export interface EdgeViewChoice {
  view: EdgeView;
  set: (view: EdgeView) => void;
  /** What else the legend of "By orientation" must say here. */
  note?: string;
}

/** `own`: the exercise's view while none is chosen; undefined: it has no edges to show either way (null back). */
export function useEdgeView(own: EdgeView | undefined): EdgeViewChoice | null {
  const chosen = useSyncExternalStore(subscribe, read);
  const set = useCallback((view: EdgeView) => {
    try {
      localStorage.setItem(EDGE_VIEW_KEY, view);
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return useMemo(() => (own ? { view: chosen ?? own, set } : null), [own, chosen, set]);
}
