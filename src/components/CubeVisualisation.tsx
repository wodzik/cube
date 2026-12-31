/**
 * Wrapper around cubecore's <cube-player> (the cube view with skins, masks,
 * back view, 2D pictures) — same props and ref API as the old TwistyPlayer
 * wrapper, so callers don't change.
 *
 * RESPONSIBILITY:
 * - Mount and manage a <cube-player> element
 * - Expose an imperative ref API for parent components to drive the visualisation
 * - Check isSolved() on the shown state (any orientation)
 *
 * NOT responsible for: generating scrambles, tracking moves/state, solve logic.
 *
 * USAGE:
 *   const ref = useRef<CubeVisualisationRef>(null);
 *   <CubeVisualisation ref={ref} visualization="3D" />
 *   ref.current?.addMove("R");
 *   const solved = await ref.current?.isSolved();
 */

import { useEffect, useMemo, useRef, useImperativeHandle, forwardRef } from "react";
import "@wodzik/cubecore/element"; // registers <cube-player>
import { usePuzzle } from "../hooks/usePuzzle";
import { cubeSizeOf } from "../logic/puzzle";
import type { ArrowTarget, CubePlayer } from "@wodzik/cubecore/element";
import type { CubeRenderer, Skin } from "@wodzik/cubecore/render";
import { useCubeLook } from "../hooks/useCubeLook";
import { type Frame, type Mask, type State, applyMoves, isSolved, solvedState } from "@wodzik/cubecore/core";
import { type Quaternion, beforeRotations, frameQuaternion, heldAsPictured, heldBefore, quaternionProduct } from "../logic/frameView";
import type { HeldAs } from "../logic/caseHold";
import { IDENTITY } from "@wodzik/cubecore/bluetooth";
import { calibrateAs, isCalibrated, setShownView } from "../services/gyroOrientation";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { gyroSmoothingMs, useGyro, useGyroSmoothing } from "../hooks/useGyro";
import { useTurnArrows } from "../hooks/useTurnArrows";
import { turnArrow } from "@wodzik/cubecore/core";
import type { StickeringMaskOrbits, VisualizationMode } from "../types/cube";
import { namedMaskToCubecore, orbitMaskToCubecore } from "../logic/cubecoreMask";

export type { VisualizationMode };

export interface CubeVisualisationProps {
  /** Algorithm moves to display (applied after setup). */
  alg?: string;
  /** Setup algorithm — puts the cube into a specific state. */
  setupAlg?: string;
  setupAnchor?: "start" | "end";
  visualization?: VisualizationMode;
  hintFacelets?: "none" | "floating";
  /**
   * Distance of floating hint stickers from the cube (Cube3D units: main
   * stickers at 0.503, library default 1.45). Only the "3D" (Cube3D)
   * visualization honours it — PG3D silently ignores it (cubing.js #415).
   */
  hintFaceletsElevation?: number;
  /** Second view of the hidden faces from behind: a corner inset or two cubes side by side. */
  backView?: "none" | "top-right" | "side-by-side";
  /** Stickering scheme: "full" | "OLL" | "PLL" | "F2L" | etc. */
  stickering?: string;
  /**
   * Piece-level mask (overrides `stickering` when set) — e.g. "show only
   * the 4 cross edges" (see types/cube.ts). TRAP: once a mask has been set
   * on a player, assigning experimentalStickering does NOT clear it — a
   * mounted player must stick to ONE channel (mask or named stickering)
   * for its whole life, or be remounted.
   */
  stickeringMaskOrbits?: StickeringMaskOrbits;
  /** A cubecore mask (overrides `stickering` / `stickeringMaskOrbits`). */
  mask?: Mask | null;
  /** Show the cube as held in this frame (e.g. white down for a cross on white). */
  orientation?: Frame | null;
  /** The live cube: turn it with the connected smart cube's gyroscope when that's on (useGyro); "always": whatever the setting (Debug). */
  followGyro?: boolean | "always";
  /** The rotations the pictured algorithm begins with ("y'"): turned by the gyroscope, the cube is shown as held BEFORE them — the holder's own turning of the cube makes them (drawn as after them, as without a gyroscope, it would turn twice). */
  regrip?: string;
  /** For the gyroscope: the cube in the hands and the one pictured are held the same way, with their centres elsewhere (after M slices, a case is pictured blocks down). Null: held alike. */
  heldAs?: HeldAs | null;
  /** Playback ("Show me how"): an arrow for the move being played / due next, with or without a smart cube. */
  playbackArrows?: boolean;
  /** A skin of the page's own (e.g. with letters) instead of the app's look. */
  skin?: Skin | null;
  /** Colours of masked stickers in place of the skin's (an edge view's green and red). A constant: a new object sets the skin again. */
  maskColors?: Partial<Skin["mask"]>;
  background?: "none" | "checkered-transparent";
  controlPanel?: "none" | "bottom-row";
  dragInput?: "auto" | "none";
  viewerLink?: "none" | "twizzle";
  cameraLatitude?: number;
  cameraLongitude?: number;
  tempoScale?: number;
  className?: string;
}

