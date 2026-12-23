/**
 * A skin's images (a logo) and piece models load after the cube is first
 * drawn. A live cube draws itself again then; a picture kept of it has to be
 * made again — this says when: a number that goes up each time loading ends.
 */

import { useSyncExternalStore } from "react";
import { DefaultLoadingManager } from "three";

let loads = 0;
const listeners = new Set<() => void>();

// (A tick later: a renderer rebuilds with a model just after it's loaded.)
DefaultLoadingManager.onLoad = () => {
  setTimeout(() => {
    loads++;
    for (const listener of listeners) listener();
  });
};

export function onSkinAssets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSkinAssets = (): number => useSyncExternalStore(onSkinAssets, () => loads);
