/**
 * The puzzle the app is on (GLOSSARY: Puzzle): a 3x3 or a 2x2. What differs
 * between them and isn't a page's own business — solved, the same position,
 * the size cubecore draws.
 *
 * A 2x2's state is a cubecore State whose corners are the cube; it has no
 * centres, so "the same position" is whichever way it is turned.
 */

import { type State, isPocketSolved, isSolved, pocketNormal, statesEqual } from "@wodzik/cubecore/core";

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
