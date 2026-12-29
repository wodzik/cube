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

import { FACES, FRAMES, type Frame, IDENTITY_FRAME, type SequenceProgress, SequenceTracker, type State, parseAlg, solvedState } from "@wodzik/cubecore/core";
import type { Orientation } from "../types/cube";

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
}

/** Progress through `notation` after `moves` (face turns as reported, e.g. "R", "U'"); null for an empty target. */
export function sequenceProgress(notation: string, target: SequenceTarget, moves: readonly string[]): TrackedProgress | null {
  if (!notation.trim()) return null;
  const tracker = new SequenceTracker(notation, target.start, { frame: target.frame, pocket: target.pocket });
  let hadErrors = false;
  for (const m of moves) for (const move of parseAlg(m)) hadErrors = tracker.push(move).undo.length > 0 || hadErrors;
  return { ...tracker.progress, hadErrors };
}

/** Indices of the written moves fully done. */
export const doneTokens = (p: SequenceProgress): number[] => p.tokens.flatMap((t, i) => (t === "done" ? [i] : []));
