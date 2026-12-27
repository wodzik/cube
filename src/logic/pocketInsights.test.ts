import { describe, expect, it } from "bun:test";
import { type Frame, IDENTITY_FRAME, formatAlg, invert, parseAlg, toFaceTurns } from "@wodzik/cubecore/core";
import { caseList } from "../services/caseList";
import type { SolveRecord, StoredSession } from "../types/solve";
import { getDefaultVariant } from "./algGroupConfig";
import { MIN_INSIGHT_SOLVES, adviceFor, averageSplit, averageTempo, insightMethods, insightSolves, pocketMainMethod, pocketRestSet } from "./insights";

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
const strip = (alg: string) => alg.replace(/[()[\]]/g, " ").trim();
const algOf = (set: Parameters<typeof caseList>[0], name: string) => strip(getDefaultVariant(caseList(set).cases().find((c) => c.name === name)!)!.alg);
/** A CLL that no OLL alone does (the corners are to be put home too). */
const CLL = algOf("2x2-cll", caseList("2x2-cll").cases()[5]!.name);
const EG1 = algOf("2x2-eg1", caseList("2x2-eg1").cases()[3]!.name);
const oneLook = (pause = [0, 800], o: Partial<SolveRecord> = {}) => solve([LAYER, CLL], pause, o);
/** Ortega with its PBL skipped — or one look at a Sune: the same moves. */
const pblSkip = (pause = [0, 500]) => solve([LAYER, SUNE], pause);
/** Ortega with its OLL skipped — or one look at a PBL. */
const ollSkip = (pause = [0, 500]) => solve(["R U R' F2", SWAP], pause); // (another layer: after LAYER a side is whole a turn early)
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

  it("the way opened is the one with more solves; as many of each, the latest solve's", () => {
    const some = (make: () => SolveRecord, count: number, way: "Ortega" | "One look") => insightSolves(many(make, count), [session("a")], way);
    expect(pocketMainMethod({ Ortega: some(() => ortega(), 12, "Ortega"), "One look": some(() => oneLook(), 3, "One look") })).toBe("Ortega");
    expect(pocketMainMethod({ Ortega: some(() => ortega(), 3, "Ortega"), "One look": some(() => oneLook(), 12, "One look") })).toBe("One look");
    expect(pocketMainMethod({ Ortega: [], "One look": [] })).toBe("Ortega");
    // A solver who changed way: fifty of each are found, and the latest are one look — its skips with them.
    const changed = [...many(() => ortega(), 60), ...many(() => oneLook(), 55), pblSkip(), ...many(() => oneLook(), 4)];
    const found = { Ortega: insightSolves(changed, [session("a")], "Ortega"), "One look": insightSolves(changed, [session("a")], "One look") };
    expect([found.Ortega.length, found["One look"].length]).toEqual([50, 50]);
    expect(pocketMainMethod(found)).toBe("One look");
    expect(found["One look"].some((s) => s.record.id === changed[115]!.id)).toBe(true);
  });

  it("the advice is the step furthest over its share, with where to practise it", () => {
    // PBL waited on for long: far over its 40%.
    const slow = insightSolves(many(() => ortega([0, 300, 4000])), [session("a")], "Ortega");
    const advice = adviceFor(slow, averageSplit(slow, "Ortega"), "Ortega", {})!;
    expect(advice.stage.id).toBe("permute");
    expect(advice.stage.train).toEqual({ weakest: "2x2-ortega-pbl" });
    // One look, the rest slow: practised in the set most of its cases were of, the first side by what that set begins from.
    const eg = insightSolves([...many(() => solve([EG1], [0]), 9).map((r, i) => ({ ...r, id: `eg${i}` })), ...many(() => oneLook([0, 6000]), 4)], [session("a")], "One look");
    expect(eg.length).toBe(13);
    expect(pocketRestSet(eg)).toBe("2x2-eg1");
    const rest = insightSolves(many(() => oneLook([0, 6000])), [session("a")], "One look");
    expect(pocketRestSet(rest)).toBe("2x2-cll");
    // EG's cases the most: its set to practise, and a face to make first.
    const egSolves = insightSolves([...many(() => solve([EG1], [0]), 9).map((r) => ({ ...r })), ...many(() => oneLook([0, 6000]), 4)], [session("a")], "One look");
    expect(adviceFor(egSolves, averageSplit(egSolves, "One look"), "One look", { side: 1e9, last: 1 })!.stage).toMatchObject({ id: "last", train: { weakest: "2x2-eg1" }, trainLabel: "EG-1" });
    expect(adviceFor(egSolves, averageSplit(egSolves, "One look"), "One look", { side: 1, last: 1e9 })!.stage).toMatchObject({ id: "side", train: { trainer: "2x2-face" } });
    // An Ortega solver's first side is a face whatever else.
    const ortegas = insightSolves(many(() => ortega()), [session("a")], "Ortega");
    expect(adviceFor(ortegas, averageSplit(ortegas, "Ortega"), "Ortega", { side: 1, orient: 1e9, permute: 1e9 })!.stage.train).toEqual({ trainer: "2x2-face" });
    const slowRest = rest;
    expect(adviceFor(slowRest, averageSplit(slowRest, "One look"), "One look", {})!.stage).toMatchObject({ id: "last", train: { weakest: "2x2-cll" }, trainLabel: "CLL" });
    // A first side over a goal typed in: a layer's trainer for CLL.
    expect(adviceFor(rest, averageSplit(rest, "One look"), "One look", { side: 1, last: 1e9 })!.stage).toMatchObject({ id: "side", train: { trainer: "2x2-layer" } });
  });

  it("a solve with a skip could be either way: it is taken as the way the other solves went", () => {
    // An Ortega solver: PBL skips are Ortega solves with a PBL of 0 s, OLL skips with an OLL of 0 s.
    const mostlyOrtega = [...many(() => ortega(), 10), pblSkip(), ollSkip()];
    const asOrtega = insightSolves(mostlyOrtega, [session("a")], "Ortega");
    expect(asOrtega.length).toBe(12);
    expect(insightSolves(mostlyOrtega, [session("a")], "One look")).toEqual([]);
    const skipped = asOrtega.find((s) => s.record.id === mostlyOrtega[10]!.id)!;
    expect([...skipped.timings.keys()]).toEqual(["side", "orient"]);
    expect([...asOrtega.find((s) => s.record.id === mostlyOrtega[11]!.id)!.timings.keys()]).toEqual(["side", "permute"]);
    // A one-look solver: the same two solves are one look at a Sune and at a PBL.
    const mostlyOneLook = [...many(() => oneLook(), 10), pblSkip(), ollSkip()];
    const asOneLook = insightSolves(mostlyOneLook, [session("a")], "One look");
    expect(asOneLook.length).toBe(12);
    expect(insightSolves(mostlyOneLook, [session("a")], "Ortega")).toEqual([]);
    expect([...asOneLook[0]!.timings.keys()]).toEqual(["side", "last"]);
    // The steps add up to the solve either way.
    for (const s of [...asOrtega, ...asOneLook]) expect([...s.timings.values()].reduce((sum, t) => sum + t.totalMs, 0)).toBe(s.record.timeMs);
  });

  it("the first side made already takes no time, and the solve is still split", () => {
    const record = solve([SUNE, SWAP], [0, 600]);
    const [found] = insightSolves([...many(() => ortega(), 3), record], [session("a")], "Ortega").filter((s) => s.record.id === record.id);
    expect([...found!.timings.keys()]).toEqual(["orient", "permute"]);
    expect(averageSplit([found!], "Ortega").stages[0]).toMatchObject({ totalMs: 0 });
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
