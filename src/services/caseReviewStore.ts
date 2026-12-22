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

/** A group's reviews, its folders' too — with its other progress (reset). */
export function clearCaseReviews(group: AlgGroup): void {
  write(Object.fromEntries(Object.entries(read()).filter(([key]) => key !== group && !key.startsWith(`${group}/`))));
}
