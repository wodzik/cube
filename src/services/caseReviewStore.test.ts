import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import type { CaseReview } from "../logic/caseReview";
import { resetBuiltInGroup } from "./algGroupRegistry";
import { caseReviews, clearCaseReviews, saveCaseReview } from "./caseReviewStore";

const review: CaseReview = { streak: 1, misses: 0, step: 0, due: "2026-12-23", since: "2026-12-22" };

describe("caseReviewStore", () => {
  beforeEach(() => localStorage.clear());

  it("keeps each list apart", () => {
    saveCaseReview("pll", null, "T", review);
    saveCaseReview("f2l", "front-right", "F2L 1", review);
    expect(caseReviews("pll")).toEqual({ T: review });
    expect(caseReviews("f2l", "front-right")).toEqual({ "F2L 1": review });
    expect(caseReviews("f2l", "front-left")).toEqual({});
  });

  it("clears a folder, or a group with its folders", () => {
    for (const sub of ["a", "b"]) saveCaseReview("mine", sub, "x", review);
    saveCaseReview("mine-2", null, "x", review);
    clearCaseReviews("mine", "a");
    expect([caseReviews("mine", "a"), caseReviews("mine", "b")]).toEqual([{}, { x: review }]);
    clearCaseReviews("mine");
    expect([caseReviews("mine", "b"), caseReviews("mine-2")]).toEqual([{}, { x: review }]);
  });

  it("goes with a built-in group's reset", () => {
    saveCaseReview("pll", null, "T", review);
    resetBuiltInGroup("pll");
    expect(caseReviews("pll")).toEqual({});
  });

  it("unreadable storage reads as none", () => {
    localStorage.setItem("nact_case_reviews", "{oops");
    expect(caseReviews("pll")).toEqual({});
  });
});
