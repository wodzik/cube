import { describe, expect, it } from "bun:test";
import { applyMoves, isPocketSolved, pocketFacelets, solvedState } from "@wodzik/cubecore/core";
import { POCKET_FIRST_SOLVE, SUNE, SWAP } from "../pocketAcademy";
import { POCKET_GUIDES, guideById } from "./index";
import type { GuideCase } from "./types";

const cases = (guideId: string): GuideCase[] => guideById(guideId)!.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === "cases" ? b.cases : [])));
const plain = (alg: string) => alg.replace(/[()]/g, "");

/** A picture as it is read: the top's four stickers and each side's top and bottom pair, white down. */
function read(setup: string) {
  const f = pocketFacelets(applyMoves(solvedState(), setup));
  const [U, R, F, D, L, B] = [0, 4, 8, 12, 16, 20].map((i) => f.slice(i, i + 4));
  return { top: { backLeft: U[0], backRight: U[1], frontLeft: U[2], frontRight: U[3] }, sides: { front: F, right: R, back: B, left: L }, bottom: D };
}
const YELLOW = "D";
const WHITE = "U";
const pair = (side: string, row: "top" | "bottom") => (row === "top" ? side.slice(0, 2) : side.slice(2));
const headlights = (setup: string, row: "top" | "bottom") =>
  Object.entries(read(setup).sides)
    .filter(([, s]) => pair(s, row)[0] === pair(s, row)[1])
    .map(([name]) => name);

describe("the 2x2's guides", () => {
  it("every case's algorithm solves its picture; nothing is offered to try on a cube", () => {
    for (const guide of POCKET_GUIDES)
      for (const c of cases(guide.id)) {
        expect(isPocketSolved(applyMoves(solvedState(), `${c.demo.setup} ${c.demo.alg}`)), `${guide.id}/${c.id}`).toBe(true);
        expect(c.demo.tryOnCube).toBeUndefined();
        expect(plain(c.alg).trim().split(/\s+/).join(" ")).toBe(c.demo.alg);
      }
  });

  it("the first solve's stages are explained where they say, and the guide sends to each", () => {
    for (const stage of POCKET_FIRST_SOLVE) {
      const guide = guideById(stage.guide.id)!;
      const section = guide.sections.find((s) => s.id === stage.guide.section)!;
      expect(section.blocks.some((b) => b.kind === "stage" && b.stageId === stage.id)).toBe(true);
    }
    for (const guide of POCKET_GUIDES) for (const id of guide.prerequisites ?? []) expect(guideById(id)).toBeDefined();
  });

  it("the first layer's three ways in are told by where white points", () => {
    const at = (id: string) => read(cases("2x2-first-solve").find((c) => c.id === id)!.demo.setup!);
    expect(at("insert-right").sides.right[0]).toBe(WHITE); // the right side's front top sticker
    expect(at("insert-front").sides.front[1]).toBe(WHITE); // the front's right top sticker
    expect(at("insert-up").top.frontRight).toBe(WHITE);
  });

  it("Sune's picture: one yellow up, at the front-left; A + B's: headlights on the left alone", () => {
    const sune = read(cases("2x2-first-solve").find((c) => c.id === "sune")!.demo.setup!);
    expect(Object.entries(sune.top).filter(([, c]) => c === YELLOW).map(([at]) => at)).toEqual(["frontLeft"]);
    expect(headlights(cases("2x2-first-solve").find((c) => c.id === "swap")!.demo.setup!, "top")).toEqual(["left"]);
  });

  it("Ortega's top: yellow up where each case says", () => {
    const up = (id: string) => Object.entries(read(cases("2x2-ortega").find((c) => c.id === id)!.demo.setup!).top).filter(([, c]) => c === YELLOW).map(([at]) => at);
    const sides = (id: string) => read(cases("2x2-ortega").find((c) => c.id === id)!.demo.setup!).sides;
    expect(up("oll-sune")).toEqual(["frontLeft"]);
    expect(up("oll-anti-sune")).toEqual(["backRight"]);
    expect(sides("oll-anti-sune").right[0]).toBe(YELLOW); // the corner in front of it, on the right
    expect(up("oll-pi")).toEqual([]);
    expect(pair(sides("oll-pi").left, "top")).toBe(YELLOW + YELLOW);
    expect(up("oll-p")).toEqual(["backRight", "frontRight"]);
    expect(pair(sides("oll-p").left, "top")).toBe(YELLOW + YELLOW);
    expect(up("oll-l")).toEqual(["backLeft", "frontRight"]);
    expect(sides("oll-l").front[0]).toBe(YELLOW);
    expect(up("oll-t")).toEqual(["backRight", "frontRight"]);
    expect([sides("oll-t").front[0], sides("oll-t").back[1]]).toEqual([YELLOW, YELLOW]);
    expect(up("oll-h")).toEqual([]);
    expect([pair(sides("oll-h").front, "top"), pair(sides("oll-h").back, "top")]).toEqual([YELLOW + YELLOW, YELLOW + YELLOW]);
  });

  it("Ortega's last step: headlights where each case says", () => {
    const of = (id: string) => {
      const setup = cases("2x2-ortega").find((c) => c.id === id)!.demo.setup!;
      return [headlights(setup, "top"), headlights(setup, "bottom")];
    };
    const ALL = ["front", "right", "back", "left"];
    expect(of("pbl-adj")).toEqual([["front"], ALL]);
    expect(of("pbl-opp")).toEqual([[], ALL]);
    expect(of("pbl-adj-adj")).toEqual([["front"], ["front"]]);
    expect(of("pbl-adj-opp")).toEqual([["front"], []]);
    expect(of("pbl-opp-adj")).toEqual([[], ["front"]]);
    expect(of("pbl-opp-opp")).toEqual([[], []]);
  });
});

