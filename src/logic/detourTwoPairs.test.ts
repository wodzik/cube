import { describe, expect, it } from "bun:test";
import { stageTimingsOf } from "./handTimes";
import { decodeSolve } from "./shareLink";
import { solveCases } from "./solveCases";
import { caseUsesOf } from "./solveDetours";
import { healedStages, isStale } from "./solveStages";
import { METHOD_DETECTORS } from "./stageDetection/methodRegistry";
import { parseAlg } from "@wodzik/cubecore/core";
import { PAIR_WORTH, stepVerdicts } from "./stepTags";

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
    // Over the reference shown beside it.
    expect(v.over).toBe(24);
    expect(v.taken).toBe(1);
    expect(verdicts["f2l-1"]!.taken).toBeUndefined();
  });

  it("the other steps as before: the first pair a detour, the second not", () => {
    expect([verdicts["f2l-1"]!.moveTag, verdicts["f2l-1"]!.over]).toEqual(["detour", 11]);
    expect(verdicts["f2l-2"]!.moveTag).toBeNull();
  });

  it("counts for To learn as a detour on its case", () => {
    expect(caseUsesOf(record).filter((u) => u.detour).map((u) => u.name)).toEqual(["F2L 24", "F2L 7"]);
  });
});

// A shared solve: the cross took 12 turns and the first pair went in with it (an XCross); the cross alone takes 5–7.
const XCROSS =
  "AgLkqAET5qkTRQsDMVBUBCghRpZVpqezpmFWRldkZGV1dGhphpqXhqtic7SGl2WjQyQ7RCJmAA5mCDorHAoY0AEKECSEAQksBhIhGgxmCREQXg4QDBIuEA9mCAoPEggPBQseeRsNDwkpBzUMEAoqPlMVEAwSEQkbIhQPBQ8GAQEIBwJzAQQXowcBAQEvAQAESwEEFKUEAQYFcgEHAn4BAAA";

describe("an XCross", () => {
  const record = decodeSolve(XCROSS)!.record;
  const boundaries = (isStale(record) ? healedStages(record).cfop : record.cfop) ?? [];
  const timings = stageTimingsOf(record, METHOD_DETECTORS.CFOP.stages, boundaries);
  const cases = solveCases(record, "CFOP", boundaries);
  const cross = timings.find((t) => t.stage === "cross")!;
  // The solver's cross, as long as asked for (what it is doesn't matter to the tag).
  const tagWith = (length: number) => stepVerdicts(record, boundaries, timings, cases, { cross: parseAlg(Array(length).fill("R").join(" ")) }).cross!;

  it("the pair went in with the cross", () => {
    const first = timings.find((t) => t.stage === "f2l-1")!;
    expect([cross.moveCount, first.moveCount, first.endMoveIndex === cross.endMoveIndex]).toEqual([12, 0, true]);
  });
  it("brilliant up to a pair's worth over the cross alone, nothing past it, a detour far past it", () => {
    expect(PAIR_WORTH).toBe(7);
    expect(tagWith(12).moveTag).toBe("brilliant");
    expect(tagWith(6).moveTag).toBe("brilliant");
    expect(tagWith(5).moveTag).toBe("brilliant");
    expect([tagWith(4).moveTag, tagWith(4).over]).toEqual([null, 0]);
    // A short reference doesn't make a detour of it: the pair is worth its usual 7 whatever the cross took.
    expect([tagWith(1).moveTag, tagWith(1).over]).toEqual([null, 0]);
  });
});
