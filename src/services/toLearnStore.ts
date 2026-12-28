/**
 * To learn (GLOSSARY, logic/toLearn), per case list: which cases are on it and
 * what was counted towards it. localStorage only. PURE FUNCTIONS — no React
 * hooks.
 *
 * Uses are counted as solves are kept, and the solves from before this was
 * built once, in the background (services/toLearnSolves). A deleted solve
 * stays counted. Nothing here reads a solve or a case list: the algorithm
 * registry clears its lists through this file.
 */

import type { CaseUse } from "../logic/solveDetours";
import { type LearnEntry, detourCount, noteAttempt, noteUse, putOn } from "../logic/toLearn";
import type { CaseKind } from "../logic/solveCases";

const KEY = "nact_to_learn";
const NOTE_KEY = "nact_detour_note";
const EVENT = "nact-to-learn";

type Entries = Record<string, LearnEntry>;
interface Stored {
  /** The solves from before are counted. */
  counted?: true;
  /** A 2x2's solves from before are counted (or were with the others). */
  pocketCounted?: true;
  /** Those still to count: ended before `before`; `upTo`: among the first so many of all the solves ended before it, oldest first (the rest were counted with the others). */
  pocket?: { before: number; upTo?: number };
  /** Counting them: the solves ended before `before`, `done` of them so far. */
  earlier?: { before: number; done: number };
  /** List key (`oll`, `f2l/front-right`) → case name → entry. */
  lists: Record<string, Entries>;
}

const listKey = (group: string, subgroup?: string | null) => (subgroup ? `${group}/${subgroup}` : group);

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** What is stored, with anything that isn't an entry left out (a file edited by hand, an older shape). */
function read(): Stored {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (isRecord(v) && isRecord(v.lists)) {
      const lists: Stored["lists"] = {};
      for (const [key, list] of Object.entries(v.lists)) {
        if (!isRecord(list)) continue;
        const entries: Entries = {};
        for (const [name, e] of Object.entries(list)) {
          if (!isRecord(e) || !Array.isArray(e.recent)) continue;
          entries[name] = { recent: e.recent.map(Boolean), ...(e.on ? { on: true } : {}), ...(typeof e.streak === "number" ? { streak: e.streak } : {}) };
        }
        if (Object.keys(entries).length) lists[key] = entries;
      }
      const earlier = isRecord(v.earlier) && typeof v.earlier.before === "number" && typeof v.earlier.done === "number" ? { before: v.earlier.before, done: v.earlier.done } : undefined;
      const pocket = isRecord(v.pocket) && typeof v.pocket.before === "number" ? { before: v.pocket.before, ...(typeof v.pocket.upTo === "number" ? { upTo: v.pocket.upTo } : {}) } : undefined;
      return { lists, ...(v.counted ? { counted: true } : {}), ...(v.pocketCounted ? { pocketCounted: true } : {}), ...(pocket ? { pocket } : {}), ...(earlier ? { earlier } : {}) };
    }
  } catch {
    // unreadable: as none
  }
  return { lists: {} };
}

