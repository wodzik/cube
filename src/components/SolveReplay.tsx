/**
 * SolveReplay — a recorded solve on cubecore's <cube-player>: the scramble,
 * then every move at the moment it was made (real time, pauses included),
 * with the stages as a segmented bar over the controls (recognition hatched,
 * same colours as SolveTimingBar) — hover / playhead shows the stage, click
 * a stage to jump there.
 *
 * With rotations recorded (gyroscope), it's replayed as it was held: the
 * cube picked up in its grip, the x / y / z at their moments. With a gyro
 * track (GLOSSARY) and "Gyro" on, the cube turns as it was held instead —
 * the moves as the cube reported them, no x / y / z steps.
 *
 * `seekToStage` (ref) jumps to a stage's start (the stage rows in
 * SolveAnalysis).
 */

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { type OrientationSample, decodeOrientations } from "@wodzik/cubecore/timeline";
import { loadGyroTrack } from "../services/solveStore";
import { handTimes } from "../logic/handTimes";
import { useReplayGyro } from "../hooks/useReplayGyro";
import "@wodzik/cubecore/element";
import { cubeSizeOf, puzzleOf } from "../logic/puzzle";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { type Move, parseAlg } from "@wodzik/cubecore/core";
import type { Segment } from "@wodzik/cubecore/timeline";
import type { SolveRecord } from "../types/solve";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import { useCubeLook } from "../hooks/useCubeLook";
import { groupStageTimings, stageGroupShades, stageSlotLabel } from "./stageGroups";
import { stageCubeColors } from "./cubeColors";
import { useMoveReading } from "../hooks/useMoveReading";
import { type CurrentItem, type DisplayItem, heldTokens, plainTokens, playbackItems, slicedTokens } from "../logic/solveRotations";

export interface SolveReplayRef {
  /** Jump to the stage's start (else, with no timed stages — a move-count-only session — to the raw move index). */
  seekToStage: (stage: string, moveIndex: number) => void;
}

const HAND_COLOR = "#6b7280"; // gray-500, as in SolveTimingBar

/**
 * The stages as player segments: back to back, recognition first — between the pickup and the
 * put-down. The pickup has to be one: the player's "next section" from 0 skips the first stage
 * when nothing covers 0.
 */
export function stageSegmentsFor(timings: readonly StageTiming[], record: SolveRecord): Segment[] {
  // No timed stages (a move-count-only session): no times at all.
  if (!timings.some((t) => t.totalMs > 0)) return [];
  const { pickupMs, putDownMs } = handTimes(record);
  const segments: Segment[] = [];
  let at = pickupMs ?? 0;
  if (at > 0) segments.push({ start: 0, end: at, label: "Pickup", id: "pickup", color: HAND_COLOR });
  for (const group of groupStageTimings(timings)) {
    const [base, alt] = stageGroupShades(group.label);
    group.timings
      .filter((t) => t.totalMs > 0)
      .forEach((t, i) => {
        const cube = stageCubeColors(t, timings);
        const slot = stageSlotLabel(t.stage);
        segments.push({
          start: at,
          ...(t.recognitionMs > 0 ? { split: at + t.recognitionMs } : {}),
          end: at + t.totalMs,
          label: group.label,
          detail: group.timings.length > 1 ? (slot ?? t.stage) : undefined,
          id: t.stage,
          moves: t.moveCount,
          color: cube?.[0] ?? (i % 2 === 0 ? base : alt),
        });
        at += t.totalMs;
      });
  }
  if (putDownMs) segments.push({ start: record.timeMs - putDownMs, end: record.timeMs, label: "Put-down", id: "put-down", color: HAND_COLOR });
  return segments;
}

const pageTheme = () => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

interface SolveReplayProps {
  record: SolveRecord;
  timings: readonly StageTiming[];
  className?: string;
  /** The move (or rotation) last played — for marking it in the move lists. */
  onCurrent?: (current: CurrentItem | null) => void;
}