describe("the first solve's rules get there", () => {
  const TOP = ["", "U", "U2", "U'"];
  /** Every cube with the first layer made (white down) the two algorithms can leave. */
  function reachable(algs: string[]): string[] {
    const seen = new Map<string, string>([["z2", pocketFacelets(applyMoves(solvedState(), "z2"))]]);
    const byPicture = new Set(seen.values());
    const queue = ["z2"];
    while (queue.length) {
      const at = queue.shift()!;
      for (const next of [...algs, "U"]) {
        const moves = `${at} ${next}`;
        const picture = pocketFacelets(applyMoves(solvedState(), moves));
        if (byPicture.has(picture)) continue;
        byPicture.add(picture);
        seen.set(moves, picture);
        queue.push(moves);
      }
    }
    return [...seen.keys()];
  }
  const yellowUp = (setup: string) => Object.values(read(setup).top).filter((c) => c === YELLOW).length;

  it("the top: count, hold as the line says, Sune — three at most, whichever hold fits", () => {
    const worst = (setup: string, left: number): boolean => {
      const n = yellowUp(setup);
      if (n === 4) return true;
      if (left === 0) return false;
      expect([0, 1, 2]).toContain(n);
      // Turning the whole cube is turning the top first, as far as the top goes: the first layer stays whole.
      const holds = TOP.map((u) => `${setup} ${u}`).filter((s) => {
        const r = read(s);
        return n === 1 ? r.top.frontLeft === YELLOW : n === 0 ? r.sides.left[1] === YELLOW : r.sides.front[0] === YELLOW;
      });
      expect(holds.length).toBeGreaterThan(0);
      return holds.every((s) => worst(`${s} ${SUNE}`, left - 1));
    };
    const all = reachable([SUNE, plain(SWAP)]);
    expect(all.length).toBeGreaterThan(100);
    for (const setup of all) expect(worst(setup, 3), setup).toBe(true);
  });

  it("the corners: headlights on the left and A + B; none: once from anywhere first", () => {
    const home = (setup: string) => TOP.some((u) => isPocketSolved(applyMoves(solvedState(), `${setup} ${u}`)));
    for (const setup of reachable([plain(SWAP)])) {
      const lights = headlights(setup, "top");
      if (lights.length === 4) {
        expect(home(setup)).toBe(true);
        continue;
      }
      const held = (s: string) => TOP.map((u) => `${s} ${u}`).filter((x) => headlights(x, "top").join() === "left");
      if (lights.length === 1) {
        for (const s of held(setup)) expect(home(`${s} ${plain(SWAP)}`)).toBe(true);
        continue;
      }
      expect(lights).toEqual([]);
      const after = `${setup} ${plain(SWAP)}`;
      expect(headlights(after, "top").length).toBe(1);
      for (const s of held(after)) expect(home(`${s} ${plain(SWAP)}`)).toBe(true);
    }
  });
});
