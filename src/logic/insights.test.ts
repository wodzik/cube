import { describe, expect, it } from "bun:test";
import type { SolveRecord, StoredSession } from "../types/solve";
import { STAGES_VERSION } from "./stageDetection/lastLayerShared";
import { ROUX_DETAIL_VERSION } from "./stageDetection/rouxStages";
import { adviceFor, autoGoal, averageSplit, averageTempo, goalOf, goalTotal, insightSolves, mainMethod, parseGoalTime, scaleGoal } from "./insights";

const STAGES = ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll", "auf"];
type Times = Record<string, [recognition: number, execution: number]>;
const USUAL: Times = { cross: [0, 1200], "f2l-1": [300, 1000], "f2l-2": [300, 1000], "f2l-3": [300, 1000], "f2l-4": [300, 1000], oll: [700, 1000], pll: [700, 1000], auf: [0, 200] };

let n = 0;
/** A CFOP solve: per stage a pause, then five turns evenly (one for the AUF, none for a skip). */
function solve(times: Times = USUAL, o: Partial<SolveRecord> = {}, pickup = 0): SolveRecord {
  const moves: { move: string; relativeMs: number }[] = [];
  let at = pickup;
  const cfop = STAGES.map((stage) => {
    const [recognition, execution] = times[stage];
    if (recognition + execution > 0) {
      const turns = stage === "auf" ? 1 : 5;
      for (let i = 0; i < turns; i++) moves.push({ move: "RULFD"[i], relativeMs: at + recognition + (turns === 1 ? execution : (execution * i) / (turns - 1)) });
      at += recognition + execution;
    }
    return { stage, moveIndex: moves.length - 1, timestampMs: at };
  });
  n++;
  return {
    id: `s${n}`, sessionId: "a", method: "CFOP", startMethod: "cube-move", stopMethod: "cube-solved", isDNF: false, scramble: "", moves, cfop, roux: [], lbl: [],
    timeMs: at, endedAt: 2e12 + n, stagesVersion: STAGES_VERSION, rouxDetailVersion: ROUX_DETAIL_VERSION, ...o,
  } as unknown as SolveRecord;
}
const session = (id: string, o: Partial<StoredSession> = {}) => ({ id, name: id, startingStage: "scratch", moveCountOnly: false, ...o }) as StoredSession;
const of = (records: SolveRecord[]) => insightSolves(records, [session("a")], "CFOP");
const many = (times: Times = USUAL, count = 12) => Array.from({ length: count }, () => solve(times));

describe("insightSolves", () => {
  it("leaves out DNFs, other methods, partial starts, move-count sessions and unfinished stages", () => {
    const good = solve();
    const partial = solve({ ...USUAL, cross: [0, 0] });
    const found = insightSolves(
      [good, solve(USUAL, { isDNF: true }), solve(USUAL, { method: "Roux" }), solve(USUAL, { sessionId: "count" }), partial, solve(USUAL, { cfop: solve().cfop.slice(0, 5) }), solve(USUAL, { moves: [] })],
      [session("a"), session("count", { moveCountOnly: true })],
      "CFOP"
    );
    expect(found.map((s) => s.record.id)).toEqual([good.id]);
  });

  it("a session switched to a later starting stage keeps its full solves", () => {
    const partial = solve({ ...USUAL, cross: [0, 0] });
    const good = solve();
    expect(insightSolves([good, partial], [session("a", { startingStage: "f2l" })], "CFOP").map((s) => s.record.id)).toEqual([good.id]);
  });

  it("undated solves of older builds: after the dated ones, in the order they were stored", () => {
    const old = [10_800_000, 300_000].map((endedAt) => solve(USUAL, { endedAt }));
    const dated = solve();
    expect(of([...old, dated]).map((s) => s.record.id)).toEqual([dated.id, old[1].id, old[0].id]);
  });

  it("the latest 50, whatever order they're stored in, of one session or all", () => {
    const all = Array.from({ length: 60 }, (_, i) => solve(USUAL, i % 2 ? { sessionId: "b" } : {}));
    const sessions = [session("a"), session("b")];
    const found = insightSolves([...all.slice(30), ...all.slice(0, 30)], sessions, "CFOP");
    expect(found.map((s) => s.record.id)).toEqual(all.slice(10).reverse().map((s) => s.id));
    expect(insightSolves(all, sessions, "CFOP", "b")).toHaveLength(30);
  });
});