export interface CubeVisualisationRef {
  /** Append a single move to the live algorithm (used for scramble/algorithm tracking). */
  addMove: (move: string) => void;
  /** Clear the current algorithm and setup. */
  reset: () => void;
  /** Replace the full algorithm string. */
  setAlgorithm: (alg: string) => void;
  /**
   * Set a new setup state, optionally with a new algorithm. Lands on
   * `jumpTo` ("end" by default, matching every existing caller — they show
   * the case already-solved/complete) — pass "start" when the caller wants
   * the player parked ready to press play from the beginning instead (e.g.
   * a from-scratch algorithm tester).
   */
  setSetupAlgorithm: (setup: string, alg?: string, jumpTo?: "start" | "end") => void;
  setVisualization: (mode: VisualizationMode) => void;
  /** Start (or resume) playback — a fresh/mounted player never autoplays on its own. */
  play: () => void;
  /** Async: true if the current cube state is solved (orientation-agnostic). */
  isSolved: () => Promise<boolean>;
  /** Scrub the timeline to the moment right before the given move index plays (e.g. jump to a stage boundary). */
  setMoveIndex: (moveIndex: number) => void;
  /** Show this cube state (e.g. the smart cube's, as it is now), with no algorithm. */
  setState: (state: State) => void;
  /** The player element — where a sequence bar draws its turn arrows. */
  arrowTarget: () => ArrowTarget | null;
  /** The 3D picture (null in a 2D view) — for effects drawn around it. */
  renderer: () => CubeRenderer | null;
}

/** cubing.js visualization names → <cube-player> views. */
const VIEW: Record<VisualizationMode, string> = { "3D": "3d", PG3D: "3d", "2D": "net", "experimental-2D-LL": "top", iso: "iso" };

