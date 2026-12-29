/**
 * The puzzle the app is on (GLOSSARY: Puzzle): a 3x3 or a 2x2. What differs
 * between them and isn't a page's own business — solved, the same position,
 * the size cubecore draws.
 *
 * A 2x2's state is a cubecore State whose corners are the cube; it has no
 * centres, so "the same position" is whichever way it is turned.
 */

import { type State, applyMoves, formatAlg, invert, isPocketSolved, isSolved, pocketFacelets, parseAlg, pocketNormal, solvedState, statesEqual } from "@wodzik/cubecore/core";

export type Puzzle = "3x3" | "2x2";
export const PUZZLES: readonly Puzzle[] = ["3x3", "2x2"];
export const DEFAULT_PUZZLE: Puzzle = "3x3";

export const isPuzzle = (v: unknown): v is Puzzle => v === "3x3" || v === "2x2";

/** Layers a side, as cubecore's views and sessions say it. */
export const cubeSizeOf = (puzzle: Puzzle): 2 | 3 => (puzzle === "2x2" ? 2 : 3);
export const puzzleOfSize = (size: 2 | 3): Puzzle => (size === 2 ? "2x2" : "3x3");

/** What a record or a session without the field is: everything before 2x2s was a 3x3. */
export const puzzleOf = (thing: { puzzle?: Puzzle } | null | undefined): Puzzle => thing?.puzzle ?? DEFAULT_PUZZLE;

export const puzzleSolved = (puzzle: Puzzle, state: State): boolean => (puzzle === "2x2" ? isPocketSolved(state) : isSolved(state));

/** The same position — a 2x2, however it is turned. */
export const samePosition = (puzzle: Puzzle, a: State, b: State): boolean => (puzzle === "2x2" ? statesEqual(pocketNormal(a), pocketNormal(b)) : statesEqual(a, b));

/** Whole-cube turns to try before a 2x2 case's setup: none first, then the tilts, then each with a y. */
const HOLDS = ["", "y", "y2", "y'"].flatMap((y) => ["", "x2", "x", "x'", "z", "z'"].map((tilt) => [tilt, y].filter(Boolean).join(" "))).sort((a, b) => a.split(" ").length - b.split(" ").length);
/** How many of the bottom's four stickers are the bottom colour (a facelet text's D face: its 13th to 16th letters). */
const bottomOf = (facelets: string): number => [...facelets.slice(12, 16)].filter((c) => c === "D").length;

/**
 * A 2x2 case's setup with the bottom colour on the bottom. A 2x2 has no
 * centres, so an algorithm may leave it solved another way up — and its
 * inverse, from a cube held the usual way, then shows the case tilted
 * (yellow where white belongs). This puts the whole-cube turn that
 * straightens it in front. Unchanged when it already is, or none does.
 * A case with a corner of the bottom twisted where it sits (TCLL) has no
 * side of the bottom colour at all: the three stickers the layer shows are
 * put down then. (Not where the bottom colour's side is whole elsewhere — a
 * setup that is meant to stay tilted: that is left as it is.)
 */
export function pocketSetup(setup: string): string {
  try {
    const held = HOLDS.map((hold) => {
      const whole = [hold, setup].filter(Boolean).join(" ");
      return { whole, bottom: bottomOf(pocketFacelets(applyMoves(solvedState(), whole))) };
    });
    const made = held.find((h) => h.bottom === 4);
    if (made) return made.whole;
    const plain = pocketFacelets(applyMoves(solvedState(), setup));
    const sideMade = [0, 1, 2, 3, 4, 5].some((side) => plain.slice(side * 4, side * 4 + 4) === "DDDD");
    const twisted = sideMade ? undefined : held.find((h) => h.bottom === 3);
    if (twisted) return twisted.whole;
  } catch {
    // not moves: left as it is
  }
  return setup;
}

/** A case's setup, for the puzzle it is of. */
export const setupFor = (puzzle: Puzzle, setup: string): string => (puzzle === "2x2" ? pocketSetup(setup) : setup);

/**
 * The picture of a 2x2 case: the position before its algorithm — the
 * algorithm's own first whole-cube turns included, so a case whose algorithm
 * starts with x' is still shown as it is recognised, bottom colour down.
 */
export function pocketPictureSetup(alg: string): string {
  try {
    return pocketSetup(formatAlg(invert(parseAlg(alg))));
  } catch {
    return "";
  }
}
