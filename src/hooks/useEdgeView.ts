/**
 * The edge view (GLOSSARY) chosen for edge-orientation exercises, kept in this browser. Until one is chosen each
 * exercise shows its own: the Roux ones the edges' own colours, the ZZ ones their orientation.
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { EdgeKind, EdgeView } from "../logic/edgeView";

export const EDGE_VIEW_KEY = "nact_edge_view";
/** "1": in their own colours the last six edges show both stickers, not only the U/D-colour one. */
export const EDGE_WHOLE_KEY = "nact_edge_whole";
const EVENT = "nact-edge-view";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
const readView = () => read(EDGE_VIEW_KEY);
const readWhole = () => read(EDGE_WHOLE_KEY);

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not kept
  }
  window.dispatchEvent(new Event(EVENT));
}

/** What the exercise offers under the cube: the view in force and its switches. */
export interface EdgeViewChoice {
  view: EdgeView;
  set: (view: EdgeView) => void;
  /** The last six edges ("lse") in their own colours: both stickers, or (undefined: not offered) only the U/D-colour one. */
  whole?: boolean;
  setWhole?: (whole: boolean) => void;
}

/** `own`: the exercise's view while none is chosen; undefined: it has no edges to show either way (null back). */
export function useEdgeView(own: EdgeView | undefined, kind?: EdgeKind): EdgeViewChoice | null {
  const stored = useSyncExternalStore(subscribe, readView);
  const whole = useSyncExternalStore(subscribe, readWhole) === "1";
  const chosen = stored === "colours" || stored === "orientation" ? stored : null;
  const set = useCallback((view: EdgeView) => write(EDGE_VIEW_KEY, view), []);
  const setWhole = useCallback((on: boolean) => write(EDGE_WHOLE_KEY, on ? "1" : "0"), []);
  return useMemo(() => (own ? { view: chosen ?? own, set, ...(kind === "lse" ? { whole, setWhole } : {}) } : null), [own, chosen, set, kind, whole, setWhole]);
}
