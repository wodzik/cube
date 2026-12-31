/**
 * TrainerPanel — shared session UI for all trainer modes (Solve, Algorithm
 * training, Attack). Composes TrainLayout with the concrete trainer
 * components so every page gets identical structure without duplicating
 * layout code.
 *
 * This is the "one shared shell" from plan.md §9 — pages differ only in
 * what they pass into these slots (header content, bottom content, cube
 * setup, target moves), never in layout or in which components render.
 *
 *   sequence slot → MoveSequenceDisplay + the just-finished-solve `summary` under it
 *   center  slot  → centerTop + [TimerDisplay/InspectionCountdown | controls + centerBottom] row + hintText
 *   cube    slot  → CubeVisualisation (+ flat view beside it) + Cube options
 *   stats   slot  → StatsChart
 */

import type { HeldAs } from "../logic/caseHold";
import type { TimerState, TimerTime } from "../logic/timerState";
import { timerRuns } from "../services/timing";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef } from "react";
import { TrainLayout, type PhoneView, type TrainLayoutMode } from "./TrainLayout";
import { MoveSequenceDisplay } from "./MoveSequenceDisplay";
import { CubeOptions, EdgeViewLegend } from "./CubeOptions";
import type { EdgeViewChoice } from "../hooks/useEdgeView";
import { EDGE_MASK_COLOURS } from "../logic/edgeView";
import { PocketHold } from "./PocketHold";
import type { CaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { CubeVisualisation, type CubeVisualisationRef, type VisualizationMode } from "./CubeVisualisation";
import type { StickeringMaskOrbits } from "../types/cube";
import { TimerDisplay } from "./TimerDisplay";
import { useKeptHeight } from "../hooks/useKeptHeight";
import { InspectionCountdown } from "./InspectionCountdown";
import { StatsChart } from "./StatsChart";
import type { TrackedProgress } from "../logic/cubecoreSequence";
import type { Frame, Mask } from "@wodzik/cubecore/core";
import { useHeldArrowTarget } from "../hooks/useHeldArrowTarget";
import type { Skin } from "@wodzik/cubecore/render";
import type { SequenceTracking } from "./MoveSequenceDisplay";

// Singles are whole moves; averages (Ao5 etc.) and axis ticks aren't.
const formatMoveCount = (v: number): string => (!Number.isFinite(v) ? "DNF" : Number.isInteger(v) ? String(v) : v.toFixed(2));

/** Wraps children in a real button only when there's something to do on click — otherwise a plain container, so idle timers aren't announced as buttons. */
function Tap({ onClick, className = "", children }: { onClick?: () => void; className?: string; children: ReactNode }) {
  if (!onClick) return <div className={className}>{children}</div>;
  return (
    // No opacity/filter hover effect on purpose: either would create a
    // stacking context, which pushed the timing bar's hover popup (inside
    // this button) behind the cube rendered next in the DOM. No native
    // `title` either — its tooltip sat on top of that same popup.
    <button
      type="button"
      onClick={onClick}
      aria-label="Open solve analysis"
      className={`text-left rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${className}`}
    >
      {children}
    </button>
  );
}

export interface TrainerPanelProps {
  // ── Layout ──
  /** The page's bar (PageBar). */
  header: ReactNode;
  bottom?: ReactNode;
  /** A page's own persistent sidebar, in its own column left of everything else — e.g. a recent-times list (see TrainLayout). */
  leftAside?: ReactNode;
  /** "side" (default): scramble above, timer beside the cube, chart + bottom list across the full width. "stack": timer above the cube, chart as a right column (unused) — see TrainLayout. */
  layout?: TrainLayoutMode;

  // ── Sequence bar ──
  sequenceContent?: ReactNode;
  moves: string[];
  progress: TrackedProgress | null;
  /** What the bar follows — see MoveSequenceDisplay / selectTracking. */
  tracking?: SequenceTracking | null;
  /** "scramble" (default) or "alg" — which cubecore element shows the sequence. */
  sequenceKind?: "scramble" | "alg";
  onRefresh?: () => void;
  showRefresh?: boolean;
  maxErrors?: number;
  totalErrorCount?: number;
  onReset?: () => void;
  /** Force the scramble/algorithm loading overlay even while `moves` still shows the previous (stale) sequence — see MoveSequenceDisplay. */
  loading?: boolean;
  loadingText?: string;
  /** See MoveSequenceDisplay: a generated scramble — its row's height is kept while it's being made. */
  reserveScramble?: boolean;
  /** See MoveSequenceDisplay — false for a static loadingText that isn't actually waiting on anything. */
  loadingSpinner?: boolean;
  completeText?: string;
  /** Show the eye icon that toggles maskMoves. */
  showMaskToggle?: boolean;
  /** Replace move letters with dots (progress coloring stays) — the "hide algorithm" toggle. */
  maskMoves?: boolean;
  onToggleMask?: () => void;
  /** No turn arrows on the cube, whatever the switch says — they'd give away moves that are to be remembered. */
  noArrows?: boolean;
  showErrorCount?: boolean;
  errorLabel?: string;
  sequenceTrailing?: ReactNode;
  /** Rendered above the sequence bar — e.g. a "Next scramble" label while the previous solve's summary is still up (see SolvePage.tsx). */
  sequenceTop?: ReactNode;
  /** Under the move sequence. */
  sequenceBottom?: ReactNode;
  /** Per-token prefix/suffix decorations (trigger parentheses) — see MoveSequenceDisplay. */
  sequenceDecorations?: Partial<Record<number, { prefix?: string; suffix?: string }>>;

  // ── Center column ──
  centerTop?: ReactNode;
  /** Under the hint line (a phone's one-line session figures). */
  centerFooter?: ReactNode;
  isInspecting?: boolean;
  inspectionSecondsLeft?: number;
  inspectionMode?: "wca" | "custom" | "unlimited";
  /** The big timer's time — TimerDisplay ticks a running one itself (see timerTime). */
  time: TimerTime;
  timerState: TimerState;
  timerClassName?: string;
  /** Show move count instead of time on the big timer, and chart `moveCounts` instead of `timesMs` — see StoredSession.moveCountOnly. */
  moveCountOnly?: boolean;
  moveCount?: number;
  hintText?: string | null;
  controls?: ReactNode;
  centerBottom?: ReactNode;
  /** Rendered directly UNDER the scramble bar, above the timer and cube — e.g. SolvePage's just-finished solve summary (TPS · turns · stage bar). */
  summary?: ReactNode;
  /** Keep the space above the timer at the tallest it has been — the scramble (with its "Next scramble" label and the last solve's summary) and the stage stepper that replaces it during a solve differ in height — so the timer and cube don't jump each time a solve starts or ends. */
  holdSequenceSpace?: boolean;
  /** A new value starts the kept space over — e.g. a page whose sequence content changes kind. */
  sequenceSpaceKey?: string;
  /** Makes the timer and `summary` clickable (e.g. to open the full solve analysis while the last result is being held). */
  onCenterClick?: () => void;

  /** A line right above the timer, over the page (a new best) — nothing moves for it. */
  timerNote?: ReactNode;
  /** Under the summary, not part of its button (the solve's detour notes). */
  summaryNote?: ReactNode;

  // ── Cube ──
  /** Drawn in the cube's cell, around and over the cube (SolveFinish). */
  cubeEffect?: ReactNode;
  cubeRef: RefObject<CubeVisualisationRef | null>;
  visualization?: VisualizationMode;
  stickering?: string;
  stickeringMaskOrbits?: StickeringMaskOrbits;
  /** A cubecore mask for the cube (overrides the stickering props). */
  cubeMask?: Mask | null;
  /** Show the 3D cube as held in this frame. */
  cubeOrientation?: Frame | null;
  /** A skin of the page's own for the cube (e.g. with letters). */
  cubeSkin?: Skin | null;
  background?: "none" | "checkered-transparent";
  controlPanel?: "none" | "bottom-row";
  dragInput?: "auto" | "none";
  /** The cube turns as a connected smart cube is held (default); false: it stays as shown. */
  followGyro?: boolean;
  /** The rotations the pictured algorithm begins with: turned by the gyroscope, the cube is shown as before them (CubeVisualisation). */
  cubeRegrip?: string;
  /** How the cube in the hands is held where the pictured one is held another way by its centres (CubeVisualisation). */
  cubeHeldAs?: HeldAs | null;
  /** The picture follows the written moves, not the cube's turns: how the cube is held now, for its turn arrows (useHeldArrowTarget). */
  arrowsHeld?: Frame;
  /** An edge-orientation exercise: how its edges are drawn, chosen in the cube's options (the page draws them so, in `cubeMask`). */
  edgeView?: EdgeViewChoice | null;
  /** Show translucent copies of the hidden faces' stickers (F2L back-sticker aid). */
  hintFacelets?: "none" | "floating";
  /** Distance of the floating hint stickers from the cube — see CubeVisualisation. */
  hintFaceletsElevation?: number;
  /** Second view of the hidden faces — "side-by-side" widens the cube cell to fit two cubes. */
  backView?: "none" | "top-right" | "side-by-side";
  /**
   * Ref for an auxiliary FLAT (unfolded-net "2D") view under the main cube.
   * When provided the flat player is ALWAYS mounted — so it stays in sync
   * with every imperative call the page fans out to it — and merely hidden
   * via CSS while `showFlatView` is false.
   */
  flatCubeRef?: RefObject<CubeVisualisationRef | null>;
  showFlatView?: boolean;
  /** The page's view options (back of the cube, flat view), for Cube options under the cube. */
  viewPrefs?: CaseViewPrefs;
  /** The case is on the screen only, turned from there on the cube: a smart 2x2 is told how to be held (PocketHold). */
  caseOnScreen?: boolean;
  /**
   * Rendered as a full-cover overlay directly on top of the cube (dimming
   * it) — e.g. a "Preparing engine…" state while a trainer regenerates for
   * a newly-picked type. Without this the cube keeps showing the PREVIOUS
   * type's scramble/mask (stale, sometimes actively misleading) until the
   * new one is ready, since the cube itself has no other loading affordance.
   */
  cubeOverlay?: ReactNode;
  cameraLatitude?: number;
  cameraLongitude?: number;
  cubeSetupAlg?: string;
  cubeSetupAnchor?: "start" | "end";
  cubeAlg?: string;

  // ── Stats chart ──
  timesMs: number[];
  /** Per-solve move counts, same order as `timesMs` — charted instead of times when `moveCountOnly` is set. */
  moveCounts?: number[];
  statsLabel?: string;
  /** Defaults to "fill" (matches the timer+cube column's height) in "stack" layout, or 280px in "side" layout (every page), where the chart is a fixed-height block above the case list. */
  statsHeight?: number | "fill";
  showAo12?: boolean;
  /** A solve in the chart was clicked: its place in `timesMs`. */
  onPickSolve?: (i: number) => void;
  /** Rendered ABOVE the chart, inside the same (now fixed-width, page-height) stats column — e.g. a page's own attempt-summary card. Not used by SolvePage, which shows its just-finished solve via `centerReplacement` instead (see SolvePage.tsx). */
  statsAside?: ReactNode;

  // ── Phones ──
  /** A phone's own layout by the page's phase (TrainLayout's PhoneView). */
  phone?: PhoneView;
  /** Phones, while mixing: a line in the timer's place (the last time). */
  phoneLine?: ReactNode;
}

export function TrainerPanel({
  header,
  bottom,
  leftAside,
  layout = "side",
  sequenceContent,
  moves,
  progress,
  tracking,
  sequenceKind,
  onRefresh,
  showRefresh,
  maxErrors,
  totalErrorCount,
  onReset,
  loading,
  loadingText,
  reserveScramble,
  loadingSpinner,
  completeText,
  showMaskToggle,
  maskMoves,
  onToggleMask,
  noArrows = false,
  showErrorCount,
  errorLabel,
  sequenceTrailing,
  sequenceTop,
  sequenceBottom,
  sequenceDecorations,
  centerTop,
  centerFooter,
  isInspecting = false,
  inspectionSecondsLeft = 0,
  inspectionMode = "wca",
  time,
  timerState,
  timerClassName = "text-6xl xl:text-7xl font-extrabold",
  moveCountOnly = false,
  moveCount = 0,
  hintText,
  controls,
  centerBottom,
  summary,
  holdSequenceSpace,
  sequenceSpaceKey,
  onCenterClick,
  timerNote,
  summaryNote,
  cubeEffect,
  cubeRef,
  visualization = "3D",
  stickering,
  stickeringMaskOrbits,
  cubeMask,
  cubeOrientation,
  cubeSkin,
  background = "none",
  controlPanel = "none",
  dragInput = "auto",
  followGyro = true,
  cubeRegrip,
  cubeHeldAs,
  arrowsHeld,
  edgeView,
  hintFacelets,
  hintFaceletsElevation,
  backView = "none",
  flatCubeRef,
  showFlatView = false,
  viewPrefs,
  caseOnScreen = false,
  cubeOverlay,
  cameraLatitude,
  cameraLongitude,
  cubeSetupAlg,
  cubeSetupAnchor,
  cubeAlg,
  timesMs,
  moveCounts = [],
  statsLabel = "Statistics",
  statsHeight = layout === "side" ? 280 : "fill",
  onPickSolve,
  showAo12,
  statsAside,
  phone,
  phoneLine,
}: TrainerPanelProps) {
  const edgeColors = edgeView?.view === "orientation" ? EDGE_MASK_COLOURS : undefined;
  const arrowTarget = useHeldArrowTarget(() => cubeRef.current?.arrowTarget(), arrowsHeld);
  // A phone's running solve has the whole screen: the app's header and the page's bar are put away (style.css).
  const phoneSolving = phone?.phase === "solving";
  useEffect(() => {
    if (!phoneSolving) return;
    document.documentElement.dataset.phoneFocus = "";
    return () => void delete document.documentElement.dataset.phoneFocus;
  }, [phoneSolving]);
  // The same function on every render: the chart isn't drawn again for it.
  const pickRef = useRef(onPickSolve);
  pickRef.current = onPickSolve;
  const pick = useCallback((i: number) => pickRef.current?.(i), []);
  // By the clock, not the look: Time Attack's goes on between cases.
  const timing = "since" in time || isInspecting;
  useEffect(() => (timing ? timerRuns() : undefined), [timing]);
  const sequenceSlot = useKeptHeight<HTMLDivElement>(holdSequenceSpace, sequenceSpaceKey);
  return (
    <TrainLayout
      header={header}
      leftAside={leftAside}
      layout={layout}
      phone={phone}
      sequence={
        <div ref={sequenceSlot.ref} className="w-full" style={{ minHeight: sequenceSlot.minHeight || undefined }}>
          {sequenceTop}
          {sequenceContent ?? (
            <MoveSequenceDisplay
              moves={moves}
              progress={progress}
              tracking={tracking}
              kind={sequenceKind}
              arrowTarget={noArrows ? undefined : arrowTarget}
              decorations={sequenceDecorations}
              onRefresh={onRefresh}
              showRefresh={showRefresh}
              maxErrors={maxErrors}
              totalErrorCount={totalErrorCount}
              onReset={onReset}
              loading={loading}
              loadingText={loadingText}
              reserve={reserveScramble}
              loadingSpinner={loadingSpinner}
              completeText={completeText}
              showMaskToggle={showMaskToggle}
              maskMoves={maskMoves}
              onToggleMask={onToggleMask}
              showErrorCount={showErrorCount}
              errorLabel={errorLabel}
              extraControls={sequenceTrailing}
            />
          )}
          {sequenceBottom}

          {/* The just-finished-solve summary (stats + stage timing bar) sits
              right under the scramble — above the timer and cube, spanning
              the same block — instead of squeezed under the timer. Still
              clickable: opens the solve analysis. */}
          {summary && (
            <Tap onClick={onCenterClick} className="tp-summary w-full flex justify-center mt-4">
              {summary}
            </Tap>
          )}
          {/* Under it, with buttons of its own (so not inside the one above); it takes no room, and nothing moves when it comes. */}
          {summaryNote && (
            <div className="tp-summary relative h-0 w-full">
              {/* Only the note itself takes clicks: beside it, what's underneath (the cube, the timer) still does. */}
              <div className="absolute inset-x-0 top-1.5 z-10 flex justify-center pointer-events-none [&>*]:pointer-events-auto">{summaryNote}</div>
            </div>
          )}
        </div>
      }
      center={
        <>
          {centerTop}

          {/* Timer row: the big number with its controls (reset/cancel/ready)
              sitting BESIDE it, so the column under the scramble stays one
              compact block instead of a tall stack of separate rows. On
              phones the controls always sit under the timer (they'd fit
              beside it in one phase and wrap in the next, moving the cube),
              and their row keeps one height whichever buttons it holds. */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-x-6 gap-y-3">
            {phoneLine && <div className="tp-phone-line hidden">{phoneLine}</div>}
            <Tap onClick={onCenterClick} className={`tp-timer relative ${isInspecting ? "tp-inspecting" : ""}`}>
              {timerNote && <div className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap">{timerNote}</div>}
              {isInspecting ? (
                <InspectionCountdown secondsLeft={inspectionSecondsLeft} mode={inspectionMode} />
              ) : (
                <TimerDisplay
                  time={time}
                  state={timerState}
                  className={timerClassName}
                  moveCountOnly={moveCountOnly}
                  moveCount={moveCount}
                />
              )}
            </Tap>
            {(controls || centerBottom) && (
              <div className="tp-controls flex flex-wrap items-center justify-center gap-2 min-h-[2.125rem]">
                {controls}
                {centerBottom}
              </div>
            )}
          </div>

          {/* Always a line, empty when there's no hint (a running solve): the timer and cube don't move as hints come and go. No animation: an endless one, even on an empty line, repaints the window on every frame. */}
          <p className="tp-hint text-gray-500 text-sm tracking-wide text-center" aria-hidden={!hintText}>
            {hintText || "\u00a0"}
          </p>
          {centerFooter}
        </>
      }
      cube={
        <div className="flex flex-col items-center gap-3">
          {/* Cube alone: centered. With the flat view shown: the two sit
              side by side as equal cells, symmetric about the column's
              center (stacked on phones). */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-10">
            <div
              className={`tp-cube-cell relative ${
                backView === "side-by-side" ? "w-[min(calc(100vw-2rem),36rem)] xl:w-[44rem] aspect-[2/1]" : "w-72 sm:w-80 xl:w-96 aspect-square"
              }`}
            >
              <CubeVisualisation
                ref={cubeRef}
                visualization={visualization}
                stickering={stickering}
                stickeringMaskOrbits={stickeringMaskOrbits}
                mask={cubeMask}
                orientation={cubeOrientation}
                followGyro={followGyro}
                regrip={cubeRegrip}
                heldAs={cubeHeldAs}
                skin={cubeSkin}
                maskColors={edgeColors}
                background={background}
                controlPanel={controlPanel}
                dragInput={dragInput}
                hintFacelets={hintFacelets}
                hintFaceletsElevation={hintFaceletsElevation}
                backView={backView}
                cameraLatitude={cameraLatitude}
                cameraLongitude={cameraLongitude}
                setupAlg={cubeSetupAlg}
                setupAnchor={cubeSetupAnchor}
                alg={cubeAlg}
                className="size-full"
              />
              {cubeEffect}
              {cubeOverlay && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-gray-950/85">
                  {cubeOverlay}
                </div>
              )}
            </div>
            {flatCubeRef && (
              <div className={`w-72 sm:w-80 xl:w-96 aspect-square ${showFlatView ? "" : "hidden"}`}>
                <CubeVisualisation
                  ref={flatCubeRef}
                  visualization="2D"
                  stickering={stickering}
                  stickeringMaskOrbits={stickeringMaskOrbits}
                  mask={cubeMask}
                  maskColors={edgeColors}
                  orientation={cubeOrientation}
                  background="none"
                  controlPanel="none"
                  dragInput="none"
                  setupAlg={cubeSetupAlg}
                  setupAnchor={cubeSetupAnchor}
                  alg={cubeAlg}
                  className="size-full"
                />
              </div>
            )}
          </div>
          <div className="tp-cube-options flex flex-wrap items-center justify-center gap-2">
            <CubeOptions prefs={viewPrefs} edges={edgeView} />
            {caseOnScreen && <PocketHold />}
          </div>
          {edgeView?.view === "orientation" && <EdgeViewLegend />}
        </div>
      }
      stats={
        <div className="px-4 sm:px-6 pt-6 pb-8 flex flex-col gap-6 h-full">
          {statsAside && <div className="shrink-0">{statsAside}</div>}
          <div className="flex-1 min-w-0 flex flex-col">
            <h3 className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-4 shrink-0">
              {statsLabel}
            </h3>
            <div className="flex-1 min-h-0 flex flex-col">
              {moveCountOnly ? (
                <StatsChart values={moveCounts} formatValue={formatMoveCount} height={statsHeight} showAo12={showAo12} onPick={onPickSolve && pick} />
              ) : (
                <StatsChart values={timesMs} height={statsHeight} showAo12={showAo12} onPick={onPickSolve && pick} />
              )}
            </div>
          </div>
        </div>
      }
      bottom={bottom}
    />
  );
}
