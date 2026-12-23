/**
 * Slices read from a smart cube's moves alone, without the gyroscope.
 *
 * A cube reports an M as its two face turns (R L') while its centres turn —
 * and the turns after it by the centres' new places. The two halves of a
 * slice come at one moment (10–30 ms apart, measured); nobody turns two
 * opposite faces that close together by hand. So: two opposite faces turned
 * the same way within PAIR_MS are a slice, and the centres' turn that goes
 * with it is written as a rotation — the same thing the gyroscope would have
 * said — for cubecore's heldTokens to read the rest of the solve by.
 *
 * Wide moves and regrips can't be told this way: a wide r is one face turn
 * (L), a y no move at all. That takes the gyroscope (logic/solveRotations).
 *
 * PURE FUNCTIONS.
 */

import { IDENTITY_GRIP, type RotationRecord, type TimedMove, heldMove, rotateGrip } from "@wodzik/cubecore/bluetooth";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";

/** The two face turns of one slice come within this (ms). */
export const PAIR_MS = 60;
/**
 * A slice half turn made of four face turns in any order (R R L' L'): all within this (ms). Tight:
 * the four are an R2 L2 as well, and that by hand takes longer.
 */
export const HALF_MS = 120;
/** Two opposite faces turned as a slice's would be, this close (ms) but not within PAIR_MS: can't be told. */
export const UNSURE_MS = 400;

const AXIS: Record<string, string> = { R: "x", L: "x", U: "y", D: "y", F: "z", B: "z" };
const effect = (alg: string) => applyMoves(solvedState(), alg).join();
let SLICES: Map<string, string> | null = null;

/** The slice the face turns and the centres' rotation amount to ("M", "S2"), or null. */
function sliceOf(alg: string): string | null {
  SLICES ??= new Map(["M", "E", "S"].flatMap((s) => [s, `${s}'`, `${s}2`]).map((m) => [effect(m), m]));
  return SLICES.get(effect(alg)) ?? null;
}

/**
 * The centres' turns that go with the slices among `moves` (reported face
 * turns), as rotations for heldTokens. `slices`: which of M, E, S to read.
 * Null: a pair that may be a slice or not (UNSURE_MS) — one slice read and
 * its way back not would letter the rest of the solve wrong, so none is read.
 */
export function sliceRotations(moves: readonly TimedMove[], slices: readonly string[]): RotationRecord[] | null {
  const out: RotationRecord[] = [];
  let grip = IDENTITY_GRIP;
  for (let i = 0; i < moves.length; ) {
    let read = 0;
    for (const [n, within] of [[4, HALF_MS], [2, PAIR_MS]] as const) {
      const group = moves.slice(i, i + n);
      if (group.length < n || group.at(-1)!.t - group[0].t > within) continue;
      if (new Set(group.map((m) => AXIS[m.move[0]])).size !== 1 || new Set(group.map((m) => m.move[0])).size !== 2) continue;
      const letters = group.map((m) => heldMove(m.move, grip));
      const axis = AXIS[letters[0][0]];
      const turn = (n === 4 ? [`${axis}2`] : [axis, `${axis}'`]).find((r) => {
        const slice = sliceOf([...letters, r].join(" "));
        return slice !== null && slices.includes(slice[0]);
      });
      if (!turn) continue;
      out.push({ after: i + n, t: group.at(-1)!.t, move: turn });
      grip = rotateGrip(grip, turn);
      read = n;
      break;
    }
    if (!read && i + 1 < moves.length) {
      const [a, b] = [moves[i], moves[i + 1]];
      const pair = [a, b].map((m) => heldMove(m.move, grip));
      const axis = AXIS[pair[0][0]];
      const sliceLike = pair[0][0] !== pair[1][0] && AXIS[pair[1][0]] === axis && [axis, `${axis}'`].some((r) => slices.includes(sliceOf([...pair, r].join(" "))?.[0] ?? ""));
      if (sliceLike && b.t - a.t <= UNSURE_MS) return null;
    }
    i += read || 1;
  }
  return out;
}
