/**
 * The first solve's progress (logic/academyPath), kept in this browser.
 * Unlike Academy attempt times, which are for the session only.
 */

import { useSyncExternalStore } from "react";
import { type AcademyProgress, NO_PROGRESS, withDone } from "../logic/academyPath";

const KEY = "nact_academy_path";

function read(): AcademyProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AcademyProgress> | null;
    if (!raw || !Array.isArray(raw.done)) return NO_PROGRESS;
    const done = raw.done.filter((d): d is string => typeof d === "string");
    // Before the last layer's stages were done on a case: an algorithm ticked off, or drilled three times.
    const drilled = Object.entries((raw as { passes?: Record<string, unknown> }).passes ?? {}).flatMap(([id, n]) => (typeof n === "number" && n >= 3 ? [id] : []));
    return { done: [...new Set([...done, ...drilled].map((id) => EARLIER_IDS[id] ?? id))] };
  } catch {
    return NO_PROGRESS;
  }
}

const EARLIER_IDS: Record<string, string> = { "co/sun": "corners-up", "eo/oll28": "edges-up", "cp/a-plus-b": "corners-home", "epll/ua": "edges-home" };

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

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useAcademyProgress = (): AcademyProgress => useSyncExternalStore(subscribe, academyProgress);
