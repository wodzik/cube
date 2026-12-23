/**
 * What you decided about cases' default algorithms: when you last chose one
 * yourself (how you did the case before that doesn't argue against it), and
 * the used algorithms you turned down ("Keep mine"). Per case list.
 * localStorage only. PURE FUNCTIONS — no React hooks.
 */

import type { AlgGroup } from "../types/algorithm";

const KEY = "nact_default_choices";

export interface DefaultChoices {
  /** When the default was chosen by hand (epoch ms). */
  chosenAt?: number;
  /** Turned down for good, by their turns (algorithmTurns). */
  kept?: string[];
  /** F2L: the default is one that was offered (its turns): used in this slot, or the mirror of one used in another. */
  accepted?: { turns: string; mirror?: true };
}
/** List key (`oll`, `f2l/front-right`) → case name → choices. */
type Stored = Record<string, Record<string, DefaultChoices>>;

const listKey = (group: AlgGroup, subgroup?: string | null) => (subgroup ? `${group}/${subgroup}` : group);

function read(): Stored {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Stored) : {};
  } catch {
    return {};
  }
}

function write(all: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (err) {
    console.error("Default choices not saved", err); // storage full
  }
}

export function defaultChoices(group: AlgGroup, subgroup?: string | null): Record<string, DefaultChoices> {
  return read()[listKey(group, subgroup)] ?? {};
}

function patch(group: AlgGroup, subgroup: string | null | undefined, caseName: string, change: (c: DefaultChoices) => DefaultChoices): void {
  const all = read();
  const key = listKey(group, subgroup);
  write({ ...all, [key]: { ...all[key], [caseName]: change(all[key]?.[caseName] ?? {}) } });
}

export function noteDefaultChosen(group: AlgGroup, subgroup: string | null | undefined, caseName: string, at = Date.now()): void {
  patch(group, subgroup, caseName, ({ accepted: _before, ...c }) => ({ ...c, chosenAt: at }));
}

export function keepDefault(group: AlgGroup, subgroup: string | null | undefined, caseName: string, turns: string): void {
  patch(group, subgroup, caseName, (c) => ({ ...c, kept: [...new Set([...(c.kept ?? []), turns])] }));
}

export function noteAccepted(group: AlgGroup, subgroup: string | null | undefined, caseName: string, accepted: NonNullable<DefaultChoices["accepted"]>): void {
  patch(group, subgroup, caseName, (c) => ({ ...c, accepted }));
}

/** One case's (deleted), one folder's, or a whole group's with its folders'. */
export function forgetDefaultChoices(group: AlgGroup, subgroup?: string | null, caseName?: string): void {
  const all = read();
  const key = listKey(group, subgroup);
  if (caseName !== undefined) {
    if (!all[key]?.[caseName]) return;
    const { [caseName]: _gone, ...rest } = all[key];
    return write({ ...all, [key]: rest });
  }
  const gone = (k: string) => (subgroup ? k === key : k === group || k.startsWith(`${group}/`));
  if (Object.keys(all).some(gone)) write(Object.fromEntries(Object.entries(all).filter(([k]) => !gone(k))));
}
