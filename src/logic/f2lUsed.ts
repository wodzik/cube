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
import { algorithmKey, startsRotated, turnsKey, turnsOnly } from "./algorithmTurns";
import { getDefaultVariant } from "./algGroupConfig";
import type { PairDone, PairSeen } from "./solveCases";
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
  /** You chose its default yourself (not one offered here). */
  byHand: boolean;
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
const chosenSlot = (pair: PairDone, slots: SlotCases) =>
  ORDER.find((s) => {
    const c = slots[s];
    return !!c?.byHand && pair.seen.find((x) => x.slot === s)?.turns === turnsOnly(defaultKey(c) ?? "");
  });

const lists = (slots: SlotCases) => new Map(ORDER.map((s) => [s, new Set(slots[s]?.kase.algList.map((v) => algorithmKey("f2l", v.alg)))]));
/** The slot it's taken for by the turns alone; undefined: no slot's algorithm. */
const likelySlot = (pair: PairDone, known: ReturnType<typeof lists>) => ORDER.find((s) => pair.seen.some((x) => x.slot === s && known.get(s)!.has(x.turns)));

/** Where a pair was done and with which of the slot's algorithms (null: your own way); `slot` null: can't be told. */
export interface PairPlace {
  slot: F2LSlot | null;
  turns: string | null;
  /** No slot's algorithm, whichever it was. */
  own?: true;
  /** It's also an algorithm of the slot it was seen in before a rotation, one starting with it. */
  rotated?: PairSeen;
}

/** Tells where each of a case's pairs was done. */
export function pairPlaces(slots: SlotCases, pairs: readonly PairUse[]): (pair: PairDone) => PairPlace {
  const known = lists(slots);
  const inSlots = ORDER.filter((s) => slots[s]);
  let habit: PairSeen | null | undefined;
  const habitual = () => (habit ??= inSlots.flatMap((s) => slotUses(s, slots, pairs).guess ?? []).map((g) => ({ slot: g.slot, turns: g.turns }))[0] ?? null);
  return (pair) => {
    if (pair.held) {
      const [seen] = pair.seen;
      if (!seen) return { slot: null, turns: null };
      const rotated = pair.rotated && known.get(pair.rotated.slot)!.has(pair.rotated.turns) ? pair.rotated : undefined;
      return { slot: seen.slot, turns: known.get(seen.slot)!.has(seen.turns) ? seen.turns : null, ...(rotated ? { rotated } : {}) };
    }
    const by = chosenSlot(pair, slots);
    if (by) return { slot: by, turns: defaultKey(slots[by]!) };
    const often = habitual();
    if (often && pair.seen.some((s) => s.slot === often.slot && s.turns === turnsOnly(often.turns))) return often;
    // Turns after a rotation look the same to the cube: an algorithm starting with one fits too …
    const fits = pair.seen.flatMap((s) => {
      const c = slots[s.slot];
      const like = c?.kase.algList.filter((v) => turnsOnly(algorithmKey("f2l", v.alg) ?? "") === s.turns) ?? [];
      return c && like.length ? [{ slot: s.slot, turns: s.turns, c, like }] : [];
    });
    if (!fits.length) return { slot: null, turns: null, own: true };
    // … but the only slot that has exactly these turns, as its default, is where they were made.
    const exact = fits.filter((f) => known.get(f.slot)!.has(f.turns));
    const fit = fits.length === 1 ? fits[0] : exact.length === 1 && exact[0].turns === defaultKey(exact[0].c) ? exact[0] : null;
    if (!fit) return { slot: null, turns: null };
    // Which of the slot's: the default, the plain one, the one you've drilled, or the only one.
    const keys = [...new Set(fit.like.map((v) => algorithmKey("f2l", v.alg)!))];
    const drilled = fit.like.find((v) => v.times.length);
    const turns =
      keys.find((k) => k === defaultKey(fit.c)) ?? keys.find((k) => k === fit.turns) ?? (drilled ? algorithmKey("f2l", drilled.alg) : keys.length === 1 ? keys[0] : null);
    return turns ? { slot: fit.slot, turns } : { slot: null, turns: null };
  };
}