describe("mainMethod", () => {
  const some = (count: number, endedAt: number) => of(many(USUAL, count)).map((s) => ({ ...s, record: { ...s.record, endedAt } }));
  it("the latest solve's, once there are enough of them; before that, the closest to it", () => {
    expect(mainMethod({ CFOP: some(50, 1e12), Roux: some(50, 2e12) })).toBe("Roux");
    expect(mainMethod({ CFOP: some(50, 1), Roux: some(3, 2) })).toBe("CFOP");
    expect(mainMethod({ CFOP: some(2, 2), Roux: some(5, 1) })).toBe("Roux");
    expect(mainMethod({ CFOP: [], Roux: [] })).toBe("CFOP");
  });
});

describe("averageSplit", () => {
  it("averages the stages, PLL with its AUF, a skip as 0 s; they add up to the solve", () => {
    const split = averageSplit(of([solve(), solve({ ...USUAL, pll: [0, 0] })]), "CFOP");
    const by = Object.fromEntries(split.stages.map((s) => [s.stage.id, s]));
    expect(by.f2l.totalMs).toBe(5200);
    expect(by.f2l.parts.map((p) => p.totalMs)).toEqual([1300, 1300, 1300, 1300]);
    expect(by.pll).toMatchObject({ totalMs: 1050, recognitionMs: 350, executionMs: 700 });
    expect(split.total.totalMs).toBe((10_000 + 8300) / 2);
  });

  it("hand times are apart", () => {
    const split = averageSplit(of([solve(USUAL, { startMethod: "spacebar", stopMethod: "spacebar", timeMs: 10_900 }, 500)]), "CFOP");
    expect(split).toMatchObject({ pickupMs: 500, putDownMs: 400 });
    expect(split.total.totalMs).toBe(10_000);
    expect(split.stages[0].totalMs).toBe(1200);
    // Solves the cube timed have none: not 0.
    const byHand = solve(USUAL, { startMethod: "spacebar", stopMethod: "spacebar", timeMs: 10_900 }, 500);
    expect(averageSplit(of([byHand, solve(), solve()]), "CFOP")).toMatchObject({ pickupMs: 500, putDownMs: 400 });
    expect(averageSplit(of(many()), "CFOP")).toMatchObject({ pickupMs: null, putDownMs: null });
  });
});

describe("the goal", () => {
  it("automatic: 10% under the average, in the usual shares", () => {
    const goal = autoGoal("CFOP", 10_000);
    expect(goalTotal(goal)).toBeCloseTo(9000);
    expect(goal.f2l).toBeCloseTo(4680);
    expect(goalTotal(autoGoal("Roux", 10_000))).toBeCloseTo(9000);
  });

  it("another total keeps the proportions", () => {
    expect(scaleGoal({ a: 1000, b: 3000 }, 8000)).toEqual({ a: 2000, b: 6000 });
  });

  it("reads typed times", () => {
    expect(["12.5", "12,5", " 9 ", ".8", "1:02.3", "72"].map(parseGoalTime)).toEqual([12_500, 12_500, 9000, 800, 62_300, 72_000]);
    expect(["", "0", "abc", "-3", "1:75", "1:2", "1.2.3"].map(parseGoalTime)).toEqual([null, null, null, null, null, null, null]);
  });
});

