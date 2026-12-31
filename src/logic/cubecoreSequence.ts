/**
 * Following a target sequence (scramble or algorithm) with cubecore's
 * SequenceTracker — the same engine the <cube-scramble> / <cube-alg-practice>
 * elements run, so the session's verdict and what the bar shows agree.
 *
 * Tracking is by cube STATE from where the cube was when the target was set
 * (not from a solved cube): half turns as quarters either way, opposite
 * faces in any order, slices / wide moves / rotations as the face turns a
 * smart cube reports, and `frame` for how the cube is held at the start
 * (after an algorithm with a net rotation).
 *
 * PURE FUNCTIONS — recomputed from the move log on demand (cheap: a few
 * dozen moves).
 */

import { FACES, FRAMES, type Frame, IDENTITY_FRAME, type TurnArrow, type Vec3, apply, type SequenceProgress, SequenceTracker, type State, formatAlg, formatMove, invert, parseAlg, simplify, solvedState } from "@wodzik/cubecore/core";
import type { Orientation } from "../types/cube";
import { finalOrientationAfterAlg, rotationsMade, stripLeadingRotations } from "./moveParser";

export type { SequenceProgress };

/** Where a target is followed from: the cube's state and grip when it was set. */
export interface SequenceTarget {
  start: State;
  frame: Frame;
  /** The cube is a smart 2x2: followed by the turns it reports — R, U and F only (GLOSSARY: Reported turns). */
  pocket?: boolean;
}

/** act's Orientation (logical position → physical face there) as a cubecore frame. */
export function orientationToFrame(o?: Orientation): Frame {
  if (!o) return IDENTITY_FRAME;
  return FRAMES.find((f) => FACES.every((face) => f.face[face] === o[face])) ?? IDENTITY_FRAME;
}

export function sequenceTarget(start?: State | null, orientation?: Orientation, pocket = false): SequenceTarget {
  return { start: start ?? solvedState(), frame: orientationToFrame(orientation), ...(pocket ? { pocket } : {}) };
}

/**
 * `target` as the cube that follows it reports its turns: a smart 2x2's (`size` 2) by its reported turns, any other's as
 * written. The same target where it already is so — a target is set before a cube may have connected, and followed by
 * the one there at its first move.
 */
export function targetFor(target: SequenceTarget, size: number | undefined): SequenceTarget {
  const pocket = size === 2;
  if (pocket === !!target.pocket) return target;
  const { pocket: _was, ...rest } = target;
  return pocket ? { ...rest, pocket } : rest;
}

/**
 * The target as it is followed from its first move, where that differs from the one set: by the cube that made the
 * move (`size`; one that connected after the target was set), and from where the cube was before it (`before`: a move
 * replayed, made before the target was set). Null: as set.
 */
export function targetAtFirstMove(target: SequenceTarget, size: number | undefined, before: State | null | undefined): SequenceTarget | null {
  const as = targetFor(target, size);
  return before || as !== target ? { ...as, start: before ?? as.start } : null;
}

export interface TrackedProgress extends SequenceProgress {
  /** Went off the path at some point (even if fixed since). */
  hadErrors: boolean;
  /**
   * The slip: the turns that took the cube off the sequence since its last matching point (`undo`, the other way
   * round), in the letters the sequence is written in there — for a picture that follows the written moves, where
   * the cube's own R may by now be another layer (after a wide move or a rotation), and with its slices (R' L as
   * its M). Empty when on track.
   */
  slip: string[];
}

/** Progress through `notation` after `moves` (face turns as reported, e.g. "R", "U'"); null for an empty target. */
export function sequenceProgress(notation: string, target: SequenceTarget, moves: readonly string[]): TrackedProgress | null {
  if (!notation.trim()) return null;
  const tracker = new SequenceTracker(notation, target.start, { frame: target.frame, pocket: target.pocket });
  let hadErrors = false;
  for (const m of moves) for (const move of parseAlg(m)) hadErrors = tracker.push(move).undo.length > 0 || hadErrors;
  const progress = tracker.progress;
  // (Turns made after the last move are no slip of the sequence: the picture stays as it ended.)
  const slip = progress.tokens.every((t) => t === "done") ? [] : invert(progress.undoHeld).map(formatMove);
  return { ...progress, hadErrors, slip };
}

