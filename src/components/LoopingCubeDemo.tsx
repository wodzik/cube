/**
 * Small, non-interactive cube playing a demo alg on a loop — the Academy
 * guides' single moves and triggers, side by side (see data/guides), and the
 * index cards. Drawn by the renderer all of them share (services/cubeLoops),
 * and only while on screen.
 */
import { useEffect, useMemo, useRef } from "react";
import { useCubeLook } from "../hooks/useCubeLook";
import { useInView } from "../hooks/useInView";
import { usePageTheme } from "../hooks/usePageTheme";
import { usePuzzle } from "../hooks/usePuzzle";
import { cubeSizeOf } from "../logic/puzzle";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { playLoop } from "../services/cubeLoops";
import type { StickeringMaskOrbits } from "../types/cube";

interface LoopingCubeDemoProps {
  alg: string;
  setupAlg?: string;
  /** Times `alg` plays before the cube starts over (default once). */
  repeat?: number;
  label?: string;
  mask?: StickeringMaskOrbits;
  cameraLatitude?: number;
  className?: string;
}

export function LoopingCubeDemo({ alg, setupAlg, repeat = 1, label, mask, cameraLatitude = 20, className = "" }: LoopingCubeDemoProps) {
  const [ref, inView] = useInView<HTMLDivElement>("50px");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { skin } = useCubeLook();
  const theme = usePageTheme();
  const cubeSize = cubeSizeOf(usePuzzle());
  const cubeMask = useMemo(() => (mask ? orbitMaskToCubecore(mask) : null), [mask]);
  useEffect(() => {
    if (!inView || !canvasRef.current) return;
    return playLoop(canvasRef.current, { alg, setup: setupAlg, repeat, mask: cubeMask, skin, theme, latitude: cameraLatitude, longitude: 25, cubeSize });
  }, [inView, alg, setupAlg, repeat, cubeMask, skin, theme, cameraLatitude, cubeSize]);
  return (
    <div ref={ref} className={`flex flex-col items-center gap-2 ${className}`}>
      <div className="w-full aspect-square rounded-xl border border-white/[0.08] p-2">
        <canvas ref={canvasRef} role="img" aria-label={label ?? alg} className="size-full" />
      </div>
      {label && <span className="text-sm font-mono font-bold text-gray-300 text-center">{label}</span>}
    </div>
  );
}
