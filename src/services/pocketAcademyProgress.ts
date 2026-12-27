/**
 * The 2x2's first solve: the stages done, kept in this browser — apart from
 * the 3x3's (services/academyProgress), a puzzle's progress being its own.
 */

import { useSyncExternalStore } from "react";
import { type AcademyProgress, NO_PROGRESS, withDone } from "../logic/academyPath";

const KEY = "nact_academy_path_2x2";

function read(): AcademyProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AcademyProgress> | null;
    if (!raw || !Array.isArray(raw.done)) return NO_PROGRESS;
    return { done: [...new Set(raw.done.filter((d): d is string => typeof d === "string"))] };
  } catch {
    return NO_PROGRESS;
  }
}

let current: AcademyProgress | null = null;
const listeners = new Set<() => void>();

export const pocketAcademyProgress = (): AcademyProgress => (current ??= read());

export function markPocketStageDone(id: string, done = true): void {
  current = withDone(pocketAcademyProgress(), id, done);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage full or off: it still counts until the page is closed.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePocketAcademyProgress = (): AcademyProgress => useSyncExternalStore(subscribe, pocketAcademyProgress);
