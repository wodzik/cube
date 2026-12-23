/**
 * The algorithm you really use for an F2L case in one slot, as you see it
 * (ADR 11).
 *
 * The slot is known in a drill, and in a solve whose holds the gyro recorded:
 * there it's 4 of the last 5 uses, as for the last layer. Otherwise the turns
 * alone fit up to four slots, and only a habit tells: the same turns for the
 * case wherever the pair was on the cube mean it's turned to one slot first.
 *
 * A slot you've not done the case in starts from the mirror of what you do in
 * another one.
 */

import { type Face, type Move, applyMoves, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeF2L } from "@wodzik/cubecore/cfop";
import type { DefaultChoices } from "../services/defaultChoices";
import type { AlgorithmCase } from "../types/algorithm";
import { algorithmKey, startsRotated, turnsKey } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";
import type { PairDone } from "./solveCases";
import { type CaseUse, type UsedAlgorithm, ENOUGH, drillUses, latestUses, mostOf, offered, usedAlgorithm } from "./usedAlgorithm";

/** One time the case came up in a solve: where the pair was on the cube, and how it was done. */
export interface PairUse {
  at: number;
  slot: F2LSlot;
  readonly pair: PairDone;
}

/** The case in one slot's list. */
export interface SlotCase {
  kase: AlgorithmCase;
  choices: DefaultChoices;
}
export type SlotCases = Partial<Record<F2LSlot, SlotCase>>;

/** Which slot it's taken for when several fit: the front ones first. */
const ORDER: readonly F2LSlot[] = ["FR", "FL", "BL", "BR"];

// ─── how the case was done in a slot ───

/** Solves without a known hold it takes to tell … */
const GUESS_FROM = 8;
/** … of the latest … */
const GUESS_LAST = 10;
/** … with the pair in at least this many slots of the cube, this share of them done alike. */
const GUESS_SLOTS = 2;
const GUESS_SHARE = 0.8;

const defaultKey = (c: SlotCase) => algorithmKey("f2l", getDefaultVariant(c.kase)?.alg ?? "");
const turnsIn = (p: PairUse, slot: F2LSlot) => p.pair.seen.find((s) => s.slot === slot)?.turns;

/** The slot whose default, chosen by hand, the turns are: that's where it was done. */
const chosenSlot = (p: PairUse, slots: SlotCases) =>
  ORDER.find((s) => {
    const c = slots[s];
    return c?.choices.chosenAt !== undefined && turnsIn(p, s) === defaultKey(c);
  });

interface SlotUses {
  uses: CaseUse[];
  /** Told by habit. */
  guess: { turns: string; count: number; of: number } | null;
}

function slotUses(slot: F2LSlot, slots: SlotCases, pairs: readonly PairUse[]): SlotUses {
  const uses: CaseUse[] = [...drillUses("f2l", slots[slot]!.kase)];
  const open: PairUse[] = [];
  for (const p of pairs) {
    const at = p.pair.held ? p.pair.seen[0]?.slot : chosenSlot(p, slots);
    if (at === slot) uses.push({ at: p.at, turns: turnsIn(p, slot)! });
    else if (!p.pair.held && !at) open.push(p);
  }
  // A default chosen by hand isn't argued with by a guess.
  return { uses, guess: slots[slot]!.choices.chosenAt === undefined ? guess(slot, slots, open) : null };
}

function guess(slot: F2LSlot, slots: SlotCases, open: readonly PairUse[]): SlotUses["guess"] {
  if (open.length < GUESS_FROM) return null;
  const known = new Map(ORDER.map((s) => [s, new Set(slots[s]?.kase.algList.map((v) => algorithmKey("f2l", v.alg)))]));
  const latest = open
    .filter((p) => p.pair.seen.some((s) => known.get(s.slot)!.has(s.turns)))
    .sort((a, b) => b.at - a.at)
    .slice(0, GUESS_LAST);
  if (latest.length < GUESS_FROM) return null;
  // The same turns from whichever side: one name for the four.
  const alike = (p: PairUse) => p.pair.seen.map((s) => `${s.slot} ${s.turns}`).sort()[0];
  const [most, count] = mostOf(latest.map(alike));
  if (count < latest.length * GUESS_SHARE) return null;
  const done = latest.filter((p) => alike(p) === most);
  if (new Set(done.map((p) => p.slot)).size < GUESS_SLOTS) return null;
  const seenIn = ORDER.find((s) => known.get(s)!.has(turnsIn(done[0], s) ?? null));
  return seenIn === slot ? { turns: turnsIn(done[0], slot)!, count, of: latest.length } : null;
}

