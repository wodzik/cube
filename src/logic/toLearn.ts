/**
 * To learn (GLOSSARY): the cases of a list the user doesn't do by an
 * algorithm yet — gathered from the detours of their solves, or put there by
 * hand — and when a case leaves it again. PURE FUNCTIONS.
 *
 * A case goes on by itself with DETOURS detours in its last USES uses in
 * solves. It leaves after CLEAN uses in a row without one, after PASSES
 * drill attempts in a row from memory, or by hand; what was counted before is
 * then forgotten: only later detours bring it back.
 */

import { PASSES } from "./caseReview";

export interface LearnEntry {
  /** The case's latest uses in solves, oldest first: was it a detour? At most USES. */
  recent: boolean[];
  /** On the list. */
  on?: true;
  /** On the list: drill attempts from memory in a row. */
  streak?: number;
}

export const DETOURS = 3;
export const USES = 5;
export const CLEAN = 3;

const detours = (e: LearnEntry) => e.recent.filter(Boolean).length;

/** How many detours the case has in the uses that count (for "2 of 3"). */
export const detourCount = (e: LearnEntry | undefined): number => (e ? detours(e) : 0);

export interface UseStep {
  /** Undefined: nothing left to keep. */
  entry: LearnEntry | undefined;
  /** It went on the list by this use. */
  added: boolean;
  /** It left the list by this use. */
  left: boolean;
}

/** A use of the case in a solve. */
export function noteUse(before: LearnEntry | undefined, detour: boolean): UseStep {
  const recent = [...(before?.recent ?? []), detour].slice(-USES);
  if (before?.on) {
    const left = recent.length >= CLEAN && recent.slice(-CLEAN).every((d) => !d);
    return { entry: left ? undefined : { ...before, recent }, added: false, left };
  }
  // Uses without a detour say nothing until there is one.
  if (!recent.some(Boolean)) return { entry: undefined, added: false, left: false };
  const added = recent.filter(Boolean).length >= DETOURS;
  return { entry: added ? { recent, on: true } : { recent }, added, left: false };
}

/** Put on the list by hand: the uses before say nothing of when it leaves (a use without a detour counts from here). */
export const putOn = (before: LearnEntry | undefined): LearnEntry => (before?.on ? before : { recent: [], on: true });

export interface PassStep {
  /** Undefined: it left the list. */
  entry: LearnEntry | undefined;
  streak: number;
  finished: boolean;
}

/** A drill attempt at a case on the list; `pass`: from memory (the moves not shown) and without a slip. */
export function noteAttempt(before: LearnEntry, pass: boolean): PassStep {
  const streak = pass ? (before.streak ?? 0) + 1 : 0;
  if (streak >= PASSES) return { entry: undefined, streak, finished: true };
  return { entry: { ...before, streak }, streak, finished: false };
}
