/**
 * Showing and following an algorithm on a cube held some other way than white
 * up (a cubecore Frame): the algorithm is written for the holder ("R" = the
 * face on their right), the drawn cube and a smart cube name faces by their
 * centres. The picture is then turned with `orientation={frame}`.
 */

import { type Frame, type Mask, formatAlg, fullMask, parseAlg, transformMoves } from "@wodzik/cubecore/core";
import type { Orientation } from "../types/cube";
import { frameForBottom } from "./trainerCatalog";

/** White on the bottom, yellow on top, green in front — how the solving lessons and guides hold the cube. */
export const WHITE_DOWN = frameForBottom("U");

/** The holder's algorithm as turns of the cube's own faces. */
export const cubeAlg = (alg: string, frame: Frame): string => formatAlg(transformMoves(parseAlg(alg), frame));

/** A mask written for white up ("the last layer" = the U pieces), for the same places on a cube held in `frame`. */
export function heldMask(mask: Mask, frame: Frame): Mask {
  const out = fullMask();
  for (let i = 0; i < mask.length; i++) out[frame.map[i]] = mask[i];
  return out;
}

/** The grip a tracked algorithm starts in (useCaseDrill). */
export const heldOrientation = (frame: Frame): Orientation => ({ ...frame.face });