/** What the uses say; null: nothing, or the default already. */
function usedIn(slot: F2LSlot, slots: SlotCases, { uses, guess }: SlotUses): UsedAlgorithm | null {
  const { kase, choices } = slots[slot]!;
  const used = usedAlgorithm("f2l", kase, uses, choices);
  if (used || !guess || latestUses("f2l", kase, uses, choices).length >= ENOUGH) return used;
  const variant = offered("f2l", kase, guess.turns, choices);
  return variant && { variant, ...guess };
}

// ─── the mirror ───

const LEFT_RIGHT: Partial<Record<Face, Face>> = { L: "R", R: "L" };
const FRONT_BACK: Partial<Record<Face, Face>> = { F: "B", B: "F" };
type Mirror = typeof LEFT_RIGHT;

/** The slots a slot mirrors, the one beside it first. */
export const mirrorsOf = (slot: F2LSlot): { slot: F2LSlot; mirror: Mirror }[] =>
  [LEFT_RIGHT, FRONT_BACK].map((mirror) => {
    const faces = [...slot].map((f) => mirror[f as Face] ?? f);
    return { slot: ORDER.find((s) => faces.every((f) => s.includes(f)))!, mirror };
  });

const mirrored = (moves: readonly Move[], mirror: Mirror): Move[] => invert(moves.map((m) => ({ ...m, family: mirror[m.family as Face] ?? m.family }))).reverse();

const mirrorNames = new Map<string, string | null>();
/** The case a case becomes in the mirrored slot (another number: the pieces are mirrored too). */
export function mirrorCase(slot: F2LSlot, kase: AlgorithmCase, to: { slot: F2LSlot; mirror: Mirror }): string | null {
  const id = `${slot}|${to.slot}|${kase.name}`;
  let name = mirrorNames.get(id);
  if (name === undefined) {
    name = null;
    // (Any of its algorithms tells; one of your own can be mistyped.)
    for (const v of kase.algList) {
      if (!v.builtIn || algorithmKey("f2l", v.alg) === null) continue;
      const turns = mirrored(toFaceTurns(parseAlg(v.alg)).moves, to.mirror);
      const found = recognizeF2L(applyMoves(solvedState(), invert(turns)), to.slot);
      if (!found || found === "solved") continue;
      name = found.id;
      break;
    }
    if (kase.algList.some((v) => v.builtIn)) mirrorNames.set(id, name);
  }
  return name;
}

export const mirrorTurns = (turns: string, mirror: Mirror): string => turnsKey(mirrored(parseAlg(turns), mirror), "as-held");

// ─── both ───

/** A case's uses and lists, read when asked for. */
export interface F2LSource {
  slots(caseName: string): SlotCases;
  pairs(caseName: string): readonly PairUse[];
}

export function f2lUsed(slot: F2LSlot, caseName: string, from: F2LSource): UsedAlgorithm | null {
  const slots = from.slots(caseName);
  const own = slots[slot];
  if (!own) return null;
  const here = slotUses(slot, slots, from.pairs(caseName));
  const used = usedIn(slot, slots, here);
  if (used) return used;
  if (here.guess || own.choices.chosenAt !== undefined || latestUses("f2l", own.kase, here.uses, own.choices).length) return null;
  for (const other of mirrorsOf(slot)) {
    const name = mirrorCase(slot, own.kase, other);
    const theirs = name ? from.slots(name) : {};
    const there = theirs[other.slot];
    if (!name || !there) continue;
    const turns = there.choices.accepted && there.choices.accepted === defaultKey(there) ? there.choices.accepted : usedIn(other.slot, theirs, slotUses(other.slot, theirs, from.pairs(name)))?.turns;
    if (!turns || startsRotated(turns)) continue;
    const mirror = mirrorTurns(turns, other.mirror);
    const variant = offered("f2l", own.kase, mirror, own.choices);
    if (variant) return { variant, turns: mirror, count: 0, of: 0, mirrorOf: { slot: other.slot, caseName: name } };
  }
  return null;
}

export const SLOT_NAME: Record<F2LSlot, string> = { FR: "front right", FL: "front left", BL: "back left", BR: "back right" };
