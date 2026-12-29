/**
 * Recognition on a 2x2 (GLOSSARY): naming a case of an algorithm set from a
 * picture, nothing turned. A mode per set — Ortega OLL, Ortega PBL, CLL, EG-1,
 * EG-2, LEG-1, TCLL+, TCLL−, LS-1 to LS-9. A case is named among the selected ones of its shape (CLL and EG: the
 * top's — Sune, Pi, L…; the Ortega sets are one shape each), and among at
 * least two.
 *
 * The case shown is the one its default algorithm solves, as it is recognised
 * (bottom colour down — logic/versusPocketCases' pocketCaseState), from a
 * random side and with a random turn of the top. No 2x2 case recognition is
 * needed for it (ADR 15): the page shows a case it knows.
 */

import { POCKET_SETS, type PocketSet, isAngleSet, isPocketSet, pocketSetLabel } from "./pocketSets";
import { type State, applyMoves, isPocketSolved } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import { pocketCaseState } from "./versusPocketCases";

/** What can be quizzed: every one of a 2x2's sets (logic/pocketSets) — but Ortega by angle: a case is shown from a random side here, and those are the standard sets' cases from each. */
export const POCKET_RECOG_MODES = POCKET_SETS.filter((s) => !isAngleSet(s.id));
export type PocketRecogMode = PocketSet;
export const isPocketRecogMode = (v: unknown): v is PocketRecogMode => isPocketSet(v) && !isAngleSet(v);
export const pocketRecogLabel = pocketSetLabel;

/** A case that can be asked: its name, its shape and the algorithm that says what it is. */
export interface PocketRecogEntry {
  id: string;
  group: string;
  alg: string;
}

/** The Ortega sets are told as a whole; CLL and EG by the top's shape — a case's name without its number ("AS 3" → "AS"). */
const groupOf = (mode: PocketRecogMode, name: string): string => (mode === "2x2-ortega-oll" || mode === "2x2-ortega-pbl" ? pocketRecogLabel(mode) : name.replace(/\s*\d+$/, ""));

const TURNS = ["", "U", "U2", "U'"] as const;
const SIDES = ["", "y", "y2", "y'"] as const;

/** The case an algorithm is for (null: it doesn't parse, or does nothing). */
function caseOf(alg: string): State | null {
  if (!alg.trim()) return null;
  const state = pocketCaseState(alg, "");
  return isPocketSolved(state) ? null : state;
}

/** Whether `alg` solves the case — from some side, with some turn of the top before and after. */
function solvesCase(kase: State, alg: string): boolean {
  try {
    return SIDES.some((y) => TURNS.some((pre) => TURNS.some((post) => isPocketSolved(applyMoves(kase, `${y} ${pre} ${alg} ${post}`)))));
  } catch {
    return false;
  }
}

/**
 * The algorithm that says what a case is: the user's default one, unless it is
 * their own and mistyped — not parsing, or solving another case than the
 * bundled algorithm's — then the bundled one. null: the case can't be shown.
 */
export function pocketRecogAlg(variants: readonly { alg: string; isDefault?: boolean; builtIn?: boolean }[]): string | null {
  const own = (variants.find((v) => v.isDefault) ?? variants[0])?.alg.trim() ?? "";
  const bundled = variants.find((v) => v.builtIn && caseOf(v.alg))?.alg.trim();
  if (bundled === undefined) return caseOf(own) ? own : null;
  return caseOf(own) && solvesCase(caseOf(bundled)!, own) ? own : bundled;
}

/** Every case a mode can show: the set's shown cases that have an algorithm. */
export function pocketRecogCases(mode: PocketRecogMode): PocketRecogEntry[] {
  return caseList(mode)
    .cases()
    .flatMap((c) => {
      const alg = c.hidden ? null : pocketRecogAlg(c.algList);
      return alg ? [{ id: c.name, group: groupOf(mode, c.name), alg }] : [];
    });
}

/** The selected cases (null: all), in the set's order. */
export const pocketRecogPool = (cases: readonly PocketRecogEntry[], selected: readonly string[] | null): PocketRecogEntry[] =>
  selected === null ? [...cases] : cases.filter((c) => selected.includes(c.id));

/** What a case is told from: the pool's cases of its shape (itself included). */
export function pocketRecogChoices(caseId: string, pool: readonly PocketRecogEntry[]): string[] {
  const group = pool.find((c) => c.id === caseId)?.group;
  return group === undefined ? [] : pool.filter((c) => c.group === group).map((c) => c.id);
}

/** The pool's cases that can be asked: those with another of their shape to tell them from. */
export const pocketRecogPlayable = (pool: readonly PocketRecogEntry[]): PocketRecogEntry[] => pool.filter((c) => pocketRecogChoices(c.id, pool).length >= 2);

/** The cases by shape, for the selection list. */
export function pocketRecogGroups(cases: readonly PocketRecogEntry[]): { group: string; ids: string[] }[] {
  const groups: { group: string; ids: string[] }[] = [];
  for (const c of cases) {
    const g = groups.find((x) => x.group === c.group);
    if (g) g.ids.push(c.id);
    else groups.push({ group: c.group, ids: [c.id] });
  }
  return groups;
}

export interface PocketRecogCase {
  caseId: string;
  /** The cube as shown. */
  state: State;
  /** What may be answered, in button order. */
  choices: readonly string[];
}

/** A random playable case of the pool, from a random side, the top turned at random. */
export function drawPocketRecogCase(pool: readonly PocketRecogEntry[], rand: () => number = Math.random): PocketRecogCase | null {
  const playable = pocketRecogPlayable(pool);
  if (!playable.length) return null;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const kase = pick(playable);
  return { caseId: kase.id, state: applyMoves(pocketCaseState(kase.alg, pick(TURNS)), pick(SIDES)), choices: pocketRecogChoices(kase.id, pool) };
}

/** A case's answer picture: as its algorithm starts. */
export const pocketRecogPicture = (entry: PocketRecogEntry): State => pocketCaseState(entry.alg, "");
