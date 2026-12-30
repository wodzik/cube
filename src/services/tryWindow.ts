/**
 * Is an algorithm's window (components/AlgWindow) open on "Try"? It follows the
 * smart cube with a listener of its own, and every listener gets every move —
 * so a page with a drill under the window asks here and keeps quiet meanwhile.
 * The window says so itself: it can be opened from a card deep in the page,
 * with no way for the page to know.
 */

import { useSyncExternalStore } from "react";

let open = 0;
const watchers = new Set<() => void>();

/** The window is on "Try"; call the answer when it no longer is. */
export function tryWindowOpened(): () => void {
  open++;
  for (const w of watchers) w();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    open--;
    for (const w of watchers) w();
  };
}

/** Right now — for a move listener, which can run before the page has drawn again. */
export const tryWindowIsOpen = (): boolean => open > 0;

function subscribe(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

export function useTryWindowOpen(): boolean {
  return useSyncExternalStore(subscribe, tryWindowIsOpen);
}
