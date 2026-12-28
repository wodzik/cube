import { describe, expect, it } from "bun:test";
import { stageTimingsOf } from "./handTimes";
import { decodeSolve } from "./shareLink";
import { solveCases } from "./solveCases";
import { caseUsesOf } from "./solveDetours";
import { healedStages, isStale } from "./solveStages";
import { METHOD_DETECTORS } from "./stageDetection/methodRegistry";
import { stepVerdicts } from "./stepTags";

// A shared solve: the third pair (F2L 7, 8 turns by its algorithm) took 32 turns, and the fourth went in with it.
const SOLVE =
  "AgLz7AEVAinDUCIJxRVDWciJmABYkgkINyY2Jjcmc0JZeHJjRnelt3d0V2Z0ZWRlJTR0V6RmtWZBVgdER1dWRmQAMQUsSSahAaMCBRAQDAwQCRAGDlYNCioXDwpsGBEhTDkuExNEGkcWLjooDA0QBgoIGy80GRIaBBQFDBgLEQwejgEjGglNI7wBGFwPEQ0PCDcIEQ4NFAMJBA4HQQEBCAoEjQECBwMCVAEBAdIBAQEANgEAALEBAQQWlgQBAQAbAQACdQEEJZsJAQEAMAEAAA";

describe("a step the next pair went in with", () => {
  const record = decodeSolve(SOLVE)!.record;
  // (As the solve's analysis reads it: a link carries no stages.)
  const boundaries = (isStale(record) ? healedStages(record).cfop : record.cfop) ?? [];
  const timings = stageTimingsOf(record, METHOD_DETECTORS.CFOP.stages, boundaries);
  const cases = solveCases(record, "CFOP", boundaries);
  const verdicts = stepVerdicts(record, boundaries, timings, cases);

  it("is still a detour where it took far more than its reference once for each pair", () => {
    const third = timings.find((t) => t.stage === "f2l-3")!;
    const fourth = timings.find((t) => t.stage === "f2l-4")!;
    expect([third.moveCount, fourth.moveCount, fourth.endMoveIndex === third.endMoveIndex]).toEqual([32, 0, true]);
    const v = verdicts["f2l-3"]!;
    expect(v.reference!.length).toBe(8);
    expect(v.moveTag).toBe("detour");
    // Over two pairs' worth of the reference, not one.
    expect(v.over).toBe(16);
  });

  it("the other steps as before: the first pair a detour, the second not", () => {
    expect([verdicts["f2l-1"]!.moveTag, verdicts["f2l-1"]!.over]).toEqual(["detour", 11]);
    expect(verdicts["f2l-2"]!.moveTag).toBeNull();
  });

  it("counts for To learn as a detour on its case", () => {
    expect(caseUsesOf(record).filter((u) => u.detour).map((u) => u.name)).toEqual(["F2L 24", "F2L 7"]);
  });
});
