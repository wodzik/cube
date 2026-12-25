/**
 * Where you were on a tab — the practice/attack group (and folder), the
 * Academy lesson and step — so leaving the tab and coming back (or reloading)
 * puts you back there instead of on the default. Pages unmount when you
 * switch tabs, so this can't live in component state.
 *
 * Everything read back is validated against what exists NOW: a group or
 * subgroup that was deleted since (or an Attack subgroup that is no longer
 * Attack-enabled) is ignored and the page falls back to its default.
 */

import { ACADEMY_LESSONS } from "../data/academy";
import { pathStage } from "../data/academyPath";
import { getGroupMeta, groupPuzzle, isAttackAvailable } from "./algGroupRegistry";
import type { Puzzle } from "../logic/puzzle";

export const PRACTICE_VIEW_KEY = "nact_last_view_practice";
/** The same, in 2x2 puzzle mode. */
export const PRACTICE_VIEW_KEY_2X2 = "nact_last_view_practice_2x2";
export const ATTACK_VIEW_KEY = "nact_last_view_attack";
/** The same, in 2x2 puzzle mode. */
export const ATTACK_VIEW_KEY_2X2 = "nact_last_view_attack_2x2";
export const ACADEMY_VIEW_KEY = "nact_last_view_academy";

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable/full — the view just won't be remembered.
  }
}

// ─── group + subgroup (Drill Algorithms, Time Attack) ───

export interface GroupView {
  group: string;
  /** The open folder, if the group has subgroups and one was open. */
  subgroup: string | null;
}

export function loadGroupView(key: string, options: { attackOnly?: boolean; puzzle?: Puzzle } = {}): GroupView | null {
  const raw = readJson(key) as { group?: unknown; subgroup?: unknown } | null;
  if (!raw || typeof raw.group !== "string") return null;
  const meta = getGroupMeta(raw.group);
  if (!meta || (options.attackOnly && !isAttackAvailable(meta))) return null;
  if (groupPuzzle(meta) !== (options.puzzle ?? "3x3")) return null;
  let subgroup: string | null = null;
  if (typeof raw.subgroup === "string" && meta.hasSubgroups) {
    const found = meta.subgroups?.find((s) => s.id === raw.subgroup);
    if (found && (!options.attackOnly || found.availableInAttack === true)) subgroup = found.id;
  }
  return { group: meta.id, subgroup };
}

export function saveGroupView(key: string, group: string, subgroup: string | null): void {
  writeJson(key, { group, subgroup });
}

// ─── Academy lesson + step ───

export interface AcademyView {
  lesson: string;
  step: string;
  /** The first solve's step that was open, when the page was left there and not at a drill. */
  stage?: string;
}

export function loadAcademyView(): AcademyView | null {
  const raw = readJson(ACADEMY_VIEW_KEY) as { lesson?: unknown; step?: unknown; stage?: unknown } | null;
  if (!raw || typeof raw.lesson !== "string" || typeof raw.step !== "string") return null;
  // "First two layers" was one lesson before each layer had its own.
  const lessonId = raw.lesson === "two-first-layers" ? (raw.step === "edges" ? "second-layer" : "first-layer") : raw.lesson;
  const lesson = ACADEMY_LESSONS.find((l) => l.id === lessonId);
  const step = lesson?.steps.find((s) => s.id === raw.step);
  if (!lesson || !step) return null;
  const stage = typeof raw.stage === "string" ? pathStage(raw.stage)?.id : undefined;
  return { lesson: lesson.id, step: step.id, ...(stage ? { stage } : {}) };
}

export function saveAcademyView(lesson: string, step: string, stage?: string): void {
  writeJson(ACADEMY_VIEW_KEY, { lesson, step, stage });
}
