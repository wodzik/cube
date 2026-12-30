/**
 * The skill trainers, on cubecore: what each one practises (a StageDef the
 * solver worker runs — exact optimal lengths, all optimal solutions), its
 * variants (slot, side…), levels (optimal move counts), mask and how "done"
 * is checked.
 *
 * Everything is written for cubecore's canonical frame (cross / first layer
 * on D, Roux blocks on L / R) and placed on the cube by a FRAME: the colour
 * you build on goes down (white by default for CFOP / ZZ — held white down,
 * green front — yellow for Roux). Scrambles are physical moves (applied
 * holding the cube white up, green front, as always); what the solver says
 * back (hints, solutions) is re-lettered for the cube as held.
 */

import type { EdgeKind, EdgeView } from "./edgeView";
import {
  type AnyStageDef,
  FACELETS,
  type Face,
  type Frame,
  type MaskRule,
  PIECE,
  type Piece,
  type State,
  type StageDef,
  type Vec3,
  applyMoves,
  checks,
  frameFor,
  invert,
  isSolved,
  isLseStage,
  solvedState,
  toFaceTurns,
  unreframe,
  view,
} from "@wodzik/cubecore/core";
import { CFOP_MASKS, CFOP_TRAINERS, type F2LSlot, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import { CMLL_CASES, ROUX_MASKS, ROUX_TRAINERS, cmll } from "@wodzik/cubecore/roux";
import { ZZ_TRAINERS } from "@wodzik/cubecore/zz";
import { type PocketColour, type PocketGoal, pocketGoalDone } from "@wodzik/cubecore/solve";
import type { TrainerType } from "../types/trainer";
import type { Puzzle } from "./puzzle";

export type Family = "cross" | "f2l" | "ll" | "roux" | "zz" | "2x2";

export const FAMILIES: { id: Family; label: string }[] = [
  { id: "cross", label: "Cross+" },
  { id: "f2l", label: "F2L" },
  { id: "ll", label: "LL" },
  { id: "roux", label: "Roux" },
  { id: "zz", label: "ZZ" },
  { id: "2x2", label: "2x2" },
];
/** A puzzle's families: the 2x2 has its own one, the 3x3 the rest. */
export const familiesOf = (puzzle: Puzzle) => FAMILIES.filter((f) => (f.id === "2x2") === (puzzle === "2x2"));

export interface Variants {
  /** Label in the header ("Slot", "Side"…). */
  label: string;
  options: readonly (readonly [value: string, label: string])[];
  default: string;
}

export interface TrainerDef {
  id: TrainerType;
  family: Family;
  label: string;
  /** What to do, shown while solving ({v} = the variant's label). */
  goal: string;
  variants?: Variants;
  /** Optimal-length levels (null: none — random cases, F2L from scramble / CMLL). */
  levels: { min: number; max: number; default: number } | null;
  /** The solver stage (null: no exact solver — F2L with 3+ slots). */
  stage: (variant: string, slots: readonly F2LSlot[]) => AnyStageDef | null;
  mask: (variant: string, slots: readonly F2LSlot[]) => MaskRule;
  /** Moves counted in slice turns (M = 1) — Roux. */
  stm?: boolean;
  /**
   * A step of a 2x2 solve (cubecore's 2x2 goals, not a solver stage): made
   * wherever on the cube it is made — a 2x2 has no centres — so the cube is
   * shown as it is, not held by a frame; the frame only carries the colour.
   */
  pocket?: PocketGoal;
  /** An edge-orientation step: which orientation, the edge view it shows until one is chosen, and (EOLR) UL / UR's own pieces in both colours. */
  edges?: { kind: EdgeKind; view: EdgeView; sides?: boolean };
  /** A step with both Roux blocks built: the cube is shown held with them at the sides, wherever the M slice has left the centres. */
  blocksAtSides?: boolean;
}

/** 2x2 steps: in the chosen colour, or in whichever comes first. */
const POCKET_COLOURS: Variants = { label: "Colour", options: [["colour", "chosen"], ["any", "any"]], default: "colour" };
const noStage = () => null;
const allInColour = (): MaskRule => () => "regular";

/** The colour a 2x2 step is made in (null: any): the trainer's colour is carried as the frame's bottom. */
export const pocketColour = (variant: string, frame: Frame): PocketColour => (variant === "any" ? null : frame.face.D);

/** The slots as a trainer offers them: the front two, then the back two (round the cube: solveCases F2L_SLOTS). */
export const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BR", "BL"];
const SLOT_VARIANTS: Variants = { label: "Slot", options: SLOTS.map((s) => [s, s] as const), default: "FR" };
const PAIRS = [["FR+FL", "FR+FL"], ["FR+BR", "FR+BR"], ["FL+BL", "FL+BL"], ["BR+BL", "BR+BL"], ["FR+BL", "FR+BL"], ["FL+BR", "FL+BR"]] as const;
const SIDES: Variants = { label: "Square", options: [["front", "front"], ["back", "back"]], default: "front" };
const groupsOf = (cases: readonly { group: string }[]) => ["all", ...new Set(cases.map((c) => c.group))];
const CMLL_GROUPS = ["all", ...new Set(CMLL_CASES.map((c) => c.group).filter((g) => g !== "Solved"))];

/** The four edges of the cross, and the edge and corner of each slot: what a stage over them is made of. */
export const CROSS: readonly Piece[] = [PIECE.DR, PIECE.DF, PIECE.DL, PIECE.DB];
export const SLOT_PIECES: Record<F2LSlot, readonly [Piece, Piece]> = {
  FR: [PIECE.FR, PIECE.DFR],
  FL: [PIECE.FL, PIECE.DLF],
  BL: [PIECE.BL, PIECE.DBL],
  BR: [PIECE.BR, PIECE.DRB],
};

/** Roux second block, its last pair: the first block, DR and the other square stay. */
export function sbLastSlot(last: "front" | "back"): StageDef {
  const fb = [PIECE.DL, PIECE.FL, PIECE.BL, PIECE.DLF, PIECE.DBL];
  const square = { front: [PIECE.FR, PIECE.DFR], back: [PIECE.BR, PIECE.DRB] };
  const other = last === "front" ? "back" : "front";
  return {
    name: `roux-sb-ls-${last}`,
    pieces: [...fb, PIECE.DR, ...square[other], ...square[last]],
    groups: [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]],
    keep: [0, 1, 2, 3, 4, 5, 6, 7],
  };
}

