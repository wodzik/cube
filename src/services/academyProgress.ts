/**
 * The first solve's progress (logic/academyPath), kept in this browser.
 * Unlike Academy attempt times, which are for the session only.
 */

import { useSyncExternalStore } from "react";
import { type AcademyProgress, NO_PROGRESS, withDone, withPass } from "../logic/academyPath";

const KEY = "nact_academy_path";

function read(): AcademyProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AcademyProgress> | null;
    if (!raw || !Array.isArray(raw.done) || typeof raw.passes !== "object" || raw.passes === null) return NO_PROGRESS;
    return { done: raw.done.filter((d): d is string => typeof d === "string"), passes: Object.fromEntries(Object.entries(raw.passes).filter(([, n]) => typeof n === "number")) };
  } catch {
    return NO_PROGRESS;
  }
}

let current: AcademyProgress | null = null;
const listeners = new Set<() => void>();

export const academyProgress = (): AcademyProgress => (current ??= read());

function write(next: AcademyProgress): void {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or off: it still counts until the page is closed.
  }
  for (const listener of listeners) listener();
}

export const markPathDone = (id: string, done = true): void => write(withDone(academyProgress(), id, done));
export const addPathPass = (id: string): void => write(withPass(academyProgress(), id));

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useAcademyProgress = (): AcademyProgress => useSyncExternalStore(subscribe, academyProgress);
