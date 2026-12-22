import { describe, expect, it } from "bun:test";
import { type CaseRating, drillResults, goalFor, rateCases, turnsOf } from "./caseRating";
import { type CaseReview, INTERVALS, addDays, judgeAttempt, moreWeakCases, reviewAttempt, weakCasesFor, statusesAfter } from "./caseReview";
import { applyRecordAttempt } from "./caseMutations";
import { caseKeys, nextCase } from "./drillOrder";
import type { AlgorithmAttempt, AlgorithmCase } from "../types/algorithm";

const kase = (name: string, alg = "R U R' U'", times: AlgorithmAttempt[] = []) =>
  ({ name, category: "", algList: [{ id: name, name, alg, isDefault: true, times, learningStatus: "not-started" }] }) as unknown as AlgorithmCase;
const results = (executionMs: number, recognitionMs?: number, n = 3) => Array.from({ length: n }, (_, i) => ({ at: 1000 + i, executionMs, recognitionMs }));

describe("rateCases", () => {
  it("rates against the user's best quarter, for the algorithm's length", () => {
    const solved: Record<string, ReturnType<typeof results>> = { a: results(400, 500), b: results(800, 500), c: results(800, 1000), d: results(1600, 1000), e: results(1600, 1000) };
    const cases = [kase("a"), kase("b", "R U R' U' R U R' U'"), kase("c"), kase("d"), kase("e")];
    const r = rateCases(cases, (n) => solved[n]);
    // a and b: 100 ms a turn, half a second to recognise — the best quarter; the goal is 20% above it.
    expect(r.get("a")!.score).toBeCloseTo(1.2);
    expect(r.get("b")!.score).toBeCloseTo(1.2);
    expect(r.get("d")!.execution).toBeCloseTo(0.3);
    expect(r.get("d")!.recognition).toBeCloseTo(0.6);
    expect(r.get("b")!.goal!.executionMs).toBeCloseTo(960);
  });

  it("no rating with under 3 results, no goal with under 4 rated cases", () => {
    const few = rateCases([kase("a"), kase("b"), kase("c")], () => results(500, 500));
    expect(few.get("a")).toMatchObject({ score: null, goal: null });
    const r = rateCases(["a", "b", "c", "d", "e"].map((n) => kase(n)), (n) => (n === "e" ? results(500, 500, 2) : results(500, 500)));
    expect(r.get("e")!.score).toBeNull();
    expect(r.get("e")!.goal).not.toBeNull();
  });

  it("drills count with solves: the latest 12, undated ones oldest, hinted ones never", () => {
    const old = Array.from({ length: 12 }, () => ({ time: 9, hadErrors: false }));
    const recent = Array.from({ length: 12 }, (_, i) => ({ time: 0.4, hadErrors: false, at: 5000 + i }));
    const hinted = [{ time: 9, hadErrors: false, at: 9000, hinted: true }];
    const r = rateCases([kase("a", undefined, [...old, ...recent, ...hinted]), kase("b"), kase("c"), kase("d")], () => results(400));
    expect(r.get("a")).toMatchObject({ results: 12, recognition: null });
    expect(r.get("a")!.score).toBeCloseTo(1.2);
  });

  it("counts turns without rotations and brackets", () => expect(turnsOf("y' (R U R' U') M2 x")).toBe(5));
});

describe("judgeAttempt", () => {
  const goal = { executionMs: 1000, recognitionMs: 500 };
  const a = { executionMs: 900, recognitionMs: 550, hadErrors: false, hinted: false };
  it("recognition and execution together against the goal", () => {
    expect(judgeAttempt(a, goal)).toBe("pass");
    expect(judgeAttempt({ ...a, recognitionMs: 700 }, goal)).toBe("fail");
  });
  it("recognition not measured: execution alone", () => {
    expect(judgeAttempt({ ...a, recognitionMs: null }, goal)).toBe("pass");
    expect(judgeAttempt({ ...a, recognitionMs: null, executionMs: 1100 }, goal)).toBe("fail");
  });
  it("a slip or asking for the moves fails; a break says nothing", () => {
    expect(judgeAttempt({ ...a, hadErrors: true }, goal)).toBe("fail");
    expect(judgeAttempt({ ...a, hinted: true }, null)).toBe("fail");
    expect(judgeAttempt({ ...a, recognitionMs: 11_000 }, goal)).toBe("none");
    expect(judgeAttempt(a, null)).toBe("pass");
  });
});