/**
 * F2L of chosen slots: the cross stays; the other slots either stay solved
 * too ("solved" — they're occupied) or are free (their pieces anywhere, the
 * slots usable while pairing), then only the cross and these slots count.
 */
export function f2lStage(slots: readonly F2LSlot[], free = false): StageDef {
  const order = SLOTS.filter((s) => slots.includes(s));
  const rest = free ? [] : SLOTS.filter((s) => !slots.includes(s));
  const pieces = [...CROSS, ...order.flatMap((s) => SLOT_PIECES[s]), ...rest.flatMap((s) => SLOT_PIECES[s])];
  const trained = order.length * 2;
  return {
    name: `f2l${free ? "-free" : ""}-${order.join("")}`,
    pieces,
    groups: Array.from({ length: trained }, (_, i) => [0, 1, 2, 3, 4 + i]),
    keep: [0, 1, 2, 3, ...Array.from({ length: rest.length * 2 }, (_, i) => 4 + trained + i)],
  };
}
export const f2lKeep = (slots: readonly F2LSlot[], free = false): Piece[] => (free ? [] : SLOTS.filter((s) => !slots.includes(s)).flatMap((s) => SLOT_PIECES[s]));

const inSlot = (slots: readonly F2LSlot[]) => {
  const at = { FR: [1, 1], FL: [-1, 1], BR: [1, -1], BL: [-1, -1] } as const;
  return (p: readonly number[]) => slots.some((s) => p[0] === at[s][0] && p[2] === at[s][1]);
};

