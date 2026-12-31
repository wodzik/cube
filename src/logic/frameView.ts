/**
 * Showing and reading a cube as it is HELD: a cubecore Frame says which
 * physical face plays each canonical one (e.g. white down, green front for
 * a cross on white). The view turns the picture that way; moves the solver
 * gives (physical faces, as the smart cube reports them) are re-lettered
 * for the holder.
 */

import { FACES, FRAMES, type Face, type Frame, type Move, type MoveFamily, formatMove } from "@wodzik/cubecore/core";

/** The frame that undoes `frame`: what it calls a face, this one calls back. */
export const inverseFrame = (frame: Frame): Frame => FRAMES.find((f) => FACES.every((x) => f.face[frame.face[x]] === x))!;

/** The quaternion that turns the drawn cube so `frame`'s faces sit where the holder sees them. */
export function frameQuaternion(frame: Frame): { x: number; y: number; z: number; w: number } {
  // physical = M · canonical → turn the picture by Mᵀ.
  const M = frame.matrix;
  const m = [0, 1, 2].map((r) => [0, 1, 2].map((c) => M[c][r]));
  const tr = m[0][0] + m[1][1] + m[2][2];
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return { w: s / 4, x: (m[2][1] - m[1][2]) / s, y: (m[0][2] - m[2][0]) / s, z: (m[1][0] - m[0][1]) / s };
  }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
    const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2;
    return { w: (m[2][1] - m[1][2]) / s, x: s / 4, y: (m[0][1] + m[1][0]) / s, z: (m[0][2] + m[2][0]) / s };
  }
  if (m[1][1] > m[2][2]) {
    const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2;
    return { w: (m[0][2] - m[2][0]) / s, x: (m[0][1] + m[1][0]) / s, y: s / 4, z: (m[1][2] + m[2][1]) / s };
  }
  const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2;
  return { w: (m[1][0] - m[0][1]) / s, x: (m[0][2] + m[2][0]) / s, y: (m[1][2] + m[2][1]) / s, z: s / 4 };
}

/** Face turns (physical faces) as the holder of `frame` names them. */
export function heldMoves(moves: readonly Move[], frame: Frame): Move[] {
  const letterOf = new Map<Face, Face>(FACES.map((canonical) => [frame.face[canonical], canonical]));
  return moves.map((m) => {
    const held = letterOf.get(m.family as Face);
    return held ? { ...m, family: held as MoveFamily } : m;
  });
}

export const heldAlg = (moves: readonly Move[], frame: Frame): string => heldMoves(moves, frame).map(formatMove).join(" ");

export type Quaternion = { x: number; y: number; z: number; w: number };

/** `a` after `b` (Hamilton product). */
export const quaternionProduct = (a: Quaternion, b: Quaternion): Quaternion => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});

/**
 * What turns a reading of the cube held as `cube` into one of a cube held as `picture` (on its right): for a picture
 * of another cube than the one in the hands, its centres elsewhere — a case shown blocks down while an M slice left
 * the cube's own centres turned.
 */
export function heldAsPictured({ cube, picture }: { cube: Frame; picture: Frame }): Quaternion {
  const c = frameQuaternion(cube);
  return quaternionProduct({ x: -c.x, y: -c.y, z: -c.z, w: c.w }, frameQuaternion(picture));
}

const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;

/**
 * Whole-cube rotations ("y'", "x2 y" — as the holder turns the cube: x with R,
 * y with U, z with F) UNDONE, as a turn of the picture: the cube as it was
 * held before them. For the cube drawn as it's held (the gyroscope): an
 * algorithm's case is pictured as after the rotations it begins with, and the
 * holder's own turning of the cube then makes them — so the picture starts
 * from before. null: none of it is a rotation.
 */
export function beforeRotations(rotations: string): Quaternion | null {
  let q: Quaternion = { x: 0, y: 0, z: 0, w: 1 };
  let any = false;
  for (const token of rotations.trim().split(/\s+/)) {
    const m = /^([xyz])(2|'|2'|)$/.exec(token);
    if (!m) continue;
    any = true;
    // With R / U / F, clockwise seen from that side: −90° about the axis out of it.
    const quarter = m[2] === "'" ? 1 : m[2] === "" ? -1 : 2;
    const half = (quarter * Math.PI) / 4;
    const [x, y, z] = AXIS[m[1] as "x" | "y" | "z"];
    const s = Math.sin(half);
    // Each later rotation is about the holder's axes, the cube already turned: on the outside.
    q = quaternionProduct({ x: x * s, y: y * s, z: z * s, w: Math.cos(half) }, q);
  }
  // Undone: the conjugate.
  return any ? { x: -q.x, y: -q.y, z: -q.z, w: q.w } : null;
}

/**
 * The picture's turn for a cube `held` (the gyroscope's reading: a turn of the
 * cube in the room — the holder turning it by W makes it W·held), shown as
 * before rotations (`before`, of beforeRotations) in a view that shows it as
 * `base` when held square (null: white top, green front). The undoing goes on
 * the cube's own side, re-read for that view: held square it shows
 * before·base, the rotations made it shows base, and any tilt of the cube is a
 * tilt of the picture about the same axis in the room — on the other side it
 * would tilt about an axis turned by the undoing.
 */
export function heldBefore(held: Quaternion, before: Quaternion, base: Quaternion | null): Quaternion {
  if (!base) return quaternionProduct(held, before);
  const back = { x: -base.x, y: -base.y, z: -base.z, w: base.w };
  return quaternionProduct(held, quaternionProduct(back, quaternionProduct(before, base)));
}