describe("adviceFor", () => {
  const advise = (records: SolveRecord[], typed: Record<string, number> = {}) => {
    const solves = of(records);
    return adviceFor(solves, averageSplit(solves, "CFOP"), "CFOP", typed);
  };

  it("the usual shares: balanced, though every stage is over the automatic goal", () => {
    expect(advise(many())).toBeNull();
  });

  it("names the stage furthest over, and whether recognition or execution sets the fastest ones apart", () => {
    const fast: Times = { ...USUAL, oll: [700, 1800] };
    const slow: Times = { ...USUAL, oll: [1900, 1900] };
    const advice = advise([...many(fast, 4), ...many(slow, 12)]);
    expect(advice?.stage.id).toBe("oll");
    expect(advice?.because).toEqual({ what: "recognition", meanMs: 1600, fastMs: 700 });
    const turning = advise([...many({ ...USUAL, oll: [900, 1500] }, 4), ...many({ ...USUAL, oll: [900, 2900] }, 12)]);
    expect(turning?.because?.what).toBe("execution");
  });

  it("skips don't pass for fast solves of the stage", () => {
    const advice = advise([...many({ ...USUAL, oll: [0, 0] }, 3), ...many({ ...USUAL, oll: [2000, 2000] }, 12)]);
    expect(advice).toMatchObject({ stage: { id: "oll" }, because: null });
  });

  it("a PLL skip with an AUF is a skip too", () => {
    const fast: Times = { ...USUAL, pll: [700, 2500] };
    const slow: Times = { ...USUAL, pll: [2500, 2500] };
    const advice = advise([...many({ ...USUAL, pll: [0, 0] }, 3), ...many(fast, 3), ...many(slow, 9)]);
    expect(advice).toMatchObject({ stage: { id: "pll" }, because: { what: "recognition", fastMs: 700 } });
  });

  it("a manual goal: over it by more than 10%", () => {
    const met = { cross: 1200, f2l: 5000, oll: 1700, pll: 1900 };
    expect(advise(many(), met)).toBeNull();
    expect(advise(many(), { ...met, f2l: 4600 })).toMatchObject({ stage: { id: "f2l" }, typed: true });
  });

  it("one goal typed in: the other stages still go by the automatic one", () => {
    expect(advise(many(), { cross: 1200 })).toBeNull();
    expect(advise(many(), { cross: 1000 })?.stage.id).toBe("cross");
    expect(goalOf("CFOP", 10_000, { cross: 1200 })).toEqual({ ...autoGoal("CFOP", 10_000), cross: 1200 });
  });
});

describe("averageTempo", () => {
  const mean = (points: { tps: number }[]) => points.reduce((s, p) => s + p.tps, 0) / points.length;

  it("each stage as wide as its average time, with all its turns", () => {
    const solves = of(many());
    const tempo = averageTempo(solves, averageSplit(solves, "CFOP"));
    expect(tempo.map((t) => [t.stage.id, t.fromMs, t.toMs])).toEqual([["cross", 0, 1200], ["f2l", 1200, 6400], ["oll", 6400, 8100], ["pll", 8100, 10_000]]);
    // Five turns, the first of which starts the clock — no spike there.
    expect(mean(tempo[0].points)).toBeCloseTo(4 / 1.2);
    expect(Math.max(...tempo[0].points.map((p) => p.tps))).toBeLessThan(4);
    expect(mean(tempo[1].points)).toBeCloseTo(20 / 5.2);
    expect(mean(tempo[3].points)).toBeCloseTo(6 / 1.9);
    // The pause at the start of OLL shows.
    expect(tempo[2].points[0].tps).toBe(0);
    expect(tempo.flatMap((t) => t.points).every((p, i, all) => i === 0 || p.atMs > all[i - 1].atMs)).toBe(true);
  });

  it("a half turn counts once, a stage always skipped takes no room", () => {
    const base = solve({ ...USUAL, oll: [0, 0] });
    const doubled = { ...base, moves: base.moves.map((m, i) => (i === 1 ? { ...m, move: base.moves[0].move } : m)) };
    const solves = of([doubled]);
    const tempo = averageTempo(solves, averageSplit(solves, "CFOP"));
    expect(mean(tempo[0].points)).toBeCloseTo((4 * 0.8) / 1.2);
    expect(tempo[2].points).toEqual([]);
    expect(tempo[2].toMs).toBe(tempo[2].fromMs);
  });
});