export const TRAINERS: readonly TrainerDef[] = [
  { id: "cross", family: "cross", label: "Cross", goal: "Solve the cross!", levels: { min: 1, max: 8, default: 5 }, stage: () => CFOP_TRAINERS.cross(), mask: () => CFOP_MASKS.cross },
  {
    id: "xcross",
    family: "cross",
    label: "XCross",
    goal: "Solve the cross + {v} pair!",
    variants: SLOT_VARIANTS,
    levels: { min: 2, max: 10, default: 7 },
    stage: (v) => CFOP_TRAINERS.xcross(v as F2LSlot),
    mask: (v) => stageMaskRule(CFOP_TRAINERS.xcross(v as F2LSlot)),
  },
  {
    id: "xxcross",
    family: "cross",
    label: "XXCross",
    goal: "Solve the cross + {v} pairs!",
    variants: { label: "Slots", options: PAIRS, default: "FR+FL" },
    levels: { min: 3, max: 10, default: 7 },
    stage: (v) => CFOP_TRAINERS.xxcross(...(v.split("+") as [F2LSlot, F2LSlot])),
    mask: (v) => stageMaskRule(CFOP_TRAINERS.xxcross(...(v.split("+") as [F2LSlot, F2LSlot]))),
  },
  {
    id: "pair",
    family: "cross",
    label: "Pair",
    goal: "Form the {v} pair (cross stays)!",
    variants: SLOT_VARIANTS,
    levels: { min: 1, max: 9, default: 5 },
    stage: (v) => CFOP_TRAINERS.pair(v as F2LSlot),
    mask: (v) => stageMaskRule(CFOP_TRAINERS.pair(v as F2LSlot)),
  },
  {
    id: "f2l",
    family: "f2l",
    label: "Slots",
    goal: "Insert the {v} (cross stays)!",
    variants: { label: "Other slots", options: [["solved", "solved"], ["free", "free"]], default: "solved" },
    levels: null,
    // Exact solutions only while it's small enough to search (1–2 slots).
    stage: (v, slots) => (slots.length <= 2 ? f2lStage(slots, v === "free") : null),
    mask: (v, slots) => {
      const trained = inSlot(slots);
      // The other slots: solved → faded; free → not part of it (grey, like the last layer).
      return (_f, c) =>
        c.kind === "center" || (c.kind === "edge" && c.pos[1] === -1) || (c.pos[1] <= 0 && trained(c.pos)) ? "regular" : c.pos[1] <= 0 && v !== "free" ? "dim" : "ignored";
    },
  },
  {
    id: "oll",
    family: "ll",
    label: "OLL",
    goal: "Orient the last layer!",
    variants: { label: "Cases", options: groupsOf(OLL_CASES).map((g) => [g, g] as const), default: "all" },
    levels: null,
    stage: () => null,
    mask: () => CFOP_MASKS.oll,
  },
  {
    id: "pll",
    family: "ll",
    label: "PLL",
    goal: "Permute the last layer (and AUF)!",
    variants: { label: "Cases", options: groupsOf(PLL_CASES).map((g) => [g, g] as const), default: "all" },
    levels: null,
    stage: () => null,
    mask: () => CFOP_MASKS.pll,
  },
  { id: "fs", family: "roux", label: "FS", goal: "Build the {v} first square!", variants: SIDES, levels: { min: 2, max: 6, default: 4 }, stage: (v) => ROUX_TRAINERS.fs(v as "front"), mask: (v) => stageMaskRule(ROUX_TRAINERS.fs(v as "front")), stm: true },
  { id: "fb", family: "roux", label: "FB", goal: "Build the first block (left 1×2×3)!", levels: { min: 3, max: 8, default: 6 }, stage: () => ROUX_TRAINERS.fb(), mask: () => ROUX_MASKS.fb, stm: true },
  {
    id: "fbdr",
    family: "roux",
    label: "FB+DR",
    goal: "Finish the first block + DR edge!",
    variants: { ...SIDES, label: "Solved FS" },
    levels: { min: 2, max: 7, default: 5 },
    stage: (v) => ROUX_TRAINERS.fbdr(v as "front"),
    mask: (v) => stageMaskRule(ROUX_TRAINERS.fbdr(v as "front")),
    stm: true,
  },
  {
    id: "sb-ls",
    family: "roux",
    label: "SB last slot",
    goal: "Finish the second block — the {v} pair!",
    variants: { label: "Last pair", options: [["front", "front"], ["back", "back"]], default: "front" },
    levels: { min: 2, max: 9, default: 6 },
    stage: (v) => sbLastSlot(v as "front"),
    mask: (v) => stageMaskRule(sbLastSlot(v as "front")),
    stm: true,
  },
  { id: "ss", family: "roux", label: "SS", goal: "Solve the {v} second square (FB stays)!", variants: SIDES, levels: { min: 3, max: 10, default: 7 }, stage: (v) => ROUX_TRAINERS.ss(v as "front"), mask: (v) => stageMaskRule(ROUX_TRAINERS.ss(v as "front")), stm: true },
  {
    id: "cmll",
    family: "roux",
    label: "CMLL",
    goal: "Recognise and solve the CMLL case!",
    variants: { label: "Cases", options: CMLL_GROUPS.map((g) => [g, g === "all" ? "all" : g] as const), default: "all" },
    levels: null,
    stage: () => null,
    mask: () => ROUX_MASKS.cmll,
    stm: true,
  },
  { id: "eolr", family: "roux", label: "EOLR", goal: "Orient the edges and prepare UL / UR!", levels: { min: 3, max: 10, default: 6 }, stage: () => ROUX_TRAINERS.eolr(), mask: () => cornersSolved(ROUX_MASKS.eo), stm: true, edges: { kind: "lse", view: "colours", sides: true }, blocksAtSides: true },
  { id: "lse", family: "roux", label: "LSE", goal: "Solve the last six edges (M / U)!", levels: { min: 3, max: 12, default: 8 }, stage: () => ROUX_TRAINERS.lse(), mask: () => cornersSolved(ROUX_MASKS.lse), stm: true, blocksAtSides: true },
  { id: "eoline", family: "zz", label: "EOLine", goal: "Orient every edge and place DF + DB!", levels: { min: 2, max: 9, default: 5 }, stage: () => ZZ_TRAINERS.eoline(), mask: () => eoMask(ZZ_TRAINERS.eoline()), edges: { kind: "zz", view: "orientation" } },
  { id: "eocross", family: "zz", label: "EOCross", goal: "Solve the cross with every edge oriented!", levels: { min: 3, max: 10, default: 6 }, stage: () => ZZ_TRAINERS.eocross(), mask: () => eoMask(ZZ_TRAINERS.eocross()), edges: { kind: "zz", view: "orientation" } },
  {
    id: "zz-block",
    family: "zz",
    label: "Block",
    goal: "Build the {v} block (R U L only)!",
    variants: { label: "Block", options: [["left", "left"], ["right", "right"]], default: "left" },
    levels: { min: 3, max: 10, default: 6 },
    stage: (v) => ZZ_TRAINERS.block(v as "left"),
    mask: (v) => stageMaskRule(ZZ_TRAINERS.block(v as "left")),
  },
];

