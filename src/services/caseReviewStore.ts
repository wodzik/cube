/**
 * When each practised weak case comes back (logic/caseReview), per case list.
 * localStorage only. PURE FUNCTIONS — no React hooks.
 */

import type { CaseReview } from "../logic/caseReview";
import type { AlgGroup } from "../types/algorithm";

const KEY = "nact_case_reviews";

type Reviews = Record<string, CaseReview>;
/** List key (`oll`, `f2l/front-right`) → case name → review. */
type Stored = Record<string, Reviews>;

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
    console.error("Case reviews not saved", err); // storage full: the drill goes on
  }
}

export function caseReviews(group: AlgGroup, subgroup?: string | null): Reviews {
  return read()[listKey(group, subgroup)] ?? {};
}

export function saveCaseReview(group: AlgGroup, subgroup: string | null | undefined, caseName: string, review: CaseReview): void {
  const all = read();
  const key = listKey(group, subgroup);
  write({ ...all, [key]: { ...all[key], [caseName]: review } });
}

/** A deleted case's review: a new case of the same name starts anew. */
export function deleteCaseReview(group: AlgGroup, subgroup: string | null | undefined, caseName: string): void {
  const all = read();
  const key = listKey(group, subgroup);
  if (!all[key]?.[caseName]) return;
  const { [caseName]: _gone, ...rest } = all[key];
  write({ ...all, [key]: rest });
}

/** One folder's reviews, or a whole group's (its folders' too) — with its other progress (reset, deleted). */
export function clearCaseReviews(group: AlgGroup, subgroup?: string): void {
  const all = read();
  const gone = (key: string) => (subgroup ? key === listKey(group, subgroup) : key === group || key.startsWith(`${group}/`));
  if (Object.keys(all).some(gone)) write(Object.fromEntries(Object.entries(all).filter(([key]) => !gone(key))));
}
