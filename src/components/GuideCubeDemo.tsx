/**
 * One guide demo (data/guides' GuideDemo) as a cube: either a looping,
 * control-less cube (single moves, triggers — LoopingCubeDemo) or a picture
 * of the START of its scene that becomes a player with play / step controls
 * once asked for, so the reader plays the case at their own pace. A demo with
 * an empty alg is only a picture (checkpoints).
 *
 * A player (a WebGL context) exists only for a demo that was started, and
 * while it's on screen: a page of them stuttered as they scrolled by.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { sharedPictures } from "@wodzik/cubecore/render";
import { Hand, Play } from "lucide-react";
import { CubeVisualisation, type CubeVisualisationRef } from "./CubeVisualisation";
import { LoopingCubeDemo } from "./LoopingCubeDemo";
import { VariantTest } from "./VariantTest";
import { useCubeLook } from "../hooks/useCubeLook";
import { useInView } from "../hooks/useInView";
import { usePageTheme } from "../hooks/usePageTheme";
import { usePuzzle } from "../hooks/usePuzzle";
import { cubeSizeOf } from "../logic/puzzle";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { WHITE_DOWN } from "../logic/heldAs";
import { useSkinAssets } from "../services/skinAssets";
import { guideMask } from "../logic/guideMasks";
import type { GuideDemo } from "../data/guides";
import type { StickeringMaskOrbits } from "../types/cube";
import type { DisplayConfig } from "../types/algorithm";

/** VariantTest only reads stickering/camera from this — the visualization fields are filler to satisfy the type. */
const TRY_DISPLAY_CONFIG: DisplayConfig = {
  stickering: { kind: "named", value: "full" },
  cardVisualization: "3D",
  cubeVisualization: "3D",
  cameraLatitude: 20,
  cameraLongitude: 20,
};

interface GuideCubeDemoProps {
  demo: GuideDemo;
  /** Name shown in the "Try on your cube" popup's header. */
  tryTitle?: string;
  className?: string;
}

function cameraLatitude(view: GuideDemo["view"]): number {
  return view === "bottom" ? -35 : 25;
}

export function GuideCubeDemo({ demo, tryTitle, className = "" }: GuideCubeDemoProps) {
  const mask = useMemo(() => (demo.mask ? guideMask(demo.mask) : undefined), [demo.mask]);
  const [ref, inView] = useInView<HTMLDivElement>();
  const [showTry, setShowTry] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!inView) setPlaying(false); // scrolled away: a picture again
  }, [inView]);
  const cubeMask = useMemo(() => (mask ? orbitMaskToCubecore(mask) : undefined), [mask]);
  // A left-slot case is seen from its own side.
  const cameraLongitude = demo.side === "left" ? -25 : 25;
  const { skin } = useCubeLook();
  const theme = usePageTheme();
  const assets = useSkinAssets();
  const cubeSize = cubeSizeOf(usePuzzle());
  const picture = useMemo(() => {
    if (demo.loop || !inView) return null;
    try {
      return sharedPictures().draw({ state: applyMoves(solvedState(), demo.setup ?? ""), mask: cubeMask, skin, theme, camera: { latitude: cameraLatitude(demo.view), longitude: cameraLongitude }, cubeSize });
    } catch {
      return null; // no WebGL: the text still stands
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- assets: drawn again once a logo has loaded
  }, [demo, inView, cubeMask, skin, theme, cameraLongitude, assets, cubeSize]);

  const tryButton = demo.tryOnCube && demo.alg.trim() !== "" && (
    <>
      <button onClick={() => setShowTry(true)} className="btn-secondary text-xs" title="Practise this on a connected smart cube">
        <Hand size={13} /> Try on your cube
      </button>
      {showTry && (
        <VariantTest
          caseName={tryTitle ?? demo.label ?? demo.alg}
          variantName={demo.alg}
          alg={demo.alg}
          displayConfig={{ ...TRY_DISPLAY_CONFIG, cameraLongitude }}
          heldFrame={demo.setup?.startsWith("z2") ? WHITE_DOWN : undefined}
          cubeMask={cubeMask}
          onClose={() => setShowTry(false)}
        />
      )}
    </>
  );

  if (demo.loop) {
    return (
      <div className={className}>
        <LoopingCubeDemo alg={demo.alg} setupAlg={demo.setup} repeat={demo.repeat} label={demo.label} mask={mask} cameraLatitude={cameraLatitude(demo.view)} />
        {tryButton && <div className="flex justify-center mt-2">{tryButton}</div>}
      </div>
    );
  }

  const isStatic = demo.alg.trim() === "";
  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <div ref={ref} className={`w-full rounded-xl border border-white/[0.08] p-2 min-h-0 ${isStatic ? "aspect-square" : "aspect-[4/5]"}`}>
        {playing && inView ? (
          <DemoPlayer demo={demo} mask={mask} cameraLongitude={cameraLongitude} />
        ) : (
          <div className="size-full flex flex-col">
            <div className="flex-1 min-h-0">{picture && <img src={picture} alt="" draggable={false} className="size-full object-contain select-none" />}</div>
            {!isStatic && (
              <div className="h-20 shrink-0 flex items-center justify-center">
                <button onClick={() => setPlaying(true)} className="btn-primary text-xs" aria-label={`Play ${demo.alg}`}>
                  <Play size={13} fill="currentColor" /> Play the moves
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {demo.label && <span className="text-xs text-gray-400 text-center">{demo.label}</span>}
      {tryButton}
    </div>
  );
}

/** The demo with its controls, playing as soon as it's there. */
function DemoPlayer({ demo, mask, cameraLongitude }: { demo: GuideDemo; mask?: StickeringMaskOrbits; cameraLongitude: number }) {
  const cubeRef = useRef<CubeVisualisationRef>(null);
  useEffect(() => cubeRef.current?.play(), []);
  return (
    <CubeVisualisation
      ref={cubeRef}
      visualization="3D"
      background="none"
      controlPanel="bottom-row"
      dragInput="none"
      setupAlg={demo.setup}
      setupAnchor="start"
      alg={demo.alg}
      playbackArrows
      tempoScale={1}
      stickeringMaskOrbits={mask}
      cameraLatitude={cameraLatitude(demo.view)}
      cameraLongitude={cameraLongitude}
      className="size-full"
    />
  );
}
