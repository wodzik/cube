/**
 * Edge view (GLOSSARY): how the edges of an edge-orientation exercise are drawn — in their own colours, or coloured
 * by whether each is oriented. And the hold of a last-six-edges case: its blocks at the sides, whatever the M slice
 * has done to the centres.
 *
 * Two kinds of orientation:
 *  - "lse" (Roux: EO4A, EOLR): the six edges of the M slice and UL / UR, with both blocks built. An M-slice edge is
 *    oriented when its U/D-colour sticker lies on the axis the U/D-colour centres are on; UL / UR when it faces up.
 *  - "zz" (EOLine, EOCross): all twelve, on the F/B axis — an edge is oriented when R, L, U, D and half turns of
 *    F, B can solve it.
 */

import { CORNER_FACELETS, EDGE_FACELETS, FRAMES, type Frame, IDENTITY_FRAME, MASK_STATES, type Mask, type MaskState, type State, applyMoves, invert, parseAlg, reframe, solvedState } from "@wodzik/cubecore/core";

export type EdgeView = "colours" | "orientation";
export type EdgeKind = "lse" | "zz";

/** Edge places as cubecore numbers them: UR UF UL UB DR DF DL DB FR FL BL BR. */
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** The blocks: the edges M and U never move, and the D corners. */
const BLOCK_FACELETS = [DR, DL, FR, FL, BL, BR].flatMap((e) => [...EDGE_FACELETS[e]]).concat([4, 5, 6, 7].flatMap((c) => [...CORNER_FACELETS[c]]));
const LSE_PLACES = [UF, UB, DF, DB, UL, UR];
/** The sticker an edge's orientation is read from, at each place and of each piece: U/D, or F/B in the middle layer. */
const REFERENCE = new Set(EDGE_FACELETS.map((f) => f[0]));
const X_TURNS = ["", "x", "x2", "x'"].map((x) => parseAlg(x));
const onUD = (facelet: number) => facelet < 9 || (facelet >= 27 && facelet < 36);
const blocksAtHome = (s: State) => BLOCK_FACELETS.every((f) => s[f] === f);

/**
 * How a cube with both blocks built is held to see them at the sides: `frame`, turned about its L–R axis to where
 * the blocks are (the centres are where the M slice left them). `frame` itself when the blocks aren't built.
 */
export function blocksHomeFrame(state: State, frame: Frame): Frame {
  const held = reframe(state, frame);
  for (const x of X_TURNS) {
    // (The cube as held, turned whole: its stickers keep the names they have in `frame`.)
    const turned = x.length ? applyMoves(held, x) : held;
    if (!blocksAtHome(turned)) continue;
    // The hold that sees the cube's own stickers where that turn has put them.
    return x.length ? (FRAMES.find((g) => turned.every((sticker, i) => state[g.map[i]] === frame.map[sticker])) ?? frame) : frame;
  }
  return frame;
}

export interface SeenEdge {
  /** The piece's two stickers, as the cube's own home facelets (what a mask is indexed by). */
  stickers: [number, number];
  /** Which of the two shows the orientation: the U/D-colour one ("lse"). */
  reference: 0 | 1;
  oriented: boolean;
  /** UL or UR's own piece ("lse"): EOLR looks for these two. */
  side: boolean;
}

/** The six last edges of a cube held in `frame` (blocks down at the sides, or turned about L–R), or null when the blocks aren't built. */
export function lseEdges(state: State, frame: Frame): SeenEdge[] | null {
  const held = reframe(state, frame);
  // (The cube turned so the blocks are at home, its stickers still named as in `frame`: the centres are then off.)
  const s = X_TURNS.map((x) => (x.length ? applyMoves(held, x) : held)).find(blocksAtHome);
  if (!s) return null;
  const centresOnUD = onUD(s[4]);
  return LSE_PLACES.map((place) => {
    const [a, b] = EDGE_FACELETS[place];
    const up = onUD(s[a]);
    const side = place === UL || place === UR;
    const piece = [s[a], s[b]];
    return {
      stickers: [frame.map[piece[0]], frame.map[piece[1]]],
      reference: up ? 0 : 1,
      oriented: side || centresOnUD ? up : !up,
      side: [UL, UR].some((p) => EDGE_FACELETS[p].includes(piece[0])),
    };
  });
}

