import { describe, expect, it } from "bun:test";
import { EDGE_FACELETS, FRAMES, IDENTITY_FRAME, MASK_STATES, applyMoves, buildMask, invert, parseAlg, solvedState, unreframe, view } from "@wodzik/cubecore/core";
import { ROUX_MASKS } from "@wodzik/cubecore/roux";
import { MISORIENTED_DRAWN, blocksHomeFrame, edgeViewMask, lseEdges, zzEdges } from "./edgeView";

/** How a misoriented edge is drawn: in its own state from cubecore 0.2.12. */
const bad: string = MISORIENTED_DRAWN ? "misoriented" : "regular";
import { frameForBottom } from "./trainerCatalog";
import eo4a from "../algs/eo4a.json";

const after = (alg: string) => applyMoves(solvedState(), parseAlg(alg));
const before = (alg: string) => applyMoves(solvedState(), invert(parseAlg(alg)));

describe("zzEdges", () => {
  it("only quarter turns of F and B change an edge's orientation", () => {
    const bad = (alg: string) => zzEdges(after(alg), IDENTITY_FRAME).filter((e) => !e.oriented).length;
    expect(["", "R", "U", "L", "D", "F2", "B2", "R U L D F2 B2 R' U2"].map(bad)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(["F", "B'", "F B", "F R F"].map(bad)).toEqual([4, 4, 8, 2]);
  });
  it("in another hold, on that hold's F/B axis", () => {
    const frame = frameForBottom("R");
    const bad = (alg: string) => zzEdges(unreframe(after(alg), frame), frame).filter((e) => !e.oriented).length;
    expect(["R U L D", "F"].map(bad)).toEqual([0, 4]);
  });
});

describe("lseEdges", () => {
  const bad = (alg: string) => lseEdges(after(alg), IDENTITY_FRAME)?.filter((e) => !e.oriented).length;
  it("is null without the blocks", () => {
    expect(lseEdges(after("R"), IDENTITY_FRAME)).toBeNull();
  });
  it("U turns change nothing; an M turn leaves the centres off and every edge still oriented to them", () => {
    expect(["", "U", "U2 M2 U'", "M", "M'", "M U2 M'"].map(bad)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("M U M' misorients four", () => {
    expect(bad("M U M'")).toBe(4);
    expect(bad("M' U M")).toBe(4);
  });
  it("every EO4A algorithm starts with misoriented edges and ends with none", () => {
    for (const c of eo4a as { name: string; algList: { alg: string }[] }[])
      for (const { alg } of c.algList) {
        const start = lseEdges(before(alg), IDENTITY_FRAME);
        expect(start, `${c.name}: ${alg}`).not.toBeNull();
        const count = start!.filter((e) => !e.oriented).length;
        expect([2, 4, 6], `${c.name}: ${alg}`).toContain(count);
        // Every algorithm of a case starts from the same number of them.
        expect(count, `${c.name}: ${alg}`).toBe(lseEdges(before(c.algList[0].alg), IDENTITY_FRAME)!.filter((e) => !e.oriented).length);
      }
    expect(lseEdges(solvedState(), IDENTITY_FRAME)!.every((e) => e.oriented)).toBe(true);
  });
  it("names the U/D-colour sticker and UL / UR's own pieces", () => {
    const edges = lseEdges(after("M' U M"), IDENTITY_FRAME)!;
    for (const e of edges) expect(e.stickers[e.reference] < 9 || (e.stickers[e.reference] >= 27 && e.stickers[e.reference] < 36)).toBe(true);
    expect(edges.filter((e) => e.side).length).toBe(2);
  });
});

describe("blocksHomeFrame", () => {
  it("turns the hold to where the blocks are, about L–R", () => {
    const frame = frameForBottom("D");
    const home = unreframe(after("M U M2"), frame);
    expect(blocksHomeFrame(home, frame)).toBe(frame);
    // The same cube with its centres put home by a whole turn: the blocks are in front, and it is held turned back.
    const turned = unreframe(applyMoves(after("M"), parseAlg("x")), frame);
    const held = blocksHomeFrame(turned, frame);
    expect(held).not.toBe(frame);
    expect(held.face.L).toBe(frame.face.L);
    // Seen in that hold, the blocks are down at the sides: the left one's D sticker of DL is on the bottom.
    expect(view(turned, held)[EDGE_FACELETS[6][0]]).toBe(view(home, frame)[EDGE_FACELETS[6][0]]);
    for (const k of ["", "x", "x2", "x'"]) {
      const any = unreframe(applyMoves(after("M2 U M' U2"), parseAlg(k)), frame);
      const g = blocksHomeFrame(any, frame);
      expect(g.face.L).toBe(frame.face.L);
      expect([4, 6, 8, 9, 10, 11].flatMap((e) => [...EDGE_FACELETS[e]]).map((f) => view(any, g)[f])).toEqual([4, 6, 8, 9, 10, 11].flatMap((e) => [...EDGE_FACELETS[e]]).map((f) => frame.map[f]));
    }
    expect(lseEdges(turned, frame)).not.toBeNull();
    expect(blocksHomeFrame(after("R U"), IDENTITY_FRAME)).toBe(IDENTITY_FRAME);
    expect(FRAMES.includes(held)).toBe(true);
  });
});

describe("edgeViewMask", () => {
  const base = buildMask(ROUX_MASKS.eo);
  const states = (m: Uint8Array, stickers: number[]) => stickers.map((f) => MASK_STATES[m[f]]);
  it("zz: the stage's own edges (the cross's) stay whole and in their colours in either view; the other eight take the view's", () => {
    const cross = buildMask((_f, c) => (c.kind === "edge" && c.pos[1] === -1 ? "regular" : c.kind === "edge" ? "oriented" : "ignored"));
    const state = after("F R U");
    for (const view of ["colours", "orientation"] as const) {
      const m = edgeViewMask(cross, state, IDENTITY_FRAME, "zz", view);
      const edges = zzEdges(state, IDENTITY_FRAME);
      const own = edges.filter((e) => cross[e.stickers[0]] === MASK_STATES.indexOf("regular"));
      expect(own.length).toBe(4);
      for (const e of own) expect(states(m, e.stickers)).toEqual(["regular", "regular"]);
      for (const e of edges.filter((x) => !own.includes(x)))
        expect(states(m, e.stickers) as string[]).toEqual(view === "colours" ? ["regular", "regular"] : e.oriented ? ["oriented", "oriented"] : [bad, bad]);
    }
  });
  it("colours: only the U/D-colour sticker of the six, both of UL / UR's with sides", () => {
    const state = after("M' U M");
    const edges = lseEdges(state, IDENTITY_FRAME)!;
    const plain = edgeViewMask(base, state, IDENTITY_FRAME, "lse", "colours");
    for (const e of edges) expect(states(plain, e.stickers)).toEqual(e.reference === 0 ? ["regular", "ignored"] : ["ignored", "regular"]);
    const withSides = edgeViewMask(base, state, IDENTITY_FRAME, "lse", "colours", true);
    for (const e of edges.filter((x) => x.side)) expect(states(withSides, e.stickers)).toEqual(["regular", "regular"]);
    const sidesByOrientation = edgeViewMask(base, state, IDENTITY_FRAME, "lse", "orientation", true);
    for (const e of edges) expect(states(sidesByOrientation, e.stickers) as string[]).toEqual(e.side ? ["regular", "regular"] : e.oriented ? ["oriented", "oriented"] : [bad, bad]);
    const whole = edgeViewMask(base, state, IDENTITY_FRAME, "lse", "colours", false, true);
    for (const e of edges) expect(states(whole, e.stickers)).toEqual(["regular", "regular"]);
  });
  it("orientation: oriented edges in the one colour, misoriented in their own", () => {
    const state = after("M' U M");
    const m = edgeViewMask(base, state, IDENTITY_FRAME, "lse", "orientation");
    for (const e of lseEdges(state, IDENTITY_FRAME)!) expect(states(m, e.stickers) as string[]).toEqual(e.oriented ? ["oriented", "oriented"] : [bad, bad]);
  });
  it("leaves the mask alone without the blocks", () => {
    expect(edgeViewMask(base, after("R"), IDENTITY_FRAME, "lse", "orientation")).toBe(base);
  });
});
