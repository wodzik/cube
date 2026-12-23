/**
 * AlgPlaybackModal — "show me how" popup: a TwistyPlayer with its built-in
 * play / pause / step / scrub controls (controlPanel "bottom-row") that
 * animates the algorithm from its case state to solved. Made for learners
 * who don't read notation fluently yet (Academy), but offered next to
 * every algorithm card and variant.
 *
 * The cube starts at setup = inverse(alg) — the case this algorithm solves
 * — so playing the timeline executes the algorithm exactly as you would on
 * a real cube. Slow tempo and floating hint facelets so every move is easy
 * to follow; the cube itself can be dragged to change the viewing angle.
 *
 * z-[60]: must stack above CaseEdit's z-50 overlay when opened from a
 * variant row.
 */

import { useEffect, useMemo, useRef } from "react";
import { useModalLayer } from "../hooks/useModalLayer";
import { X } from "lucide-react";
import { CubeVisualisation } from "./CubeVisualisation";
import { stripLeadingRotations, invertSequence } from "../logic/moveParser";
import { parseDecoratedAlg } from "../data/academy";
import type { Frame, Mask } from "@wodzik/cubecore/core";
import { cubeAlg } from "../logic/heldAs";
import type { StickeringMaskOrbits } from "../types/cube";

interface AlgPlaybackModalProps {
  title: string;
  subtitle?: string;
  /** Display notation — may contain trigger parentheses. */
  alg: string;
  /** Inherit the case's display mode: named stickering (Practice groups)… */
  stickering?: string;
  /** …or custom mask (Academy step views). Takes precedence over `stickering`. */
  stickeringMaskOrbits?: StickeringMaskOrbits;
  /** A cubecore mask (over the stickering props). */
  cubeMask?: Mask;
  /** How the cube is held — `alg` is written for that grip. */
  heldFrame?: Frame;
  /** Start from this cube (moves from solved, how it's held included) instead of the algorithm's own case — e.g. a moment of a solve. */
  startSetup?: string;
  /** Above the modal it's opened from (default z-[60]). */
  layerClassName?: string;
  onClose: () => void;
}

export function AlgPlaybackModal({ title, subtitle, alg, stickering, stickeringMaskOrbits, cubeMask, heldFrame, startSetup, layerClassName = "z-[60]", onClose }: AlgPlaybackModalProps) {
  // Both `plain` (what's actually ANIMATED forward) and `setup` (the
  // inverse it starts from) must derive from the SAME token set — dropping
  // the leading rotation from setup alone while still playing the FULL alg
  // (rotation included) forward broke the setup/playback cancellation
  // (setup ∘ fullAlg ≠ identity once setup no longer accounts for that
  // rotation): verified live, "y' U2 (R' F R F') (R' U' R)" (Advanced F2L
  // 3) landed on a visibly scrambled cube instead of solved. Stripping the
  // rotation from BOTH restores setup ∘ REST = identity exactly, and the
  // display never needs to show that regrip at all.
  const { plain, setup } = useMemo(() => {
    const { tokens } = parseDecoratedAlg(alg);
    if (startSetup !== undefined) return { plain: tokens.join(" "), setup: startSetup };
    const own = stripLeadingRotations(tokens);
    const displayTokens = heldFrame ? cubeAlg(own.join(" "), heldFrame).split(" ") : own;
    return {
      plain: displayTokens.join(" "),
      setup: displayTokens.length === 0 ? "" : invertSequence(displayTokens).join(" "),
    };
  }, [alg, startSetup, heldFrame]);

  // On the modal stack (page keys pause, Escape closes it when on top), focus kept in its card.
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, cardRef);

  return (
    <div
      className={`fixed inset-0 ${layerClassName} flex items-center justify-center bg-black/80 p-4`}
      onClick={onClose}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-lg max-h-full flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06] shrink-0">
          <div className="min-w-0">
            <h2 className="text-white font-semibold text-base truncate">{title}</h2>
            {subtitle && <p className="text-gray-500 text-xs mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-500 hover:text-gray-200 transition-colors shrink-0">
            <X size={18} />
          </button>
        </div>

        {/* max-h caps the square on short viewports — header + footer +
            cube must fit in the card (max-h-full = the visible area), or the canvas spills out of
            the modal. The player letterboxes inside a non-square box. */}
        <div className="w-full aspect-square max-h-[55svh] min-h-48 bg-gray-950/50">
          <CubeVisualisation
            alg={plain}
            setupAlg={setup}
            setupAnchor="start"
            visualization="3D"
            stickering={stickering}
            stickeringMaskOrbits={stickeringMaskOrbits}
            mask={cubeMask}
            orientation={heldFrame}
            controlPanel="bottom-row"
            hintFacelets="floating"
            playbackArrows
            tempoScale={1}
            cameraLatitude={35}
            cameraLongitude={30}
            className="size-full"
          />
        </div>

        <div className="px-5 py-4 border-t border-white/[0.06] shrink-0 overflow-y-auto">
          <p className="font-mono text-sm text-gray-200 break-words">{alg}</p>
          <p className="text-[11px] text-gray-600 mt-1.5">
            Press play or step through the moves with the controls under the cube — the arrow shows the move being made. Drag the cube to change the view.
          </p>
        </div>
      </div>
    </div>
  );
}
