/**
 * Blindfolded on a 2x2 (GLOSSARY: BLD): the letters to remember for a 2x2
 * state — Old Pochmann corners (cubecore's memo), buffer ULB.
 *
 * A 2x2 has no centres, so the letters need a way up to be read in: the cube
 * as it is held when the memo starts. A smart 2x2 reads its turns from the
 * corner at the bottom, back, left, which never moves — so that corner is
 * home in every state the app has of it, and the hold is the app's own
 * picture of the cube. The seven other corners are what there is to solve.
 */

import { type State, isPocketSolved, pocketState } from "@wodzik/cubecore/core";
import { CORNER_BUFFER, type LetterScheme, SCHEMES, formatMemo, letterAt, memo, swapToTarget } from "@wodzik/cubecore/bld";

export type PocketScheme = keyof typeof SCHEMES;

export interface PocketMemo {
  letters: string[];
  /** In pairs, as memo is written: "QU SR N". */
  text: string;
  /** The sticker each letter shoots to. */
  targets: number[];
  /** The buffer sticker's letter (never shot to). */
  buffer: string;
}

export function pocketMemo(state: State, scheme: PocketScheme = "speffz"): PocketMemo {
  // (As the picture shows it: a state's centres mean nothing on a 2x2, and the letters must not follow them.)
  const m = memo(pocketState(state), { scheme: SCHEMES[scheme] as LetterScheme });
  return { letters: m.corners, text: formatMemo(m.corners), targets: m.cornerTargets, buffer: letterAt(SCHEMES[scheme] as LetterScheme, CORNER_BUFFER) };
}

/** Does shooting to every target, in order, solve the cube? (What the letters promise; for tests.) */
export function pocketMemoSolves(state: State, targets: readonly number[]): boolean {
  let s = state;
  for (const t of targets) s = swapToTarget(s, "corner", t);
  return isPocketSolved(s);
}