/** All twelve edges of a cube held in `frame`, oriented or not on its F/B axis. */
export function zzEdges(state: State, frame: Frame): SeenEdge[] {
  const s = reframe(state, frame);
  return EDGE_FACELETS.map(([a, b]) => ({ stickers: [frame.map[s[a]], frame.map[s[b]]], reference: 0, oriented: REFERENCE.has(s[a]), side: false }));
}

/** The two colours of "By orientation", on every skin (hooks/useCubeLook): lighter than the cube's own green and red. */
export const EDGE_ORIENTED = "#4ade80";
export const EDGE_MISORIENTED = "#fb5a72";
export const EDGE_MASK_COLOURS = { oriented: EDGE_ORIENTED, misoriented: EDGE_MISORIENTED };

const code = (s: MaskState) => MASK_STATES.indexOf(s);
/** A misoriented edge has a colour of its own from cubecore 0.2.12; before it, it is shown in its own colours. */
export const MISORIENTED_DRAWN = (MASK_STATES as readonly string[]).includes("misoriented");
const MISORIENTED = (MISORIENTED_DRAWN ? "misoriented" : "regular") as MaskState;

/**
 * `base` with the edges of an edge-orientation exercise drawn as `view` asks, for the cube as it is now:
 *  - "colours": own colours — of the six last edges only the U/D-colour sticker unless `whole` (the other is grey:
 *    it says nothing of the orientation);
 *  - "orientation": an oriented edge in the mask's "oriented" colour, a misoriented one in its "misoriented".
 * With `sides` UL's and UR's own pieces are whole and in their colours in both (EOLR places them).
 * With "zz" only edges that `base` doesn't already show in colour are touched: the stage's own stay whole.
 */
export function edgeViewMask(base: Mask, state: State, frame: Frame, kind: EdgeKind, view: EdgeView, sides = false, whole = false): Mask {
  // (The ZZ stage's own edges — the line's, the cross's — are placed by colour: `base` shows them whole, and so they stay in either view.)
  const edges = kind === "lse" ? lseEdges(state, frame) : zzEdges(state, frame).filter((e) => base[e.stickers[0]] !== code("regular"));
  if (!edges) return base;
  const mask = new Uint8Array(base);
  for (const e of edges) {
    const both = (s: MaskState) => e.stickers.forEach((f) => (mask[f] = code(s)));
    // (EOLR orients the edges while it places UL and UR: those two are looked for by colour, whatever the view.)
    if (sides && e.side) both("regular");
    else if (view === "orientation") both(e.oriented ? "oriented" : MISORIENTED);
    else if (kind === "zz" || whole) both("regular");
    else {
      mask[e.stickers[e.reference]] = code("regular");
      mask[e.stickers[1 - e.reference]] = code("ignored");
    }
  }
  return mask;
}

/** An algorithm set that is an edge-orientation exercise: which orientation, the edge view it shows until one is chosen, and whether UL and UR's own pieces are placed too (shown whole). */
export interface SetEdges {
  kind: EdgeKind;
  view: EdgeView;
  sides?: boolean;
}
const SET_EDGES: Record<string, SetEdges> = { eo4a: { kind: "lse", view: "colours" }, eolr: { kind: "lse", view: "colours", sides: true } };
export const edgesOfSet = (groupId: string): SetEdges | undefined => SET_EDGES[groupId];

/**
 * The mask of a set's case in an edge view: the set's own mask with the edges as they are where the case starts —
 * the case's own setup, or what the algorithm undoes (so each algorithm of such a case shows its own good and bad
 * ones). Undefined when it can't be read.
 */
export function setCaseMask(base: Mask, setup: string | null, alg: string, edges: SetEdges, view: EdgeView, whole: boolean): Mask | undefined {
  try {
    const start = applyMoves(solvedState(), setup != null ? parseAlg(setup) : invert(parseAlg(alg)));
    return edgeViewMask(base, start, IDENTITY_FRAME, edges.kind, view, !!edges.sides, whole);
  } catch {
    return undefined;
  }
}