describe("reviewAttempt", () => {
  const day = "2026-12-30";
  const run = (r: CaseReview | undefined, verdicts: ("pass" | "fail")[], today: string) => {
    let step = { review: r!, finished: false, forgotten: false };
    for (const v of verdicts) step = reviewAttempt(step.review, v, false, today);
    return step;
  };

  it("three passes in a row finish it; a failure starts the row over", () => {
    expect(run(undefined, ["pass", "pass"], day).finished).toBe(false);
    expect(run(undefined, ["pass", "pass", "fail", "pass", "pass"], day).finished).toBe(false);
    const done = run(undefined, ["pass", "pass", "fail", "pass", "pass", "pass"], day);
    expect(done).toMatchObject({ finished: true, review: { step: 0, due: "2026-12-31", since: day, streak: 0, misses: 0 } });
  });

  it("comes back after 1, 3, 7, 16, 35 days, then every 35", () => {
    let today = day;
    let review: CaseReview | undefined;
    for (const days of [...INTERVALS, 35]) {
      review = run(review, ["pass", "pass", "pass"], today).review;
      expect(review.due).toBe(addDays(today, days));
      today = review.due;
    }
  });

  const known: CaseReview = { streak: 0, misses: 0, step: 2, due: day, since: "2026-12-01" };
  it("forgotten at a review: the moves asked for, or three failures", () => {
    expect(reviewAttempt(known, "fail", true, day)).toMatchObject({ forgotten: true, review: { step: -1 } });
    expect(run(known, ["fail", "fail"], day)).toMatchObject({ forgotten: false, review: { step: 2 } });
    const lost = run(known, ["fail", "pass", "fail", "fail"], day);
    expect(lost).toMatchObject({ forgotten: true, review: { step: -1 } });
    expect(run(lost.review, ["pass", "pass", "pass"], day).review.due).toBe("2026-12-31");
  });

  it("practised ahead of its day: finishes, the schedule stays", () => {
    const ahead = { ...known, due: "2027-01-05" };
    expect(run(ahead, ["pass", "pass", "pass"], day)).toMatchObject({ finished: true, review: { step: 2, due: "2027-01-05" } });
    expect(reviewAttempt(ahead, "fail", true, day)).toMatchObject({ forgotten: false, review: { step: 2, misses: 0 } });
  });

  it("counts days across a clock change", () => expect(addDays("2026-10-24", 3)).toBe("2026-10-27"));
});

describe("weakCasesFor", () => {
  const today = "2026-12-22";
  const rated = (score: number | null) => ({ score }) as CaseRating;
  const c = (name: string, score: number | null, review?: Partial<CaseReview>, learning = false) => ({
    name,
    rating: rated(score),
    learning,
    review: review && ({ streak: 0, misses: 0, step: 0, due: today, since: "2026-12-01", ...review } as CaseReview),
  });

  it("the due ones, then the weakest new ones; none at their goal, none waiting", () => {
    const list = [c("good", 1.1), c("slow", 0.7), c("slowest", 0.5), c("unknown", null), c("learning", null, undefined, true), c("due", 1.3, {}), c("later", 0.4, { due: "2026-12-23" })];
    expect(weakCasesFor(list, today)).toEqual(["due", "slowest", "slow", "learning", "unknown"]);
  });

  it("five new ones a day, those started today included", () => {
    const fresh = Array.from({ length: 9 }, (_, i) => c(`n${i}`, 0.5 + i / 100));
    expect(weakCasesFor(fresh, today)).toHaveLength(5);
    const started = [c("s1", 0.5, { since: today, step: 0, due: "2026-12-23" }), c("s2", 0.5, { since: today, step: -1 })];
    expect(weakCasesFor([...started, ...fresh], today)).toEqual(["s2", "n0", "n1", "n2"]);
  });

  it("more on request: the weakest whatever their day, not the ones just finished", () => {
    expect(moreWeakCases([c("a", 0.5, { due: "2027-01-01" }), c("b", 0.6), c("c", 1.2), c("d", null)], new Set(["b"]))).toEqual(["a", "d"]);
  });
});