/** Kept; the listeners hear of it only when what's on a list (or a row on it) changed. */
function write(all: Stored): void {
  let heard = true;
  try {
    const next = JSON.stringify(all);
    const before = localStorage.getItem(KEY);
    if (next === before) return;
    heard = shown(all) !== shown(read());
    localStorage.setItem(KEY, next);
  } catch (err) {
    console.error("To learn not saved", err); // storage full: the app goes on
  }
  if (heard && typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** What a page shows of it: the cases on each list and their rows. */
const shown = (all: Stored) =>
  JSON.stringify(
    Object.entries(all.lists)
      .flatMap(([key, list]) => Object.entries(list).flatMap(([name, e]) => (e.on ? [`${key}\n${name}\n${e.streak ?? 0}`] : [])))
      // (Whatever order they're stored in: a list written to moves to the end.)
      .sort(),
  );

function set(all: Stored, key: string, name: string, entry: LearnEntry | undefined): Stored {
  const { [name]: _before, ...rest } = all.lists[key] ?? {};
  const list = entry ? { ...rest, [name]: entry } : rest;
  const { [key]: _list, ...lists } = all.lists;
  return { ...all, lists: Object.keys(list).length ? { ...lists, [key]: list } : lists };
}

/** The cases of a list that are on To learn → drill attempts from memory in a row. */
export function toLearn(group: string, subgroup?: string | null): Record<string, number> {
  const list = read().lists[listKey(group, subgroup)] ?? {};
  // (No prototype: a case may be named "constructor".)
  return Object.assign(Object.create(null) as Record<string, number>, Object.fromEntries(Object.entries(list).flatMap(([name, e]) => (e.on ? [[name, e.streak ?? 0]] : []))));
}

export function isToLearn(group: string, subgroup: string | null | undefined, name: string): boolean {
  return !!read().lists[listKey(group, subgroup)]?.[name]?.on;
}

/** By hand. */
export function setToLearn(group: string, subgroup: string | null | undefined, name: string, on: boolean): void {
  const all = read();
  const key = listKey(group, subgroup);
  const before = all.lists[key]?.[name];
  if (!!before?.on === on) return;
  write(set(all, key, name, on ? putOn(before) : undefined));
}

/** A drill attempt at a case on the list; null: it isn't on it. */
export function noteLearnAttempt(group: string, subgroup: string | null | undefined, name: string, pass: boolean): { streak: number; finished: boolean } | null {
  const all = read();
  const key = listKey(group, subgroup);
  const before = all.lists[key]?.[name];
  if (!before?.on) return null;
  const step = noteAttempt(before, pass);
  write(set(all, key, name, step.entry));
  return { streak: step.streak, finished: step.finished };
}

/** A deleted case: a new one of the same name starts anew. */
export function deleteLearnCase(group: string, subgroup: string | null | undefined, name: string): void {
  const all = read();
  const key = listKey(group, subgroup);
  if (all.lists[key]?.[name]) write(set(all, key, name, undefined));
}

/** One folder's, or a whole group's (its folders' too) — with its other progress (reset, deleted). */
export function clearToLearn(group: string, subgroup?: string): void {
  const all = read();
  const gone = (key: string) => (subgroup ? key === listKey(group, subgroup) : key === group || key.startsWith(`${group}/`));
  if (Object.keys(all.lists).some(gone)) write({ ...all, lists: Object.fromEntries(Object.entries(all.lists).filter(([key]) => !gone(key))) });
}

// ─── from solves ───

/** A detour worth a word after a solve: the case isn't on the list yet (`added`: it went on by this one). */
export interface DetourNote {
  kind?: CaseKind;
  /** A 2x2's case as it's called. */
  title?: string;
  group: string;
  subgroup?: string;
  name: string;
  added: boolean;
  /** Detours counted so far. */
  detours: number;
}

function count(all: Stored, uses: readonly CaseUse[]): { all: Stored; notes: DetourNote[] } {
  const notes: DetourNote[] = [];
  for (const use of uses) {
    const key = listKey(use.group, use.subgroup);
    const before = all.lists[key]?.[use.name];
    const step = noteUse(before, use.detour);
    all = set(all, key, use.name, step.entry);
    // (The same case twice in one solve — two pairs — is one note: the later one's.)
    const again = notes.findIndex((n) => n.group === use.group && n.subgroup === use.subgroup && n.name === use.name);
    if (again >= 0 && use.detour && !before?.on) notes.splice(again, 1);
    if (use.detour && !before?.on) notes.push({ ...(use.kind ? { kind: use.kind } : {}), ...(use.title ? { title: use.title } : {}), group: use.group, ...(use.subgroup ? { subgroup: use.subgroup } : {}), name: use.name, added: step.added, detours: detourCount(step.entry) });
  }
  return { all, notes };
}

/** A solve's uses counted; returns its detours on cases not on the list before. */
export function noteUses(uses: readonly CaseUse[]): DetourNote[] {
  const { all, notes } = count(read(), uses);
  write(all);
  return notes;
}

/**
 * The solves from before this was built are counted once (toLearnSolves):
 * those ended before `before`, `done` of them so far — null: all of them are.
 * `before` is set by the first call and kept: `now` then.
 */
export function earlierSolves(now: number): { before: number; done: number } | null {
  const all = read();
  // Counted (or begun) before a 2x2's solves were read: which of its solves that leaves — said once, here, before any is counted.
  if ((all.counted || all.earlier) && !all.pocketCounted && !all.pocket) write({ ...all, pocket: all.earlier ? { before: all.earlier.before, upTo: all.earlier.done } : { before: now } });
  if (all.counted) return null;
  if (all.earlier) return all.earlier;
  const earlier = { before: now, done: 0 };
  // (Begun now: a 2x2's solves are among them.)
  write({ ...all, earlier, pocketCounted: true });
  return earlier;
}

/** Some more of them counted (each one's uses), and where that got to; `last`: that was all. */
export function noteEarlierUses(solves: readonly (readonly CaseUse[])[], progress: { before: number; done: number }, last: boolean): void {
  let all = read();
  // Another tab got there first (or it's all done): these are counted.
  if (all.counted || (solves.length > 0 && (all.earlier?.done ?? 0) + solves.length !== progress.done)) return;
  for (const uses of solves) all = count(all, uses).all;
  const { earlier: _was, ...rest } = all;
  write(last ? { ...rest, counted: true } : { ...rest, earlier: progress });
}

/** A 2x2's solves from before it had a To learn that are still to be counted (`earlierSolves` says which), once the others are; null: none. */
export const pocketSolvesToCount = (): { before: number; upTo?: number } | null => {
  const all = read();
  return all.counted && !all.pocketCounted ? (all.pocket ?? null) : null;
};

/** Those counted (each one's uses, oldest first), once. */
export function notePocketUses(solves: readonly (readonly CaseUse[])[]): void {
  let all = read();
  if (!all.counted || all.pocketCounted) return; // another tab got there first
  for (const uses of solves) all = count(all, uses).all;
  const { pocket: _was, ...rest } = all;
  write({ ...rest, pocketCounted: true });
}

// ─── the note after a solve ───

/** Settings: a word after a solve on a detour (on unless turned off). */
export function detourNoteOn(): boolean {
  try {
    return localStorage.getItem(NOTE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setDetourNote(on: boolean): void {
  try {
    localStorage.setItem(NOTE_KEY, on ? "on" : "off");
  } catch {
    // not kept
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function onToLearnChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  // Another tab's change.
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}
