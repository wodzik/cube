import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { IDENTITY_FRAME, applyMoves, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { caseList } from "../services/caseList";
import { defaultChoices } from "../services/defaultChoices";
import { acceptUsed, f2lPlaces, keepMine, usedAlgorithms, usedInStage, writeDefaultAs } from "../services/usedAlgorithms";
import { saveSolve } from "../services/solveStore";
import type { SolveRecord } from "../types/solve";
import { algorithmKey, algorithmMark, alsoWrittenAs, startsRotated } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";
import { matchCase } from "./caseSetup";
import { mirrorCase, mirrorTurns, mirrorsOf } from "./f2lUsed";
import { SLOT_SUBGROUP, solveCases } from "./solveCases";
import { cfopStageDetector, computeStageBoundaries, startStateOf } from "./stageDetection/methodTracker";

const SLOTS = Object.keys(SLOT_SUBGROUP) as F2LSlot[];
const listOf = (slot: F2LSlot) => ({ set: "f2l" as const, subgroup: SLOT_SUBGROUP[slot] });
const casesOf = (slot: F2LSlot) => caseList("f2l", SLOT_SUBGROUP[slot]).cases();
const caseOf = (slot: F2LSlot, name: string) => casesOf(slot).find((c) => c.name === name)!;
const key = (alg: string) => algorithmKey("f2l", alg)!;
const used = (slot: F2LSlot, name: string) => usedAlgorithms(listOf(slot), name).get(name);

beforeEach(() => localStorage.clear());

let n = 0;
/**
 * A solve with the cross down in white, one pair done with `alg` after `turned`
 * and then the last layer. `gyro`: how far round the gyro's front is.
 */
function solveWith(alg: string, { turned = "", gyro, at = 1.7e12 + n }: { turned?: string; gyro?: string; at?: number } = {}): SolveRecord {
  const cross = toFaceTurns(parseAlg("z2 D F2 L2 B D2"), IDENTITY_FRAME);
  const pair = toFaceTurns(parseAlg(`${turned} ${alg}`), cross.frame);
  const last = toFaceTurns(parseAlg("R U R' U R U2 R' R U R' U' R' F R2 U' R' U' R U R' F'"), pair.frame);
  const turns = [...cross.moves, ...pair.moves, ...last.moves];
  const scramble = formatAlg(invert(turns));
  const moves = turns.map((m, i) => ({ move: formatAlg([m]), timestamp: i * 100, relativeMs: i * 100, phase: "active" as const }));
  const flat = moves.flatMap((m) => (m.move.endsWith("2") ? [{ ...m, move: m.move[0] }, { ...m, move: m.move[0] }] : [m]));
  const crossTurns = cross.moves.reduce((k, m) => k + Math.abs(m.amount), 0);
  const record = {
    id: `f${n++}`, sessionId: "s", method: "CFOP", scramble, moves: flat, timeMs: 5000, endedAt: at, isDNF: false, moveCount: flat.length,
    cfop: computeStageBoundaries(cfopStageDetector, flat, startStateOf(scramble)),
    ...(gyro === undefined ? {} : { scrambleGrip: gyro, startRotation: `z2 ${gyro}`.trim(), rotations: turned ? [{ after: crossTurns, t: 0, move: turned }] : [] }),
  };
  return record as unknown as SolveRecord;
}
const pairOf = (r: SolveRecord) => Object.values(solveCases(r, "CFOP")).find((c) => c.kind === "f2l" && c.name !== "skip")!;
const save = (...args: Parameters<typeof solveWith>) => {
  const r = solveWith(...args);
  saveSolve(r);
  return r;
};
/** Another algorithm for the case, not the default nor one starting with a rotation. */
const otherOf = (slot: F2LSlot, name: string) => {
  const c = caseOf(slot, name);
  const mine = key(getDefaultVariant(c)!.alg);
  return c.algList.find((v) => key(v.alg) !== mine && !startsRotated(key(v.alg)))!;
};

describe("F2L algorithms by their turns, as held", () => {
  it("every built-in one has them, and no two cases or slots share any", () => {
    const owner = new Map<string, string>();
    for (const slot of SLOTS)
      for (const c of casesOf(slot))
        for (const v of c.algList) {
          const k = algorithmKey("f2l", v.alg);
          expect(k, `${slot} ${c.name}: ${v.alg}`).toBeTruthy();
          if (startsRotated(k!)) continue;
          expect(owner.get(k!) ?? `${slot} ${c.name}`).toBe(`${slot} ${c.name}`);
          owner.set(k!, `${slot} ${c.name}`);
        }
  });

  it("one starting with a rotation is another algorithm, a wide top turn too; the AUF isn't", () => {
    expect(key("F' U' F")).toBe(key("U F' U' F U2"));
    expect(key("y L' U' L")).not.toBe(key("F' U' F"));
    expect(key("y L' U' L")).toBe(key("U y L' U' L"));
    expect(key("d L' U' L")).toBe(key("y' L' U' L"));
    expect(key("y L' U' L").split("|")[1]).toBe(key("F' U' F"));
  });

  it("the cube can't tell those two apart: the drilled one, else the one without the rotation", () => {
    const alg = "y L' U' L";
    const caseState = applyMoves(solvedState(), invert(toFaceTurns(parseAlg(alg)).moves));
    const setup = { list: { set: "f2l" as const, slot: "FR" as const }, frame: IDENTITY_FRAME, caseState };
    const algs = ["R U R'", alg, "F' U' F"];
    expect(matchCase(setup, algs, ["F'", "U'", "F"], 0).variantIndex).toBe(2);
    expect(matchCase(setup, algs, ["F'", "U'", "F"], 1).variantIndex).toBe(1);
  });
});

describe("the slot a pair is seen going into", () => {
  it("with the hold known: that slot and algorithm, wherever the gyro says the front is", () => {
    for (const slot of SLOTS)
      for (const c of casesOf(slot).slice(0, 12)) {
        const { alg } = otherOf(slot, c.name) ?? {};
        if (!alg) continue;
        for (const [turned, gyro] of [["", ""], ["y", ""], ["y'", "y2"], ["", "y'"], ["y2", "y"]]) {
          const stage = pairOf(solveWith(alg, { turned, gyro }));
          expect(stage.name, alg).toBe(c.name);
          expect(stage.pair, `${slot} ${alg} ${turned} ${gyro}`).toMatchObject({ held: true, seen: [{ slot, turns: key(alg) }] });
        }
      }
  });

  it("not known (no gyro, or an older solve without the scramble's hold): from each side", () => {
    const { alg } = otherOf("FR", "F2L 5");
    const r = solveWith(alg, { turned: "y" });
    expect(pairOf(r).pair!.held).toBe(false);
    expect(pairOf(r).pair!.seen.map((s) => s.slot).sort()).toEqual([...SLOTS].sort());
    expect(pairOf(r).pair!.seen).toContainEqual({ slot: "FR", turns: key(alg) });
    expect(pairOf({ ...r, id: "old", startRotation: "z2", rotations: [] }).pair!.held).toBe(false);
  });
});

describe("the F2L algorithm really used", () => {
  const NAME = "F2L 5";

  it("hold known: 4 of the last 5 in that slot, offered only there", () => {
    const { alg } = otherOf("FR", NAME);
    for (const turned of ["", "y", "y2"]) save(alg, { turned, gyro: "y" });
    expect(used("FR", NAME)).toBeUndefined();
    const last = save(alg, { gyro: "" });
    expect(used("FR", NAME)).toMatchObject({ turns: key(alg), count: 4, of: 4 });
    expect(used("FR", NAME)!.mirrorOf).toBeUndefined();
    expect(used("BL", NAME)?.turns).not.toBe(key(alg));
    expect(usedInStage(pairOf(last))).toMatchObject({ list: { set: "f2l", subgroup: "front-right" }, used: { turns: key(alg) } });
  });

  it("hold not known: 8 solves, 2 slots of the cube, 80% alike", () => {
    const { alg } = otherOf("FR", NAME);
    for (let i = 0; i < 7; i++) save(alg, { turned: i % 2 ? "y" : "" });
    expect(used("FR", NAME)).toBeUndefined();
    save(alg);
    expect(used("FR", NAME)).toMatchObject({ turns: key(alg), count: 8, of: 8 });
    // Offered once, not from every side.
    expect(SLOTS.filter((s) => used(s, NAME) && !used(s, NAME)!.mirrorOf)).toEqual(["FR"]);
    const mine = getDefaultVariant(caseOf("FR", NAME))!.alg;
    for (let i = 0; i < 3; i++) save(mine);
    expect(used("FR", NAME)).toBeUndefined();
  });

  it("hold not known, always the same slot of the cube: can't tell", () => {
    const { alg } = otherOf("FR", NAME);
    for (let i = 0; i < 10; i++) save(alg);
    expect(used("FR", NAME)).toBeUndefined();
  });

  it("a default chosen by hand: no guess against it, and the same turns count there for other slots too", () => {
    const other = otherOf("FL", NAME);
    writeDefaultAs("f2l", "front-left", NAME, other.id);
    for (let i = 0; i < 10; i++) save(other.alg, { turned: i % 2 ? "y" : "" });
    expect(SLOTS.filter((s) => used(s, NAME))).toEqual([]);
    localStorage.clear();
    const fr = otherOf("FR", NAME);
    const third = caseOf("FR", NAME).algList.find((v) => ![key(fr.alg), key(getDefaultVariant(caseOf("FR", NAME))!.alg)].includes(key(v.alg)) && !startsRotated(key(v.alg)))!;
    writeDefaultAs("f2l", "front-right", NAME, third.id);
    for (let i = 0; i < 10; i++) save(fr.alg, { turned: i % 2 ? "y" : "", at: Date.now() + 1000 + i });
    expect(used("FR", NAME)).toBeUndefined();
  });

  it("drills set up on the cube count for their slot", () => {
    const v = otherOf("BR", NAME);
    for (let i = 0; i < 4; i++) caseList("f2l", "back-right").recordAttempt(NAME, v.id, { time: 1, hadErrors: false, at: 10 + i, onCube: algorithmMark("f2l", v.alg) });
    expect(used("BR", NAME)).toMatchObject({ turns: key(v.alg), count: 4 });
  });
});

describe("cases a review found", () => {
  it("a turn taken back before the rotation doesn't fix the slot", () => {
    const r = solveWith("R U R'", { turned: "y", gyro: "" });
    const at = r.rotations![0].after;
    const slip = ["F", "F'"].map((move) => ({ move, timestamp: 0, relativeMs: r.moves[at - 1].relativeMs, phase: "active" as const }));
    const moves = [...r.moves.slice(0, at), ...slip, ...r.moves.slice(at)];
    const slipped = { ...r, id: "slip", moves, rotations: [{ after: at + 2, t: 0, move: "y" }], cfop: computeStageBoundaries(cfopStageDetector, moves, startStateOf(r.scramble)) };
    expect(pairOf(slipped).pair).toMatchObject({ held: true, seen: [{ slot: "FR", turns: "R U R'" }] });
  });

  it("hold not known: a default starting with a rotation is the default", () => {
    const rotated = casesOf("FR").filter((c) => startsRotated(key(getDefaultVariant(c)!.alg)));
    expect(rotated.length).toBeGreaterThan(0);
    for (const c of rotated) for (let i = 0; i < 8; i++) save(getDefaultVariant(c)!.alg, { turned: i % 2 ? "y" : "" });
    for (const c of rotated) expect(used("FR", c.name)).toBeUndefined();
  });

  it("a default chosen before choices were noted is yours: neither guessed at nor mirrored over", () => {
    const { alg } = otherOf("FR", "F2L 5");
    const c = caseOf("FR", "F2L 5");
    const third = c.algList.find((v) => ![key(alg), key(getDefaultVariant(c)!.alg)].includes(key(v.alg)) && !startsRotated(key(v.alg)))!;
    caseList("f2l", "front-right").setDefault("F2L 5", third.id, "not-started");
    expect(defaultChoices("f2l", "front-right")["F2L 5"]).toBeUndefined();
    for (let i = 0; i < 10; i++) save(alg, { turned: i % 2 ? "y" : "" });
    expect(used("FR", "F2L 5")).toBeUndefined();
  });

  it("two slots with different mirrors: one accepted settles it", () => {
    const [left, back] = mirrorsOf("FR");
    let tried = 0;
    for (const c of casesOf("FR").slice(0, 20)) {
      for (const { slot, mirror } of [left, back]) {
        const name = mirrorCase("FR", c, { slot, mirror })!;
        const v = caseOf(slot, name).algList.find((x) => !startsRotated(key(x.alg)) && key(x.alg) !== key(getDefaultVariant(caseOf(slot, name))!.alg) && c.algList.some((w) => key(w.alg) === mirrorTurns(key(x.alg), mirror)));
        if (v) for (let i = 0; i < 4; i++) save(v.alg, { gyro: "" });
      }
      const offer = used("FR", c.name);
      if (!offer?.mirrorOf) continue;
      tried++;
      acceptUsed(listOf("FR"), c.name, offer);
      expect(used("FR", c.name)).toBeUndefined();
    }
    expect(tried).toBeGreaterThan(3);
  });

  it("the case window: the slot seen, the default with its rotation, and what can't be told", () => {
    const { alg } = otherOf("FR", "F2L 5");
    const { pair } = pairOf(solveWith(alg, { turned: "y", gyro: "" }));
    expect(f2lPlaces("F2L 5")(pair!)).toEqual({ slot: "FR", turns: key(alg) });
    expect(f2lPlaces("F2L 5")({ held: true, seen: [{ slot: "FL", turns: "own" }] })).toEqual({ slot: "FL", turns: null });
    // L' U' L in front left is F' U' F in front right: no saying which without the hold.
    const both = pairOf(solveWith("L' U' L"));
    expect(f2lPlaces(both.name)(both.pair!)).toEqual({ slot: null, turns: null });
  });

  it("a default starting with a rotation, done so: used in its slot", () => {
    let tried = 0;
    for (const slot of SLOTS)
      for (const c of casesOf(slot)) {
        const { alg } = getDefaultVariant(c)!;
        const start = alg.replace(/[()]/g, "").match(/^(y['2]?) (.*)$/);
        if (!start) continue;
        tried++;
        const stage = pairOf(solveWith(start[2].replace(/ y['2]?$/, ""), { turned: start[1], gyro: "y" }));
        expect(stage.name).toBe(c.name);
        expect(stage.pair!.rotated, alg).toEqual({ slot, turns: key(alg) });
        expect(f2lPlaces(c.name)(stage.pair!).rotated).toEqual({ slot, turns: key(alg) });
      }
    expect(tried).toBeGreaterThan(5);
  });

  /** A gyro solve of these parts, a rotation on its own; its pairs. */
  const pairsOf = (...parts: string[]) => {
    const moves: { move: string; timestamp: number; relativeMs: number; phase: "active" }[] = [];
    const rotations: { after: number; t: number; move: string }[] = [];
    let { frame } = toFaceTurns(parseAlg("z2"));
    for (const part of [...parts, "R U R' U R U2 R' R U R' U' R' F R2 U' R' U' R U R' F'"]) {
      const { moves: turns, frame: next } = toFaceTurns(parseAlg(part), frame);
      frame = next;
      if (/^y/.test(part)) rotations.push({ after: moves.length, t: 0, move: part });
      for (const m of turns) for (let k = 0; k < Math.abs(m.amount); k++) moves.push({ move: formatAlg([{ ...m, amount: m.amount < 0 ? -1 : 1 }]), timestamp: 0, relativeMs: moves.length * 100, phase: "active" });
    }
    const scramble = formatAlg(invert(parseAlg(moves.map((m) => m.move).join(" "))));
    const r = { id: `parts-${n++}`, method: "CFOP", scramble, moves, scrambleGrip: "", startRotation: "z2", rotations, cfop: computeStageBoundaries(cfopStageDetector, moves, startStateOf(scramble)) } as unknown as SolveRecord;
    return Object.values(solveCases(r, "CFOP")).filter((c) => c.kind === "f2l" && c.pair).map((c) => c.pair!);
  };
  const CROSS = "D F2 L2 B D2";
  const LEFT = "L' U L U2 L' U' L";

  it("turned back after the pair before: not the start of this one's algorithm", () => {
    const pairs = pairsOf(CROSS, "y", "R' U' R", "y'", LEFT);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].rotated?.turns).toBe(key("y R' U' R"));
    expect(pairs[1]).toEqual({ held: true, seen: [{ slot: "FL", turns: key(LEFT) }] });
  });

  it("turned back after a pair with the rotation inside it, or one that's no plain F2L case", () => {
    const inside = pairsOf(CROSS, "R U' R'", "y", "L' U' L", "y'", LEFT);
    expect(inside.at(-1)).toEqual({ held: true, seen: [{ slot: "FL", turns: key(LEFT) }] });
    // An Advanced F2L case: no `pair` of its own.
    let tried = 0;
    for (const c of caseList("advanced-f2l", "back-right").cases()) {
      const { alg } = getDefaultVariant(c)!;
      if (/[xyzdu]/.test(alg)) continue;
      const pairs = pairsOf(CROSS, "y", alg, "y'", LEFT);
      if (pairs.length !== 1) continue; // it did two pairs
      tried++;
      expect(pairs[0], alg).toEqual({ held: true, seen: [{ slot: "FL", turns: key(LEFT) }] });
    }
    expect(tried).toBeGreaterThan(3);
  });

  it("the same rotation again after turning back starts an algorithm, and so does one after a rotation in the cross", () => {
    const pairs = pairsOf(CROSS, "y", "R' U' R", "y'", LEFT, "y", "R U R' U' R U R'");
    expect(pairs).toHaveLength(3);
    expect(pairs[2].rotated?.turns).toBe(key("y R U R' U' R U R'"));
    const [first] = pairsOf("D F2", "y", "L2 B D2", "y'", LEFT);
    expect(first.rotated?.turns).toBe(key(`y' ${LEFT}`));
  });

  it("no hold: the only slot with exactly the turns as its default; among rotated ones the one you've drilled", () => {
    const fr = pairOf(solveWith("U' R' F R F' R U R'"));
    expect(fr.name).toBe("F2L 25");
    expect(f2lPlaces("F2L 25")(fr.pair!)).toEqual({ slot: "FR", turns: key("U' R' F R F' R U R'") });
    const [a, b] = ["y L' U' L U' L' U L U' L' U L", "y' R' U' R U' R' U R U' R' U R"];
    const stage = pairOf(solveWith(a.slice(2), { turned: "y" }));
    const slot = caseOf("FR", stage.name).algList.find((v) => key(v.alg) === key(b));
    expect(slot).toBeDefined();
    expect(f2lPlaces(stage.name)(stage.pair!).turns).not.toBe(key(a));
    caseList("f2l", "front-right").recordAttempt(stage.name, slot!.id, { time: 1, hadErrors: false });
    expect(f2lPlaces(stage.name)(stage.pair!)).toEqual({ slot: "FR", turns: key(b) });
  });

  it("no hold, no slot's algorithm: your own way; one that starts with a rotation fits its slot too", () => {
    const own = pairOf(solveWith("R U R' U' R U R' U' R U R'")).pair!;
    expect(f2lPlaces("F2L 5")({ ...own, seen: own.seen.map((s) => ({ ...s, turns: "none" })) })).toEqual({ slot: null, turns: null, own: true });
    const c = casesOf("FR").find((x) => startsRotated(key(getDefaultVariant(x)!.alg)))!;
    const { pair } = pairOf(solveWith(getDefaultVariant(c)!.alg));
    const place = f2lPlaces(c.name)(pair!);
    if (place.slot) expect(place).toEqual({ slot: "FR", turns: key(getDefaultVariant(c)!.alg) });
    else expect(place.own).toBeUndefined();
  });

  it("no gyro: a habit is counted where it was offered", () => {
    const { alg } = otherOf("FR", "F2L 5");
    let last = save(alg);
    for (let i = 0; i < 8; i++) last = save(alg, { turned: i % 2 ? "" : "y" });
    expect(used("FR", "F2L 5")).toBeDefined();
    expect(f2lPlaces("F2L 5")(pairOf(last).pair!)).toEqual({ slot: "FR", turns: key(alg) });
  });

  it("chosen by hand after an offer was accepted: yours again", () => {
    const { alg } = otherOf("FR", "F2L 5");
    for (let i = 0; i < 4; i++) save(alg, { gyro: "" });
    acceptUsed(listOf("FR"), "F2L 5", used("FR", "F2L 5")!);
    const x = getDefaultVariant(caseOf("FR", "F2L 5"))!;
    writeDefaultAs("f2l", "front-right", "F2L 5", caseOf("FR", "F2L 5").algList.find((v) => key(v.alg) !== key(x.alg))!.id);
    writeDefaultAs("f2l", "front-right", "F2L 5", x.id);
    expect(defaultChoices("f2l", "front-right")["F2L 5"]).toEqual({ chosenAt: expect.any(Number) });
  });
});

describe("the mirror to start with", () => {
  it("a mirror's mirror is the case and the turns again", () => {
    for (const slot of SLOTS)
      for (const c of casesOf(slot))
        for (const to of mirrorsOf(slot)) {
          const name = mirrorCase(slot, c, to)!;
          expect(name, `${slot} ${c.name}`).toBeTruthy();
          const back = mirrorsOf(to.slot).find((m) => m.slot === slot)!;
          expect(mirrorCase(to.slot, caseOf(to.slot, name), back)).toBe(c.name);
        }
    const [across, behind] = mirrorsOf("FR");
    expect([across.slot, behind.slot]).toEqual(["FL", "BR"]);
    expect(mirrorTurns(key("R U R'"), across.mirror)).toBe(key("L' U' L"));
    expect(mirrorTurns(key("R U R'"), behind.mirror)).toBe(key("R' U' R"));
  });

  /** An FR algorithm whose mirror is in the front-left list and isn't its default. */
  const source = () => {
    const across = mirrorsOf("FR")[0];
    for (const c of casesOf("FR"))
      for (const v of c.algList) {
        const k = key(v.alg);
        if (startsRotated(k) || k === key(getDefaultVariant(c)!.alg)) continue;
        const name = mirrorCase("FR", c, across)!;
        const there = caseOf("FL", name);
        const m = mirrorTurns(k, across.mirror);
        if (there.algList.some((w) => key(w.alg) === m) && key(getDefaultVariant(there)!.alg) !== m) return { c, v, name, turns: m };
      }
    throw new Error("none");
  };

  it("offered where you've not done the case, until you do; also once the first was accepted", () => {
    const { c, v, name, turns } = source();
    expect(used("FL", name)).toBeUndefined();
    for (let i = 0; i < 4; i++) save(v.alg, { gyro: "" });
    expect(used("FL", name)).toMatchObject({ turns, mirrorOf: { slot: "FR", caseName: c.name } });
    acceptUsed(listOf("FR"), c.name, used("FR", c.name)!);
    expect(getDefaultVariant(caseOf("FR", c.name))).toMatchObject({ learningStatus: "learned" });
    expect(used("FR", c.name)).toBeUndefined();
    const offer = used("FL", name)!;
    expect(offer.turns).toBe(turns);
    // Done there with the default once: your own data.
    save(getDefaultVariant(caseOf("FL", name))!.alg, { gyro: "" });
    expect(used("FL", name)).toBeUndefined();
  });

  it("set as default: not Learned; keep mine: gone for good", () => {
    const { v, name, turns } = source();
    for (let i = 0; i < 4; i++) save(v.alg, { gyro: "" });
    keepMine(listOf("FL"), name, used("FL", name)!);
    expect(used("FL", name)?.turns).not.toBe(turns);
    localStorage.removeItem("nact_default_choices");
    acceptUsed(listOf("FL"), name, used("FL", name)!);
    const mine = getDefaultVariant(caseOf("FL", name))!;
    expect(key(mine.alg)).toBe(turns);
    expect(mine.learningStatus).toBe("not-started");
    expect(defaultChoices("f2l", "front-left")[name]?.accepted).toEqual({ turns, mirror: true });
    expect(used("FL", name)).toBeUndefined();
  });
});

it("another way of writing an F2L algorithm keeps its hold", () => {
  for (const c of casesOf("FR")) for (const v of c.algList.slice(0, 6)) for (const t of alsoWrittenAs("f2l", c, v)) expect(startsRotated(key(t.alg))).toBe(startsRotated(key(v.alg)));
});
