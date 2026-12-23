/**
 * The last layer with four algorithms — what the guide and the drill promise
 * of a first solve: each look's one required algorithm, repeated by the rule
 * given, finishes that look from every case.
 */

import { describe, expect, it } from "bun:test";
import { type State, applyMoves, checks, formatAlg, invert, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { FOUR_LOOK_LL_CORNERS_FIRST } from "./academy";

const TURNS = ["", "U", "U2", "U'"];
const step = (id: string) => FOUR_LOOK_LL_CORNERS_FIRST.steps.find((s) => s.id === id)!;
const plain = (alg: string) => alg.replace(/[()]/g, "");
const alg = (stepId: string, id: string) => plain(step(stepId).algs.find((a) => a.id === id)!.alg);
const turn = (s: State, ...algs: string[]) => algs.reduce((x, a) => (a ? applyMoves(x, a) : x), s);
/** The case an algorithm solves. */
const caseOf = (a: string) => turn(solvedState(), formatAlg(invert(parseAlg(a))));
const yellowUp = (s: State, facelet: number) => s[facelet] < 9;
/** The most goes the rule can take (every hold it allows, every time); Infinity: it can get stuck. */
function goes(s: State, done: (s: State) => boolean, a: string, holds: (s: State) => State[], depth = 0): number {
  if (done(s)) return depth;
  if (depth > 4) return Infinity;
  const held = holds(s);
  return held.length ? Math.max(...held.map((h) => goes(turn(h, a), done, a, holds, depth + 1))) : Infinity;
}
const anyAngle = (s: State) => TURNS.map((t) => turn(s, t));

describe("a first solve's last layer: one required algorithm a look", () => {
  it("is Sune, the adjacent-edges flip, A + B and Ua", () => {
    expect(FOUR_LOOK_LL_CORNERS_FIRST.steps.map((s) => s.algs.filter((a) => a.required).map((a) => a.id))).toEqual([["sun"], ["oll28"], ["a-plus-b"], ["ua"]]);
  });

  it("look 1: Sune held by the count of yellow corners orients them in at most three goes", () => {
    const [frontLeftUp, frontLeftFront, frontLeftLeft] = [6, 18, 38];
    const holds = (s: State) =>
      anyAngle(s).filter((h) => {
        const count = [0, 2, 6, 8].filter((f) => yellowUp(h, f)).length;
        return count === 1 ? yellowUp(h, frontLeftUp) : count === 0 ? yellowUp(h, frontLeftLeft) : count === 2 && yellowUp(h, frontLeftFront);
      });
    for (const a of step("co").algs) expect(goes(caseOf(plain(a.alg)), checks.topCornersOriented, alg("co", "sun"), holds)).toBeLessThanOrEqual(3);
  });

  it("look 2: the adjacent flip from any angle makes all four two opposite, and two opposite two adjacent", () => {
    const flip = alg("eo", "oll28");
    const flipped = (s: State) => [7, 5, 1, 3].map((f) => (yellowUp(s, f) ? "" : "x")); // front, right, back, left
    const adjacentHeld = (s: State) => anyAngle(s).filter((h) => flipped(h).join(",") === "x,x,,");
    const holds = (s: State) => (flipped(s).filter(Boolean).length === 2 && adjacentHeld(s).length ? adjacentHeld(s) : anyAngle(s));
    for (const [id, most] of [["oll28", 1], ["oll57", 2], ["oll20", 3]] as const) {
      expect(goes(caseOf(alg("eo", id)), checks.topOriented, flip, holds)).toBe(most);
    }
  });

  it("look 3: with no headlights, A + B from any angle leaves headlights; B + A from any angle places the corners", () => {
    const [ab, ba] = [alg("cp", "a-plus-b"), alg("cp", "b-plus-a")];
    const diagonal = caseOf(ba);
    for (const t of TURNS) {
      expect(checks.llCornersPermuted(turn(diagonal, t, ba))).toBe(true);
      expect(anyAngle(turn(diagonal, t, ab)).some((h) => checks.llCornersPermuted(turn(h, ab)))).toBe(true);
    }
  });

  it("look 4: Ua with the bar at the back solves in one or two goes; with no bar, from any angle a bar appears", () => {
    const ua = alg("epll", "ua");
    const side = (facelet: number) => Math.floor(facelet / 9);
    const barAtBack = (s: State) => anyAngle(s).filter((h) => side(h[45]) === side(h[46]) && side(h[46]) === side(h[47]));
    const holds = (s: State) => (barAtBack(s).length ? barAtBack(s) : anyAngle(s));
    for (const [id, most] of [["ua", 1], ["ub", 2], ["h", 3], ["z", 3]] as const) {
      expect(goes(caseOf(alg("epll", id)), checks.solvedUpToAuf, ua, holds)).toBeLessThanOrEqual(most);
    }
  });
});