export const CubeVisualisation = forwardRef<CubeVisualisationRef, CubeVisualisationProps>(
  (
    {
      followGyro = false,
      regrip,
      heldAs = null,
      playbackArrows = false,
      alg = "",
      setupAlg,
      setupAnchor = "start",
      visualization = "3D",
      hintFacelets = "none",
      hintFaceletsElevation,
      backView = "none",
      dragInput = "auto",
      stickering = "full",
      stickeringMaskOrbits,
      mask,
      orientation,
      skin: skinOverride,
      maskColors,
      controlPanel = "none",
      cameraLatitude = 20,
      cameraLongitude = 20,
      tempoScale = 5,
      className = "",
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<CubePlayer | null>(null);
    const { skin: lookSkin } = useCubeLook();
    const skinSetRef = useRef(false);

    // The skin: the app's chosen look (settings / the connected cube), with floating back stickers when asked.
    const skinFor = (): Skin => {
      const look = skinOverride ?? lookSkin;
      const base = maskColors ? { ...look, mask: { ...look.mask, ...maskColors } } : look;
      return { ...base, hints: { ...base.hints, enabled: hintFacelets === "floating", distance: hintFaceletsElevation ?? base.hints.distance } };
    };
    // The page's light / dark theme (data-theme on <html>) → the skin's page adjustments.
    const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
    const applyMask = (p: CubePlayer) => {
      p.mask = mask !== undefined ? mask : stickeringMaskOrbits ? orbitMaskToCubecore(stickeringMaskOrbits) : namedMaskToCubecore(stickering);
    };
    const applyCamera = (p: CubePlayer) => {
      p.renderer?.setCamera({ latitude: cameraLatitude, longitude: cameraLongitude });
      p.renderer?.setOrientation(gyroTurn() ?? (orientation ? frameQuaternion(orientation) : null));
      p.frame = orientation ?? null; // the 2D views draw it as held
    };

    // The gyroscope: the cube drawn as it's held (services/gyroOrientation —
    // absolute, so the same on every page; the first view it's shown in
    // calibrates "held as shown", later ones keep that).
    const session = useSmartCubeConnection()?.session ?? null;
    const { gyro, supported } = useGyro();
    const [smoothing] = useGyroSmoothing();
    // Read on each reading, so changing it doesn't re-run the effect (which resets the cube to the shown view).
    const tauMsRef = useRef(gyroSmoothingMs(smoothing));
    tauMsRef.current = gyroSmoothingMs(smoothing);
    const gyroActive = !!followGyro && (gyro || followGyro === "always") && supported && !!session;
    // The picture's turn for the algorithm's first rotations (read on each reading, as the smoothing is), and how the cube was last held.
    const beforeRef = useRef<Quaternion | null>(null);
    beforeRef.current = useMemo(() => (regrip ? beforeRotations(regrip) : null), [regrip]);
    const heldRef = useRef<Quaternion | null>(null);
    // The view's own turn (held another way), which the undoing is re-read for.
    const baseRef = useRef<Quaternion | null>(null);
    baseRef.current = useMemo(() => (orientation ? frameQuaternion(orientation) : null), [orientation]);
    // The readings of the cube in the hands, as the pictured one's would be.
    const cubeHold = heldAs?.cube;
    const pictureHold = heldAs?.picture;
    const asPictured = useMemo(() => (cubeHold && pictureHold && cubeHold !== pictureHold ? heldAsPictured({ cube: cubeHold, picture: pictureHold }) : null), [cubeHold, pictureHold]);
    // ("Reset gyro" and a first view: held as shown, by the cube's own turns — not by what the gyroscope, maybe off, said.)
    const followed = heldAs?.followed ?? cubeHold;
    const asFollowed = useMemo(() => (followed && pictureHold && followed !== pictureHold ? heldAsPictured({ cube: followed, picture: pictureHold }) : null), [followed, pictureHold]);
    const asPicturedRef = useRef(asPictured);
    asPicturedRef.current = asPictured;
    /** The picture as the cube was last held; null: not turned by the gyroscope. */
    const gyroTurn = (): Quaternion | null => {
      if (!heldRef.current) return null;
      const q = asPicturedRef.current ? quaternionProduct(heldRef.current, asPicturedRef.current) : heldRef.current;
      return beforeRef.current ? heldBefore(q, beforeRef.current, baseRef.current) : q;
    };
    // Another algorithm: shown at once, not at the next reading (a cube lying still may send none).
    useEffect(() => {
      const q = gyroTurn();
      if (gyroActive && q) playerRef.current?.renderer?.setOrientation(q, tauMsRef.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [regrip]);
    useEffect(() => {
      if (!gyroActive || !session) return;
      const shown = orientation ? frameQuaternion(orientation) : IDENTITY;
      const base = asFollowed ? quaternionProduct(shown, { x: -asFollowed.x, y: -asFollowed.y, z: -asFollowed.z, w: asFollowed.w }) : shown;
      if (!isCalibrated(session)) calibrateAs(session, base); // as held now = as shown
      const unshow = setShownView(base);
      // A cube lying still may send no reading for a while: the one it last sent is shown at once.
      heldRef.current = session.orientation;
      const now = gyroTurn();
      if (now) playerRef.current?.renderer?.setOrientation(now, tauMsRef.current);
      const off = session.on("orientation", (q) => {
        heldRef.current = q;
        playerRef.current?.renderer?.setOrientation(gyroTurn(), tauMsRef.current);
      });
      return () => {
        off();
        unshow();
        heldRef.current = null;
      };
    }, [gyroActive, session, orientation, asPictured, asFollowed]);
    // Turned off, or the cube gone: as the page shows it.
    useEffect(() => {
      if (!gyroActive) playerRef.current?.renderer?.setOrientation(orientation ? frameQuaternion(orientation) : null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gyroActive]);

    // The puzzle the app is on: a 2x2 is the same state, its corners drawn alone.
    const cubeSize = cubeSizeOf(usePuzzle());

    useEffect(() => {
      if (!containerRef.current) return;
      const p = document.createElement("cube-player") as CubePlayer;
      if (controlPanel === "none") {
        p.setAttribute("controls", "none");
        // Only a picture then — no keyboard stop (its own keys would play/step a hidden timeline).
        p.tabIndex = -1;
        p.setAttribute("role", "img");
        p.setAttribute("aria-label", "Cube");
      } else p.setAttribute("aria-label", "Cube player");
      p.setAttribute("visualization", VIEW[visualization] ?? "3d");
      p.setAttribute("anchor", setupAnchor);
      p.setAttribute("tempo", String(Math.max(1, tempoScale * 2)));
      p.setAttribute("back-view", backView);
      p.setAttribute("cube-size", String(cubeSize));
      p.setAttribute("drag", dragInput);
      p.setAttribute("theme", pageTheme());
      // Controls are drawn in currentColor — give them the page's text colour.
      p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      p.style.width = "100%";
      p.style.height = "100%";
      // Fit whatever box the page gives it (the element's own 200px minimum is for standalone use).
      p.style.minWidth = "0";
      p.style.minHeight = "0";
      p.skin = skinFor(); // before it's in the page: each skin set builds the whole cube
      skinSetRef.current = true;
      if (setupAlg) p.setup = setupAlg;
      p.alg = alg;
      containerRef.current.appendChild(p);
      playerRef.current = p;
      applyMask(p);
      applyCamera(p);
      const themeWatch = new MutationObserver(() => {
        p.setAttribute("theme", pageTheme());
        p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      });
      themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => {
        themeWatch.disconnect();
        p.remove();
        playerRef.current = null;
      };
      // Mounted once and driven imperatively.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Playback arrows: the move turning now (or next, when paused) drawn on the cube.
    const { shape: arrowShape } = useTurnArrows();
    useEffect(() => {
      const p = playerRef.current;
      if (!playbackArrows || !p) return;
      const owner = {};
      let shown = -2;
      const update = () => {
        const i = p.applied;
        if (i === shown) return;
        shown = i;
        const move = p.moves[i];
        p.showTurnArrows(move ? [turnArrow(move)] : null, { shape: arrowShape }, owner);
      };
      update();
      p.addEventListener("timeupdate", update);
      p.addEventListener("load", update);
      return () => {
        p.removeEventListener("timeupdate", update);
        p.removeEventListener("load", update);
        p.showTurnArrows(null, {}, owner);
      };
    }, [playbackArrows, arrowShape, alg, setupAlg]);


    useEffect(() => {
      if (playerRef.current) applyMask(playerRef.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stickering, stickeringMaskOrbits, mask]);
    useEffect(() => {
      const p = playerRef.current;
      if (!p) return;
      p.setAttribute("visualization", VIEW[visualization] ?? "3d");
      // Switching from a 2D view creates the 3D renderer just now: give it the camera and orientation.
      applyCamera(p);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visualization]);
    useEffect(() => {
      // Mounted with it just now.
      if (skinSetRef.current) skinSetRef.current = false;
      else if (playerRef.current) playerRef.current.skin = skinFor();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hintFacelets, hintFaceletsElevation, lookSkin, skinOverride, maskColors]);
    useEffect(() => {
      playerRef.current?.setAttribute("back-view", backView);
    }, [backView]);
    useEffect(() => {
      playerRef.current?.setAttribute("cube-size", String(cubeSize));
    }, [cubeSize]);
    useEffect(() => {
      playerRef.current?.setAttribute("drag", dragInput);
    }, [dragInput]);
    useEffect(() => {
      if (playerRef.current) applyCamera(playerRef.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cameraLatitude, cameraLongitude, orientation]);

    // The 2D views draw a position, and cube-player's pushMove only turns the 3D cube:
    // there each move is a new position. Null: not known (an algorithm being played).
    const shownRef = useRef<State | null>(solvedState());
    const flat = visualization !== "3D" && visualization !== "PG3D";
    const stateOf = (...algs: string[]): State | null => {
      try {
        return algs.reduce<State>((s, a) => applyMoves(s, a), solvedState());
      } catch {
        return null;
      }
    };

    useImperativeHandle(ref, () => ({
      addMove: (move: string) => {
        const trimmed = move.trim();
        const p = playerRef.current;
        if (!trimmed || !p) return;
        if (shownRef.current) shownRef.current = applyMoves(shownRef.current, trimmed);
        if (flat && shownRef.current) {
          p.setup = shownRef.current;
          p.alg = "";
        } else p.pushMove(trimmed);
      },
      reset: () => {
        const p = playerRef.current;
        if (!p) return;
        shownRef.current = solvedState();
        p.setup = "";
        p.alg = "";
      },
      arrowTarget: () => playerRef.current,
      renderer: () => playerRef.current?.renderer ?? null,
      setState: (state: State) => {
        const p = playerRef.current;
        if (!p) return;
        shownRef.current = state;
        p.setup = state;
        p.alg = "";
      },
      setAlgorithm: (newAlg: string) => {
        const p = playerRef.current;
        if (!p) return;
        shownRef.current = null;
        p.alg = newAlg;
        p.toStart();
      },
      setSetupAlgorithm: (setup: string, newAlg = "", jumpTo: "start" | "end" = "end") => {
        const p = playerRef.current;
        if (!p) return;
        shownRef.current = jumpTo === "end" ? stateOf(setup, newAlg) : null;
        p.setup = setup;
        p.alg = newAlg;
        if (jumpTo === "start") p.toStart();
        else p.toEnd();
      },
      setVisualization: (mode: VisualizationMode) => {
        playerRef.current?.setAttribute("visualization", VIEW[mode] ?? "3d");
      },
      play: () => {
        playerRef.current?.play();
      },
      isSolved: async () => {
        const state = playerRef.current?.renderer?.currentState;
        return state ? isSolved(state) : false;
      },
      setMoveIndex: (moveIndex: number) => {
        playerRef.current?.seekToMove(moveIndex);
      },
    }));

    return <div ref={containerRef} className={`size-full ${className}`} />;
  }
);

CubeVisualisation.displayName = "CubeVisualisation";