describe("two cases of one name", () => {
  it("an attempt goes to the one it was made on", () => {
    const [a, b] = [kase("A"), { ...kase("A"), algList: [{ ...kase("A").algList[0], id: "second" }] }];
    const after = applyRecordAttempt([a, b], "A", "second", { time: 1, hadErrors: false });
    expect(after.map((c) => c.algList[0].times.length)).toEqual([0, 1]);
  });
});

describe("nextCase", () => {
  it("two cases of one name both come up", () => {
    const keys = caseKeys([{ name: "A" }, { name: "A" }, { name: "B" }]);
    expect(keys).toEqual(["A", "A~2", "B"]);
    expect(keys.map((k) => nextCase("list", keys, k, []).name)).toEqual(["A~2", "B", "A"]);
  });

  it("down the list and round; from the top when the case is gone", () => {
    expect(nextCase("list", ["a", "b"], "a", []).name).toBe("b");
    expect(nextCase("list", ["a", "b"], "b", []).name).toBe("a");
    expect(nextCase("list", ["a", "b"], "x", []).name).toBe("a");
    expect(nextCase("list", [], "x", []).name).toBeNull();
  });

  it("random: each case once a round, never twice running", () => {
    const names = ["a", "b", "c", "d"];
    let current: string | null = null;
    let round: string[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 400; i++) {
      const n = nextCase("random", names, current, round);
      expect(n.name).not.toBe(current);
      seen.push((current = n.name!));
      round = n.round;
    }
    for (const n of names) expect(seen.filter((x) => x === n).length).toBeGreaterThan(80);
    expect(nextCase("random", ["a"], "a", []).name).toBe("a");
    expect(nextCase("random", ["a", "b"], "c", ["c", "gone", "b"]).name).toBe("b");
  });
});

it("a case done with another algorithm has the same pace to keep, over that one's turns", () => {
  const goal = { executionMs: 900, recognitionMs: 500 };
  expect(goalFor(goal, "R U R'", "R U R' U R U'")).toEqual({ executionMs: 1800, recognitionMs: 500 });
});

it("a longer algorithm's times count as over the default one's turns", () => {
  const alg = (id: string, alg: string, time: number, isDefault: boolean) => ({ id, name: id, alg, isDefault, times: [{ time, hadErrors: false }] });
  const c = { name: "X", category: "", algList: [alg("a", "R U R'", 0.9, true), alg("b", "R U R' U R U'", 1.8, false)] } as never;
  expect(drillResults(c).map((r) => Math.round(r.executionMs))).toEqual([900, 900]);
});

describe("the statuses of a case's algorithms", () => {
  const review = { streak: 0, misses: 0, step: 0, due: "", since: "" };
  const algs = [{ id: "a", learningStatus: "learning" as const }, { id: "b", learningStatus: "learned" as const }, { id: "c" }];
  const after = (step: { finished?: boolean; forgotten?: boolean; with?: string | null }, used: string) =>
    Object.fromEntries(statusesAfter({ review: { ...review, with: step.with }, finished: !!step.finished, forgotten: !!step.forgotten }, algs, "a", used));
  it("finished with one algorithm: that one is Learned; with several: none", () => {
    expect(after({ finished: true, with: "c" }, "c")).toEqual({ c: "learned" });
    expect(after({ finished: true, with: "b" }, "b")).toEqual({});
    expect(after({ finished: true, with: null }, "a")).toEqual({});
  });
  it("forgotten: none stays Learned", () => {
    expect(after({ forgotten: true, with: "a" }, "a")).toEqual({ b: "learning" });
  });
  it("first practised: Learning", () => {
    expect(after({}, "c")).toEqual({ c: "learning" });
    expect(after({}, "b")).toEqual({});
  });
});

it("counts turns however the algorithm is written", () => {
  expect(turnsOf("RUR'U'R'FR2U'R'U'RUR'F'")).toBe(14);
  expect(turnsOf("y (R U R' U')3 x'")).toBe(12);
  expect(turnsOf("r U2 M' (R' F R)")).toBe(6);
  expect(turnsOf("R ? U")).toBe(3);
});
