/**
 * How to hold a smart 2x2 when a case is on the screen only (GLOSSARY: Hold
 * hint). A 2x2 has no centres, and a smart one reads its turns from one
 * corner that never moves — so R, U and F are its right, top and front only
 * when that corner is held at the bottom, back, left. The cube as it is now,
 * seen from the opposite corner, shows that hold: match the cube in the hand
 * to the picture and an algorithm turned on it is the one the screen follows.
 *
 * Nothing for a 3x3, without a cube, or for a simulated one (it has no hold).
 */

import { useEffect, useMemo, useState } from "react";
import type { SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import { renderSvg } from "@wodzik/cubecore/image";
import { useCubeLook } from "../hooks/useCubeLook";
import { usePuzzle } from "../hooks/usePuzzle";
import { useSmartCubeConnection } from "../hooks/useSmartCube";

/** `cube`: the cube to show (Versus: a player's) — the connected one otherwise. */
export function PocketHold({ cube }: { cube?: SmartCubeSession | null }) {
  const puzzle = usePuzzle();
  const connected = useSmartCubeConnection()?.session ?? null;
  const session = cube === undefined ? connected : cube;
  const { skin } = useCubeLook();
  const real = puzzle === "2x2" && !!session && session.info.protocol.id !== "simulated";
  const [state, setState] = useState(() => session?.state ?? null);
  useEffect(() => {
    if (!real || !session) return;
    setState(session.state);
    return session.on("state", (e) => setState(e.state));
  }, [real, session]);
  const picture = useMemo(() => (real && state ? renderSvg(state, { view: "iso", cubeSize: 2, skin: skin ?? undefined, size: 44 }) : null), [real, state, skin]);
  if (!picture) return null;
  return (
    <span
      className="flex items-center gap-2 text-xs text-gray-400"
      title="A 2x2 has no centres: the cube reads R, U and F as its right, top and front only when it is held the way it thinks it is — this picture. The case above is yours to turn from that hold."
    >
      <span className="shrink-0 size-11 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: picture }} />
      Hold your cube like this
    </span>
  );
}