interface SlotUses {
  uses: CaseUse[];
  /** Told by habit. */
  guess: { slot: F2LSlot; turns: string; count: number; of: number } | null;
}

function slotUses(slot: F2LSlot, slots: SlotCases, pairs: readonly PairUse[]): SlotUses {
  const uses: CaseUse[] = [...drillUses("f2l", slots[slot]!.kase)];
  const open: PairUse[] = [];
  for (const p of pairs) {
    const { rotated } = p.pair;
    // (The default done as it's written, from its rotation on: that says it's used, though the slot after it counts the turns.)
    if (rotated?.slot === slot && rotated.turns === defaultKey(slots[slot]!)) uses.push({ at: p.at, turns: rotated.turns });
    const at = p.pair.held ? p.pair.seen[0]?.slot : chosenSlot(p.pair, slots);
    if (at === slot) uses.push({ at: p.at, turns: p.pair.held ? turnsIn(p, slot)! : defaultKey(slots[slot]!)! });
    else if (!p.pair.held && !at) open.push(p);
  }
  // A default chosen by hand isn't argued with by a guess.
  return { uses, guess: slots[slot]!.byHand ? null : guess(slot, slots, open) };
}

function guess(slot: F2LSlot, slots: SlotCases, open: readonly PairUse[]): SlotUses["guess"] {
  if (open.length < GUESS_FROM) return null;
  const known = lists(slots);
  const latest = open
    .filter((p) => likelySlot(p.pair, known))
    .sort((a, b) => b.at - a.at)
    .slice(0, GUESS_LAST);
  if (latest.length < GUESS_FROM) return null;
  // The same turns from whichever side: one name for the four.
  const alike = (p: PairUse) => p.pair.seen.map((s) => `${s.slot} ${s.turns}`).sort()[0];
  const [most, count] = mostOf(latest.map(alike));
  if (count < latest.length * GUESS_SHARE) return null;
  const done = latest.filter((p) => alike(p) === most);
  if (new Set(done.map((p) => p.slot)).size < GUESS_SLOTS) return null;
  if (likelySlot(done[0].pair, known) !== slot) return null;
  // The default's turns: it's the default, whether or not it starts with a rotation.
  const turns = turnsIn(done[0], slot)!;
  const mine = defaultKey(slots[slot]!) ?? "";
  return { slot, turns: turns === turnsOnly(mine) ? mine : turns, count, of: latest.length };
}

/** What the uses say; null: nothing, or the default already. */
function usedIn(slot: F2LSlot, slots: SlotCases, { uses, guess }: SlotUses): UsedAlgorithm | null {
  const { kase, choices } = slots[slot]!;
  const used = usedAlgorithm("f2l", kase, uses, choices);
  if (used || !guess || latestUses("f2l", kase, uses, choices).length >= ENOUGH) return used;
  const variant = offered("f2l", kase, guess.turns, choices);
  return variant && { variant, turns: guess.turns, count: guess.count, of: guess.of };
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
  if (here.guess || own.byHand || latestUses("f2l", own.kase, here.uses, own.choices).length) return null;
  for (const other of mirrorsOf(slot)) {
    const name = mirrorCase(slot, own.kase, other);
    const theirs = name ? from.slots(name) : {};
    const there = theirs[other.slot];
    if (!name || !there) continue;
    const { accepted } = there.choices;
    const turns = accepted && !accepted.mirror && accepted.turns === defaultKey(there) ? accepted.turns : usedIn(other.slot, theirs, slotUses(other.slot, theirs, from.pairs(name)))?.turns;
    if (!turns || startsRotated(turns)) continue;
    const mirror = mirrorTurns(turns, other.mirror);
    if (mirror === defaultKey(own)) return null; // that's the one already: not on to the next slot's
    const variant = offered("f2l", own.kase, mirror, own.choices);
    if (variant) return { variant, turns: mirror, count: 0, of: 0, mirrorOf: { slot: other.slot, caseName: name } };
  }
  return null;
}

export const SLOT_NAME: Record<F2LSlot, string> = { FR: "front right", FL: "front left", BL: "back left", BR: "back right" };