/** The last six edges: the U corners are solved by then, and shown as they are (dimmed, a white one reads as grey). */
function cornersSolved(rule: MaskRule): MaskRule {
  return (f, c) => (c.kind === "corner" && c.pos[1] === 1 ? "regular" : rule(f, c));
}

/** EO stages: the stage's pieces in colour, the other edges as orientation material (drawn by the edge view: logic/edgeView). */
function eoMask(def: AnyStageDef): MaskRule {
  const base = stageMaskRule(def);
  return (f, c) => {
    const s = base(f, c);
    return s === "regular" || c.kind !== "edge" ? s : "oriented";
  };
}

export const POCKET_TRAINERS: readonly TrainerDef[] = [
  { id: "2x2-face", family: "2x2", label: "Face", goal: "Make {v} face!", variants: POCKET_COLOURS, levels: { min: 1, max: 5, default: 3 }, stage: noStage, mask: allInColour, pocket: "face" },
  { id: "2x2-layer", family: "2x2", label: "Layer", goal: "Make {v} layer!", variants: POCKET_COLOURS, levels: { min: 1, max: 7, default: 4 }, stage: noStage, mask: allInColour, pocket: "layer" },
  { id: "2x2-solve", family: "2x2", label: "Solve", goal: "Solve the cube!", levels: { min: 1, max: 11, default: 6 }, stage: noStage, mask: allInColour, pocket: "solved" },
];