export const SolveReplay = forwardRef<SolveReplayRef, SolveReplayProps>(
  ({ record, timings, className = "", onCurrent }, ref) => {
    const host = useRef<HTMLDivElement>(null);
    const player = useRef<CubePlayer | null>(null);
    const segmentsRef = useRef<Segment[]>([]);
    const playerIndexRef = useRef<(raw: number) => number>((i) => i);
    const itemOfMoveRef = useRef<DisplayItem[]>([]);
    const loadedIdRef = useRef<string | null>(null);
    const onCurrentRef = useRef(onCurrent);
    onCurrentRef.current = onCurrent;
    const { skin } = useCubeLook();
    const skinSetRef = useRef(false);
    const reading = useMoveReading();
    const [gyroOn, toggleGyro] = useReplayGyro();
    // The solve's gyro track, if it has one (read for the replay only).
    const [track, setTrack] = useState<{ id: string; samples: OrientationSample[] } | null>(null);
    useEffect(() => {
      let live = true;
      void loadGyroTrack(record.id).then((bytes) => {
        if (!live) return;
        try {
          setTrack(bytes ? { id: record.id, samples: decodeOrientations(bytes) } : null);
        } catch {
          setTrack(null);
        }
      });
      return () => {
        live = false;
      };
    }, [record.id]);
    const samples = track?.id === record.id ? track.samples : null;
    const withTrack = gyroOn && !!samples && samples.length > 1;

    useEffect(() => {
      const p = document.createElement("cube-player") as CubePlayer;
      p.setAttribute("progress", "");
      p.setAttribute("markers", "");
      p.setAttribute("aria-label", "Solve replay");
      p.setAttribute("cube-size", String(cubeSizeOf(puzzleOf(record))));
      p.setAttribute("theme", pageTheme());
      p.style.width = "100%";
      p.style.height = "100%";
      p.style.minWidth = "0";
      p.style.minHeight = "0";
      // Controls and bar are drawn in currentColor — the page's text colour.
      p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      p.skin = skin; // before it's in the page: each skin set builds the whole cube
      skinSetRef.current = true;
      host.current?.append(p);
      player.current = p;
      let shown: DisplayItem | null = null;
      const onTime = () => {
        const item = p.applied > 0 ? (itemOfMoveRef.current[p.applied - 1] ?? null) : null;
        if (item === shown) return;
        shown = item;
        onCurrentRef.current?.(
          item ? (item.rotation ? { rotation: true, after: item.after! } : { rotation: false, first: item.first, last: item.last }) : null
        );
      };
      p.addEventListener("timeupdate", onTime);
      const themeWatch = new MutationObserver(() => {
        p.setAttribute("theme", pageTheme());
        p.style.color = pageTheme() === "light" ? "#1f2937" : "#e5e7eb";
      });
      themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => {
        themeWatch.disconnect();
        p.removeEventListener("timeupdate", onTime);
        p.remove();
        player.current = null;
      };
      // Mounted once; the skin's changes are the next effect's.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (skinSetRef.current) skinSetRef.current = false;
      else if (player.current) player.current.skin = skin;
    }, [skin]);

    useEffect(() => {
      const p = player.current;
      if (!p) return;
      // With rotations recorded (gyroscope): picked up as it was held, the
      // rotations in between, each move as it was seen. One step per shown
      // move: U U is one U2 (U' U' one U2', turned that way).
      // With the gyro track: the moves as reported (the track turns the cube), else as held.
      const held = withTrack ? null : heldTokens(record, reading);
      // Without rotations: the slices read from the moves alone, as the move lists show them.
      const sliced = withTrack || held ? null : slicedTokens(record, reading);
      const items = playbackItems(held ?? sliced ?? plainTokens(record));
      const moves: { move: Move; t: number }[] = [];
      const itemOfMove: DisplayItem[] = [];
      for (const item of items)
        for (const move of parseAlg(item.move)) {
          moves.push({ move, t: Math.max(0, item.t) });
          itemOfMove.push(item);
        }
      const scramble = parseAlg(held && record.startRotation ? `${record.scramble} ${record.startRotation}` : record.scramble);
      // Raw move index → the player's (rotations and collapsed runs shift it).
      const at: number[] = [];
      itemOfMove.forEach((item, n) => {
        for (let i = item.first; i <= item.last; i++) at[i] ??= n;
      });
      playerIndexRef.current = (i) => at[i] ?? i;
      itemOfMoveRef.current = itemOfMove;
      // Switching Gyro (or the track arriving) keeps the moment in the same solve.
      const sameSolve = loadedIdRef.current === record.id;
      const resumeAt = sameSolve ? p.currentTime : 0;
      p.recording = { scramble, moves, totalMs: Math.max(record.timeMs, moves.at(-1)?.t ?? 0), ...(withTrack && samples ? { orientations: samples } : {}) };
      loadedIdRef.current = record.id;
      if (resumeAt > 0) p.seek(resumeAt);
    }, [record, reading, withTrack, samples]);

    useEffect(() => {
      segmentsRef.current = stageSegmentsFor(timings, record);
      if (player.current) player.current.segments = segmentsRef.current;
    }, [timings, record]);

    useImperativeHandle(ref, () => ({
      seekToStage: (stage, moveIndex) => {
        const p = player.current;
        if (!p) return;
        const s = segmentsRef.current.find((x) => x.id === stage);
        if (s) p.seek(s.start);
        else p.seekToMove(playerIndexRef.current(moveIndex));
      },
    }));

    return (
      <div className={`relative ${className}`}>
        <div ref={host} className="size-full" />
        {samples && samples.length > 1 && (
          <button
            type="button"
            onClick={toggleGyro}
            aria-pressed={gyroOn}
            title={gyroOn ? "Turning as held (gyroscope) — click for rotations as x / y / z" : "Rotations as x / y / z — click to turn as held (gyroscope)"}
            className={`absolute top-1 right-1 px-2 py-0.5 rounded text-[11px] font-medium ${gyroOn ? "bg-gray-700 text-gray-100" : "bg-transparent text-gray-400 hover:text-gray-200"}`}
          >
            Gyro
          </button>
        )}
      </div>
    );
  }
);
SolveReplay.displayName = "SolveReplay";
