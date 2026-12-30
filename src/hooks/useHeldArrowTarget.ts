/**
 * Turn arrows on a picture that follows the written moves (Practice, Attack, the algorithm window's Try): the
 * sequence bar gives them for the cube's own faces, right for a picture that mirrors the cube — here they are put on
 * the layer the holder turns (heldArrow), and put again when the hold changes (a wide move or a rotation got done).
 */

import { useEffect, useRef } from "react";
import type { ArrowTarget } from "@wodzik/cubecore/element";
import type { Frame, TurnArrow } from "@wodzik/cubecore/core";
import { heldArrow } from "../logic/cubecoreSequence";

type Shown = Parameters<ArrowTarget["showTurnArrows"]>;

/** `target` as given, while `held` is undefined (the picture mirrors the cube). */
export function useHeldArrowTarget(target: () => ArrowTarget | null | undefined, held: Frame | undefined, picture?: Frame): () => ArrowTarget | null | undefined {
  const holdRef = useRef({ held, picture });
  holdRef.current = { held, picture };
  const targetRef = useRef(target);
  targetRef.current = target;
  /** One wrapper per player: the bar compares it with the one it has. */
  const wrapped = useRef<{ of: ArrowTarget; as: ArrowTarget; last: Shown | null } | null>(null);
  const get = useRef((): ArrowTarget | null | undefined => {
    const of = targetRef.current();
    if (!of) return of;
    if (wrapped.current?.of !== of) {
      const entry: { of: ArrowTarget; as: ArrowTarget; last: Shown | null } = {
        of,
        last: null,
        as: {
          showTurnArrows: (arrows, style, owner) => {
            entry.last = [arrows, style, owner];
            const { held: h, picture: p } = holdRef.current;
            of.showTurnArrows(arrows && h ? arrows.map((a: TurnArrow) => heldArrow(a, h, p)) : arrows, style, owner);
          },
        },
      };
      wrapped.current = entry;
    }
    return wrapped.current.as;
  }).current;
  // The hold changed after the bar drew its arrows (it hears of a move before the page does): the same ones again.
  useEffect(() => {
    const w = wrapped.current;
    if (w?.last?.[0]) w.as.showTurnArrows(...w.last);
  }, [held?.id, picture?.id]);
  return get;
}