export const trainerById = (id: string): TrainerDef | undefined => [...TRAINERS, ...POCKET_TRAINERS].find((t) => t.id === id);

/** Colours to build on: the face whose colour goes down (home colour scheme). */
export const BOTTOM_COLOURS: readonly (readonly [Face, string, string])[] = [
  ["U", "White", "#f4f4f5"],
  ["D", "Yellow", "#facc15"],
  ["F", "Green", "#22c55e"],
  ["B", "Blue", "#3b82f6"],
  ["R", "Red", "#ef4444"],
  ["L", "Orange", "#f97316"],
];
export const DEFAULT_BOTTOM: Record<Family, Face> = { cross: "U", f2l: "U", ll: "U", zz: "U", roux: "D", "2x2": "U" };

/** How the cube is held for `bottom` down: green in front when it can be, else white (U). */
export function frameForBottom(bottom: Face): Frame {
  return frameFor(bottom, bottom === "F" || bottom === "B" ? "U" : "F");
}

/**
 * Is the practised step done (state: the cube's physical state)? F2L and
 * CMLL checked right here; the solver stages say it with distance 0 (see
 * the page — asked of the worker).
 */
export function doneLocally(def: TrainerDef, state: State, frame: Frame, variant = "", slots: readonly F2LSlot[] = SLOTS): boolean | null {
  if (def.pocket) return pocketGoalDone(state, def.pocket, pocketColour(variant, frame));
  if (def.id === "f2l") {
    const s = view(state, frame);
    // Free other slots: the cross and the chosen pairs; else the whole F2L.
    return variant === "free" ? checks.crossSolved(s) && slots.every((slot) => checks.pairSolved(s, slot)) : checks.f2lSolved(s);
  }
  if (def.id === "cmll") return cmll(view(state, frame));
  if (def.id === "oll") {
    const s = view(state, frame);
    return checks.f2lSolved(s) && checks.topOriented(s);
  }
  if (def.id === "pll") return isSolved(state);
  return null;
}

/**
 * A random OLL / PLL case of the group ("all": any), with random AUFs — for
 * OLL a random permutation too (as it comes in a solve) — as the physical
 * state for the cube held in `frame`.
 */
export function llCase(kind: "oll" | "pll", group: string, frame: Frame): { state: State; caseId: string } {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
  const auf = () => pick(["", "U", "U2", "U'"]);
  const kase = pick((kind === "oll" ? OLL_CASES : PLL_CASES).filter((c) => group === "all" || c.group === group));
  const solution = kind === "oll" ? `${auf()} ${kase.alg} ${auf()} ${pick(PLL_CASES).alg} ${auf()}` : `${auf()} ${kase.alg} ${auf()}`;
  // As face turns (rotations in the algorithms become the grip): the centres stay home.
  const turns = toFaceTurns(solution).moves;
  return { state: unreframe(applyMoves(solvedState(), invert(turns)), frame), caseId: kase.id };
}

const LL_EDGES: readonly Piece[] = [PIECE.UF, PIECE.UR, PIECE.UB, PIECE.UL, PIECE.DF, PIECE.DB];

// Kociemba piece ids → the cubie's position (sum of its faces' normals).
const EDGE_NAMES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];
const CORNER_NAMES = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const NORMAL: Record<string, Vec3> = Object.fromEntries(FACELETS.filter((f) => f.index % 9 === 4).map((f) => [f.face, f.normal]));
const posOf = (p: Piece): string =>
  [...(p.kind === "edge" ? EDGE_NAMES : CORNER_NAMES)[p.id]].reduce<number[]>((v, c) => v.map((x, k) => x + NORMAL[c][k]), [0, 0, 0]).join(",");

/** A mask for the stage (canonical frame): its pieces and the centres in colour, the rest grey. */
export function stageMaskRule(def: AnyStageDef): MaskRule {
  const pieces = new Set((isLseStage(def) ? LL_EDGES : def.pieces).map(posOf));
  return (_f, cubie) => (cubie.kind === "center" || pieces.has(cubie.pos.join(",")) ? "regular" : "ignored");
}
