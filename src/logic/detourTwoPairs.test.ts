import { describe, expect, it } from "bun:test";
import { stageTimingsOf } from "./handTimes";
import { decodeSolve } from "./shareLink";
import { solveCases } from "./solveCases";
import { caseUsesOf } from "./solveDetours";
import { healedStages, isStale } from "./solveStages";
import { METHOD_DETECTORS } from "./stageDetection/methodRegistry";
import { applyMoves, checks, parseAlg, view } from "@wodzik/cubecore/core";
import { stageSolver } from "@wodzik/cubecore/solve";
import { PAIR_WORTH, solverRequests, stepVerdicts, withTakenKey } from "./stepTags";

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

describe("the shortest way through a step and the pairs that went in with it", () => {
  const read = (payload: string) => {
    const record = decodeSolve(payload)!.record;
    const boundaries = (isStale(record) ? healedStages(record).cfop : record.cfop) ?? [];
    const timings = stageTimingsOf(record, METHOD_DETECTORS.CFOP.stages, boundaries);
    const cases = solveCases(record, "CFOP", boundaries);
    const requests = solverRequests(record, boundaries, timings, cases);
    const solved = Object.fromEntries(Object.entries(requests).map(([k, r]) => [k, stageSolver(r.stage).solve(r.state, { frame: r.frame })[0]]));
    return { record, requests, solved, verdicts: stepVerdicts(record, boundaries, timings, cases, solved) };
  };

  it("an XCross: asked of the solver, it does the cross and that pair, and is on the verdict beside the cross alone", () => {
    const { requests, solved, verdicts } = read(XCROSS);
    const r = requests[withTakenKey("cross")]!;
    // After the steps' own references: those aren't to wait for it.
    expect(Object.keys(requests).at(-1)).toBe("cross+taken");
    expect(Object.keys(requests)).toContain("cross");
    const both = solved[withTakenKey("cross")]!;
    const end = view(applyMoves(r.state, both), r.frame);
    expect(checks.crossSolved(end)).toBe(true);
    expect(checks.solvedPairs(end)).toContain("FR");
    const v = verdicts.cross!;
    expect(v.withTaken!.length).toBe(both.length);
    // As the verdict writes it (in the step's hold) it does the same.
    const held = applyMoves(view(r.state, v.withTaken!.hold), v.withTaken!.moves);
    expect([checks.crossSolved(held), checks.solvedPairs(held).length]).toEqual([true, 1]);
    // No shorter than the cross alone, no longer than what was done.
    expect(both.length).toBeGreaterThanOrEqual(v.reference!.length);
    expect(both.length).toBeLessThanOrEqual(v.count);
    expect([v.reference!.length, both.length, v.count]).toEqual([solved.cross!.length, 8, 12]);
  });

  it("a pair the next went in with: both pairs, the ones in before kept", () => {
    const { requests, solved, verdicts } = read(SOLVE);
    const r = requests[withTakenKey("f2l-3")]!;
    const both = solved[withTakenKey("f2l-3")]!;
    const end = view(applyMoves(r.state, both), r.frame);
    expect(checks.crossSolved(end)).toBe(true);
    expect(checks.solvedPairs(end)).toHaveLength(4);
    expect(verdicts["f2l-3"]!.withTaken!.length).toBe(both.length);
    expect(both.length).toBeLessThan(32);
    // Steps nothing went in with ask nothing more.
    expect(Object.keys(requests).filter((k) => k.endsWith("+taken"))).toEqual(["f2l-3+taken"]);
    expect(verdicts["f2l-1"]!.withTaken).toBeUndefined();
  });

  // A shared solve: the pair was in from the scramble and stayed through a 14-turn cross.
  const KEPT =
    "AgKIxwEVKpJmmCJxhCicQiAWlABKhoZ3ZYaXY6YzJ3eRhnB5eHl4R3d1ZGVWIiordERWVkdHdFBGcQAsJEyjARlINyIRDxHbASgHLy5kIw8-RTQfEjUahgEbEgwYDgwNXRUtDQ0PDAkNEXoHIQoIEQ0RCBJ4KwwTGAMKDg0NEQcLCBYKCQ8uAQEICAyUBQEEAXgBBANeAQAClQEBARSEBgEDC4gCAQAGkwEBAgAwAQAA";
  it("a pair that was in already and stayed: the cross that keeps it", () => {
    const { requests, solved, verdicts } = read(KEPT);
    const r = requests[withTakenKey("cross")]!;
    const start = view(r.state, r.frame);
    expect(checks.solvedPairs(start)).toEqual(["FR"]);
    const both = solved[withTakenKey("cross")]!;
    const end = view(applyMoves(r.state, both), r.frame);
    expect([checks.crossSolved(end), checks.solvedPairs(end).includes("FR")]).toEqual([true, true]);
    const v = verdicts.cross!;
    expect([v.count, v.taken, v.moveTag]).toEqual([14, 1, null]);
    expect(v.withTaken!.length).toBeGreaterThanOrEqual(v.reference!.length);
    expect(v.withTaken!.length).toBeLessThan(14);
  });
});

// A shared solve: the cross and the first pair in 7 turns (the shortest there is), over 5.7 s — slow turning for the solve.
const SLOW_XCROSS =
  "AgKSjwEV7CkGhXvsBBdFAbGgogA9U6mBYHhpeWg2JzcmaJZmeEmGl2U2t2JzoyI3JzYmBwAZOGp1LeEBWhkQFQYPDgyrAQciGhAUFgQUQg8ICxIHDxgUcxYSCw4aNgcTDh0dDhMIEQQLBQgODAQMGgoFHAEBAAsDXAEAADABAAGKAQEBAtsBAQQBggEBAwjzAQEBAEEBABL-AgEBACkBAANUAQYDTQEHAA";

describe("a brilliant step turned slowly", () => {
  const record = decodeSolve(SLOW_XCROSS)!.record;
  const boundaries = (isStale(record) ? healedStages(record).cfop : record.cfop) ?? [];
  const timings = stageTimingsOf(record, METHOD_DETECTORS.CFOP.stages, boundaries);
  const cases = solveCases(record, "CFOP", boundaries);
  const cross = timings.find((t) => t.stage === "cross")!;
  const withCross = (length: number) => stepVerdicts(record, boundaries, timings, cases, { cross: parseAlg(Array(length).fill("R").join(" ")) }).cross!;

  it("is no stumble", () => {
    // Under half the solve's turning speed.
    expect(cross.moveCount / (cross.totalMs / 1000)).toBeLessThan(0.5 * record.tps);
    expect([withCross(6).moveTag, withCross(6).timeTags]).toEqual(["brilliant", []]);
  });
  it("the same turning on a step that isn't brilliant still is one", () => {
    // (No reference yet: no move tag.)
    const waiting = stepVerdicts(record, boundaries, timings, cases).cross!;
    expect([waiting.moveTag, waiting.timeTags]).toEqual([null, ["stumble"]]);
  });
});