/**
 * A turn arrow given for the cube's own faces (cubecore's), for a picture that follows the written moves: on the
 * layer the holder turns, where the cube is held as `held`. `picture`: the frame the picture's own faces are in, if
 * they aren't the holder's letters (the algorithm window, held another way).
 */
export function heldArrow(arrow: TurnArrow, held: Frame, picture: Frame = IDENTITY_FRAME): TurnArrow {
  if (held === picture) return arrow;
  const unit: [number, number, number] = [0, 0, 0];
  unit[arrow.axis] = 1;
  // (A frame's matrix takes the holder's directions to the cube's; back is its transpose.)
  const m = held.matrix;
  const inHold: Vec3 = [m[0][0] * unit[0] + m[1][0] * unit[1] + m[2][0] * unit[2], m[0][1] * unit[0] + m[1][1] * unit[1] + m[2][1] * unit[2], m[0][2] * unit[0] + m[1][2] * unit[1] + m[2][2] * unit[2]];
  const v = apply(picture.matrix, inHold);
  const axis = v.findIndex((c) => c !== 0) as TurnArrow["axis"];
  const sign = v[axis];
  return { axis, layers: arrow.layers.map((l) => l * sign), quarters: arrow.quarters * sign };
}

/** How many written moves are done in order from the first: up to the first one not done. */
export function donePrefix(p: SequenceProgress): number {
  const next = p.tokens.findIndex((t) => t !== "done");
  return next < 0 ? p.tokens.length : next;
}

/**
 * The turns a picture that follows the written moves shows: the written moves (`tokens`, as the sequence is split by
 * spaces) done in order, from `from` on (the rotations a sequence begins with are not drawn: its picture is set up
 * past them), then the slip. So it is where the cube is: a wrong turn is seen, and so is a done move taken back.
 */
export function pictureTurns(p: TrackedProgress, tokens: readonly string[], from = 0): string[] {
  const written = tokens.slice(from, Math.max(from, donePrefix(p))).map((t) => t.replace(/[()[\]]/g, ""));
  return [...written.filter(Boolean), ...p.slip];
}

/**
 * How an attempt given up now leaves the cube held (`from`: how it was at its start): by the moves done and the slip's
 * slices. A rotation written after the last move done may not have been made: it counts with the next one.
 */
export function leftHeld(tokens: readonly string[], p: TrackedProgress, from: Orientation): Orientation {
  const done = tokens.slice(0, donePrefix(p)).map((t) => t.replace(/[()[\]]/g, "")).filter(Boolean);
  // (With a slice in the slip, the slip is lettered from after that rotation.)
  if (!p.slip.some((t) => /^[MES]/.test(t))) while (done.length && stripLeadingRotations(done.slice(-1)).length === 0) done.pop();
  return finalOrientationAfterAlg([...done, ...p.slip].join(" "), from);
}

/** The whole-cube rotations in that picture (moveParser's rotationsMade), the slip's slices with them: for the gyroscope. */
export function pictureRotations(tokens: readonly string[], p: TrackedProgress | null): string {
  if (!p) return rotationsMade(tokens);
  const leading = tokens.length - stripLeadingRotations(tokens).length;
  const drawn = [...tokens.slice(0, Math.max(leading, donePrefix(p))), ...p.slip];
  return rotationsMade(drawn, drawn.length - 1);
}

/**
 * What a picture that shows the turns `drawn` is to turn to show `wanted` instead: what differs taken back, then the
 * new ones — and no turn there and back (R drawn, R2 wanted: one more R).
 */
export function pictureChange(drawn: readonly string[], wanted: readonly string[]): string[] {
  let same = 0;
  while (same < drawn.length && same < wanted.length && drawn[same] === wanted[same]) same++;
  const turns = simplify([...invert(parseAlg(drawn.slice(same).join(" "))), ...parseAlg(wanted.slice(same).join(" "))]);
  return turns.length ? formatAlg(turns).split(" ") : [];
}

/** Indices of the written moves fully done. */
export const doneTokens = (p: SequenceProgress): number[] => p.tokens.flatMap((t, i) => (t === "done" ? [i] : []));
