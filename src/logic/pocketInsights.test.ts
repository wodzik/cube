import { describe, expect, it } from "bun:test";
import { type Frame, IDENTITY_FRAME, formatAlg, invert, parseAlg, toFaceTurns } from "@wodzik/cubecore/core";
import type { SolveRecord, StoredSession } from "../types/solve";
import { MIN_INSIGHT_SOLVES, adviceFor, averageSplit, averageTempo, insightMethods, insightSolves, mainMethod, pocketRestSet } from "./insights";

const SUNE = "R U R' U R U2 R'";
const SWAP = "R U R' U' R' F R2 U' R' U' R U R' F'";
const LAYER = "F' U F R2";

let n = 0;
/** A 2x2 solve of these parts as a smart cube reports it: each part begun `pause[i]` ms after the one before, a quarter turn every `turn` ms; the timer started `pickup` ms before the first turn. */
function solve(parts: string[], pause: number[], o: Partial<SolveRecord> = {}, turn = 100, pickup = 0): SolveRecord {
  const scramble = formatAlg(invert(parseAlg(parts.join(" "))));
  let t = pickup;
  let frame: Frame = IDENTITY_FRAME;
  const moves = parts.flatMap((p, k) => {
    const turned = toFaceTurns(p, frame);
    frame = turned.frame;
    const quarters = turned.moves.flatMap((m) => (Math.abs(m.amount) === 2 ? [m.family, m.family] : [m.amount < 0 ? `${m.family}'` : m.family]));
    return quarters.map((move, i) => {
      t += i === 0 ? (k === 0 ? 0 : pause[k]!) : turn;
      return { move, timestamp: t, relativeMs: t, phase: "active" as const };
    });
  });
  n++;
  return { id: `p${n}`, puzzle: "2x2", sessionId: "a", method: "unknown", isDNF: false, scramble, moves, cfop: [], roux: [], lbl: [], timeMs: t, endedAt: 2e12 + n, ...o } as unknown as SolveRecord;
}
const session = (id: string, o: Partial<StoredSession> = {}) => ({ id, name: id, puzzle: "2x2", startingStage: "scratch", moveCountOnly: false, ...o }) as StoredSession;
const ortega = (pause = [0, 500, 500], o: Partial<SolveRecord> = {}) => solve([LAYER, SUNE, SWAP], pause, o);
const oneLook = (pause = [0, 800], o: Partial<SolveRecord> = {}) => solve([LAYER, SUNE], pause, o);
const many = (make: () => SolveRecord, count = MIN_INSIGHT_SOLVES) => Array.from({ length: count }, make);

describe("a 2x2's insights", () => {
  it("the puzzle's ways of going: Ortega and One look for a 2x2", () => {
    expect(insightMethods("2x2")).toEqual(["Ortega", "One look"]);
    expect(insightMethods("3x3")).toEqual(["CFOP", "Roux"]);
  });

  it("a solve is of the way it went: three steps are Ortega's, a side and the rest one look", () => {
    const records = [ortega(), oneLook(), ortega([0, 500, 500], { isDNF: true }), { ...ortega(), puzzle: undefined } as SolveRecord, { ...ortega(), moves: [] } as SolveRecord];
    const unfinished = ortega();
    records.push({ ...unfinished, moves: unfinished.moves.slice(0, 10) } as SolveRecord);
    expect(insightSolves(records, [session("a")], "Ortega").map((s) => s.record.id)).toEqual([records[0]!.id]);
    expect(insightSolves(records, [session("a")], "One look").map((s) => s.record.id)).toEqual([records[1]!.id]);
    // (and a 2x2 solve is no CFOP solve)
    expect(insightSolves(records, [session("a")], "CFOP")).toEqual([]);
    expect(insightSolves(records, [session("a", { moveCountOnly: true })], "Ortega")).toEqual([]);
  });

  it("the split is the steps' times, from the first turn: the pickup is apart", () => {
    const record = solve([LAYER, SUNE, SWAP], [0, 500, 700], {}, 100, 900);
    const split = averageSplit(insightSolves([record], [session("a")], "Ortega"), "Ortega");
    const [side, oll, pbl] = split.stages;
    // LAYER is 5 quarter turns, the Sune 8, the swap 15.
    expect(side).toMatchObject({ totalMs: 400, recognitionMs: 0, executionMs: 400 });
    expect(oll).toMatchObject({ totalMs: 500 + 700, recognitionMs: 500, executionMs: 700 });
    expect(pbl).toMatchObject({ totalMs: 700 + 1400, recognitionMs: 700, executionMs: 1400 });
    expect(split.total.totalMs).toBe(record.timeMs - 900);
    expect(split.stages.map((s) => s.stage.label)).toEqual(["First side", "OLL", "PBL"]);
  });

  it("the way opened is the one of the latest solve with enough of them", () => {
    const found = { Ortega: insightSolves(many(() => ortega()), [session("a")], "Ortega"), "One look": insightSolves(many(() => oneLook(), 3), [session("a")], "One look") };
    expect(mainMethod(found, insightMethods("2x2"))).toBe("Ortega");
    expect(mainMethod({ Ortega: [], "One look": found["One look"] }, insightMethods("2x2"))).toBe("One look");
  });

  it("the advice is the step furthest over its share, with where to practise it", () => {
    // PBL waited on for long: far over its 40%.
    const slow = insightSolves(many(() => ortega([0, 300, 4000])), [session("a")], "Ortega");
    const advice = adviceFor(slow, averageSplit(slow, "Ortega"), "Ortega", {})!;
    expect(advice.stage.id).toBe("permute");
    expect(advice.stage.train).toEqual({ weakest: "2x2-ortega-pbl" });
    // One look, the rest slow: practised in the set its cases were of.
    const rest = insightSolves(many(() => oneLook([0, 6000])), [session("a")], "One look");
    const restAdvice = adviceFor(rest, averageSplit(rest, "One look"), "One look", {})!;
    expect(restAdvice.stage.id).toBe("last");
    expect(pocketRestSet(rest)).toBe("2x2-cll");
    expect(restAdvice.stage).toMatchObject({ train: { weakest: "2x2-cll" }, trainLabel: "CLL" });
    // A slow first side is practised in the trainer of what the way makes: a layer for one look.
    const side = insightSolves(many(() => solve([LAYER, SUNE], [0, 300], {}, 900)).slice(), [session("a")], "One look");
    const fast = insightSolves(many(() => solve([`${LAYER}`, SUNE], [0, 100], {}, 100)), [session("a")], "One look");
    expect(adviceFor(fast, averageSplit(fast, "One look"), "One look", { side: 100 })!.stage.train).toEqual({ trainer: "2x2-layer" });
    expect(side.length).toBe(MIN_INSIGHT_SOLVES);
  });

  it("the turning speed runs along the steps", () => {
    const solves = insightSolves(many(() => ortega()), [session("a")], "Ortega");
    const split = averageSplit(solves, "Ortega");
    const tempo = averageTempo(solves, split);
    expect(tempo.map((t) => t.stage.id)).toEqual(["side", "orient", "permute"]);
    expect(tempo[2]!.toMs).toBeCloseTo(split.total.totalMs, 3);
    // A quarter turn every 100 ms, two of them a counted turn now and then: under 10 a second, over 4.
    const all = tempo.flatMap((t) => t.points.map((p) => p.tps));
    expect(Math.max(...all)).toBeLessThanOrEqual(10.01);
    expect(Math.max(...all)).toBeGreaterThan(4);
  });
});
