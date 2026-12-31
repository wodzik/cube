/**
 * AlgWindow — an algorithm's popup, offered next to every algorithm card and
 * variant. Two sides of one window, switched in its header:
 *
 *  - **Watch**: the algorithm animated from its case to solved, with play /
 *    pause / step / scrub controls under the cube and the turn being made
 *    drawn on it. For learners who don't read notation fluently yet.
 *  - **Try**: the cube pre-set to the case and the algorithm as a followed
 *    move bar, to do it on the smart cube a few times — e.g. before making a
 *    variant the default. Its attempts are NOT recorded to the variant's
 *    stats: a scratch space for deciding, not practice.
 *
 * The cube sits in the same place on both, with the same "Cube options" under
 * it (the back of the cube on both; arrows, gyroscope and "Mark as solved" on
 * Try). A window given a `startSetup` (a moment of a solve) is Watch alone:
 * there is no case to try.
 *
 * Try has its own SessionProvider (mode "algorithm", nested inside the host
 * page's — context shadowing keeps them apart) and its own useSmartCube
 * listener. Every listener receives every move, so a page with a drill of its
 * own keeps quiet while this is on Try: see services/tryWindow.
 *
 * z-[60]: must stack above CaseEdit's z-50 overlay when opened from a
 * variant row.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Hand, RotateCcw, X } from "lucide-react";
import { useModalLayer } from "../hooks/useModalLayer";
import { CubeVisualisation, type CubeVisualisationRef } from "./CubeVisualisation";
import { CubeOptions } from "./CubeOptions";
import { ConnectionPanel } from "./ConnectionPanel";
import { MoveSequenceDisplay } from "./MoveSequenceDisplay";
import { TimerDisplay } from "./TimerDisplay";
import { stripLeadingRotations, invertSequence, buildCaseSetupAlg } from "../logic/moveParser";
import { pictureRotations, pictureChange, pictureTurns, sequenceProgress } from "../logic/cubecoreSequence";
import { parseDecoratedAlg } from "../data/academy";
import type { Frame, Mask } from "@wodzik/cubecore/core";
import { cubeAlg, heldOrientation } from "../logic/heldAs";
import type { StickeringMaskOrbits } from "../types/cube";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { usePuzzle } from "../hooks/usePuzzle";
import { setupFor } from "../logic/puzzle";
import { formatTimeMs } from "../logic/statistics";
import { useSmartCube } from "../hooks/useSmartCube";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { useHeldArrowTarget } from "../hooks/useHeldArrowTarget";
import { useCaseViewPrefs, type CaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { timerTime } from "../logic/timerState";
import { timerRuns } from "../services/timing";
import { tryWindowOpened } from "../services/tryWindow";
import type { SessionConfig } from "../types/session";

export type AlgWindowTab = "watch" | "try";

const TRY_CONFIG: SessionConfig = {
  mode: "algorithm",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

/** How the cube is seen when the caller has no view of its own for the case. */
const CAMERA = { latitude: 35, longitude: 30 };

interface CubeLook {
  /** Inherit the case's display mode: named stickering (Practice groups)… */
  stickering?: string;
  /** …or custom mask (Academy step views). Takes precedence over `stickering`. */
  stickeringMaskOrbits?: StickeringMaskOrbits;
  /** A cubecore mask (over the stickering props). */
  cubeMask?: Mask;
  /** How the cube is held — `alg` is written for that grip, and its turns are followed in it. */
  heldFrame?: Frame;
  /** The case itself, as moves from solved, when its algorithm doesn't end on a solved cube (AlgorithmCase.setup). */
  caseSetup?: string;
}

interface AlgWindowProps extends CubeLook {
  title: string;
  subtitle?: string;
  /** Display notation — may contain trigger parentheses. */
  alg: string;
  /** Start from this cube (moves from solved, how it's held included) instead of the algorithm's own case — e.g. a moment of a solve. Watch alone. */
  startSetup?: string;
  /** The side it opens on (default "watch"). */
  tab?: AlgWindowTab;
  /** The case's own view of the cube, the same on both sides (default: from the front right, a little above). */
  camera?: { latitude: number; longitude: number };
  /** Above the modal it's opened from (default z-[60]). */
  layerClassName?: string;
  /** An attempt on Try got done. */
  onTried?: () => void;
  onClose: () => void;
}

const TABS: { id: AlgWindowTab; label: string; icon: typeof Eye; title: string }[] = [
  { id: "watch", label: "Watch", icon: Eye, title: "See the algorithm done, move by move" },
  { id: "try", label: "Try", icon: Hand, title: "Do it on your smart cube — not saved to its stats" },
];

export function AlgWindow({ title, subtitle, alg, startSetup, tab: firstTab = "watch", camera, layerClassName = "z-[60]", onTried, onClose, ...look }: AlgWindowProps) {
  const tryable = startSetup === undefined;
  const [tab, setTab] = useState<AlgWindowTab>(tryable ? firstTab : "watch");
  // Kept here, over both sides: a look at Watch between attempts doesn't lose them.
  const [attemptsMs, setAttemptsMs] = useState<number[]>([]);
  // The window's own view of the cube, apart from any page's. Its "f2l" bucket: the hidden faces shown unless switched off, as Watch always had them.
  const prefs = useCaseViewPrefs(true, "window");

  // On the modal stack (page keys pause, Escape closes it when on top), focus kept in its card.
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, cardRef);
  const pressedOutside = useRef(false);

  return (
    <div
      className={`fixed inset-0 ${layerClassName} flex items-center justify-center bg-black/80 p-4`}
      // A click beside the card closes Watch. Not Try, whose attempts would go with it; and only a click that began there —
      // not a drag of the cube let go outside the card, nor the click that closed the cube's options.
      onPointerDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget && !optionsOpen(cardRef.current);
      }}
      onClick={(e) => {
        if (tab === "watch" && pressedOutside.current && e.target === e.currentTarget) onClose();
        pressedOutside.current = false;
      }}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-lg max-h-full flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06] shrink-0">
          <div className="min-w-0">
            <h2 className="text-white font-semibold text-base truncate">{title}</h2>
            {subtitle && <p className="text-gray-500 text-xs mt-0.5 truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {tryable && (
              <div role="tablist" aria-label="Watch or try" className="flex p-0.5 rounded-xl bg-white/[0.05]">
                {TABS.map(({ id, label, icon: Icon, title: tip }) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={tab === id}
                    title={tip}
                    onClick={() => setTab(id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] text-xs font-semibold transition-colors ${
                      tab === id ? "bg-white/[0.12] text-white" : "text-gray-400 hover:text-gray-100"
                    }`}
                  >
                    <Icon size={13} /> {label}
                  </button>
                ))}
              </div>
            )}
            <button onClick={onClose} aria-label="Close" className="p-1.5 text-gray-500 hover:text-gray-200 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {tab === "try" ? (
            <SessionProvider config={TRY_CONFIG}>
              <TrySide alg={alg} camera={camera ?? CAMERA} prefs={prefs} attemptsMs={attemptsMs} onAttempt={(ms) => {
                setAttemptsMs((a) => [...a, ms]);
                onTried?.();
              }} {...look} />
            </SessionProvider>
          ) : (
            <WatchSide alg={alg} startSetup={startSetup} camera={camera ?? CAMERA} prefs={prefs} {...look} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Are the cube's options (a Popover in the card, a dialog of its own) open? */
const optionsOpen = (card: HTMLElement | null): boolean => !!card?.querySelector('[role="dialog"]');

/** The cube's place, the same on both sides: a square, or two of them for the cube with its back beside it. Capped on short viewports, where the card must fit the visible area. */
function CubeBox({ prefs, children }: { prefs: CaseViewPrefs; children: React.ReactNode }) {
  return (
    <div className={`mx-auto w-full bg-gray-950/50 ${prefs.backView === "side-by-side" ? "aspect-[2/1]" : "aspect-square max-w-[min(100%,45svh)] min-w-48"}`}>{children}</div>
  );
}

/** The cube's look from the window's "Cube options". */
const backProps = (prefs: CaseViewPrefs) =>
  ({ hintFacelets: prefs.backStickers ? "floating" : "none", hintFaceletsElevation: prefs.hintElevation, backView: prefs.backView }) as const;

function WatchSide({ alg, startSetup, camera, prefs, stickering, stickeringMaskOrbits, cubeMask, heldFrame, caseSetup }: CubeLook & { alg: string; startSetup?: string; camera: { latitude: number; longitude: number }; prefs: CaseViewPrefs }) {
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
    if (caseSetup !== undefined && !heldFrame) return { plain: tokens.join(" "), setup: caseSetup };
    const own = stripLeadingRotations(tokens);
    const displayTokens = heldFrame ? cubeAlg(own.join(" "), heldFrame).split(" ") : own;
    return {
      plain: displayTokens.join(" "),
      setup: displayTokens.length === 0 ? "" : invertSequence(displayTokens).join(" "),
    };
  }, [alg, startSetup, caseSetup, heldFrame]);

  return (
    <>
      <CubeBox prefs={prefs}>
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
          playbackArrows
          tempoScale={1}
          cameraLatitude={camera.latitude}
          cameraLongitude={camera.longitude}
          {...backProps(prefs)}
          className="size-full"
        />
      </CubeBox>
      <div className="flex flex-wrap items-center justify-center gap-2 px-5 py-2 border-t border-white/[0.06]">
        <CubeOptions prefs={prefs} flat={false} live={false} inWindow />
      </div>
      <div className="px-5 py-4 border-t border-white/[0.06]">
        <p className="font-mono text-sm text-gray-200 break-words">{alg}</p>
        <p className="text-[11px] text-gray-600 mt-1.5">
          Press play or step through the moves with the controls under the cube — the arrow shows the move being made. Drag the cube to change the view.
        </p>
      </div>
    </>
  );
}

interface TrySideProps extends CubeLook {
  alg: string;
  camera: { latitude: number; longitude: number };
  prefs: CaseViewPrefs;
  attemptsMs: number[];
  onAttempt: (ms: number) => void;
}

function TrySide({ alg, camera, prefs, attemptsMs, onAttempt, stickering, stickeringMaskOrbits, cubeMask, heldFrame, caseSetup }: TrySideProps) {
  const puzzle = usePuzzle();
  const { state } = useSession();
  const cubeRef = useRef<CubeVisualisationRef>(null);
  const [round, setRound] = useState(0);
  // The turns alone: the parentheses of a trigger are for reading.
  const turns = useMemo(() => parseDecoratedAlg(alg).tokens.join(" "), [alg]);

  const tokens = useMemo(() => turns.split(/\s+/).filter(Boolean), [turns]);
  const leading = tokens.length - stripLeadingRotations(tokens).length;
  /** The turns drawn on the picture since the case was set up (pictureTurns). */
  const turnsDrawnRef = useRef<string[]>([]);

  // The page under the window keeps its own drill quiet meanwhile (services/tryWindow).
  useEffect(() => tryWindowOpened(), []);

  // Another go at the algorithm after each attempt (hooks/useCaseDrill): moves
  // made while one wraps up are held for the next, so it can be executed
  // several times back to back. Times stay local (never persisted).
  const drill = useCaseDrill({
    view: {
      reset: () => cubeRef.current?.reset(),
      setSetupAlgorithm: (setup, a = "") => cubeRef.current?.setSetupAlgorithm(setup, a),
      addMove: (move) => cubeRef.current?.addMove(move),
    },
    armKey: `${turns}|${caseSetup ?? ""}|${round}`,
    // The picture follows the algorithm's own tokens as each is done (below), not the cube's turns: after a
    // rotation the cube reports its turns by the faces' colours, which are other layers of the picture.
    mirrorMoves: false,
    arm: () => {
      turnsDrawnRef.current = [];
      const setup = caseSetup ?? setupFor(puzzle, buildCaseSetupAlg(turns));
      return heldFrame ? { alg: turns, setup: cubeAlg(setup, heldFrame), orientation: heldOrientation(heldFrame) } : { alg: turns, setup };
    },
    onComplete: ({ timeMs }) => onAttempt(timeMs),
    advanceAfterMs: 1200,
    onAdvance: () => setRound((r) => r + 1),
  });

  const cube = useSmartCube({ onMove: drill.onMove });

  // (From the move log, not selectCurrentProgress: that is null once the phase is "done", and the last token would never be drawn.)
  const liveProgress = useMemo(
    () => (state.target ? sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move)) : null),
    [state.targetNotation, state.target, state.moveLog],
  );
  // The picture is where the cube is: the written moves done so far, then a slip — and each taken back when it is undone.
  // (The rotations it begins with are not in the setup either: the case is pictured as after them.)
  // (Only of the algorithm shown: when it changes, the attempt held is still the last one's.)
  const shownProgress = liveProgress && state.targetNotation === turns ? liveProgress : null;
  const arrowTarget = useHeldArrowTarget(() => cubeRef.current?.arrowTarget(), shownProgress?.held, heldFrame);
  const wantedTurns = shownProgress ? pictureTurns(shownProgress, tokens, leading) : [];
  useEffect(() => {
    if (!liveProgress) return;
    // (Held another way, the picture's faces are the cube's own: a turn is re-lettered for them, as Watch's are.)
    for (const turn of pictureChange(turnsDrawnRef.current, wantedTurns)) cubeRef.current?.addMove(heldFrame ? cubeAlg(turn, heldFrame) : turn);
    turnsDrawnRef.current = wantedTurns;
    // (And once after each new target: the picture was set up anew, whatever was wanted before.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedTurns.join(" "), state.target]);

  // The case from its start again: the turns held for the next go and the pending next go are dropped, the attempt under way is not counted.
  const startOver = () => {
    drill.clear();
    setRound((r) => r + 1);
  };
  const cubeRowRef = useRef<HTMLDivElement>(null);
  const startOverRef = useRef(startOver);
  startOverRef.current = startOver;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "r" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (optionsOpen(cubeRowRef.current)) return; // the keys are the options' meanwhile
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      startOverRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");
  const timing = "since" in time;
  useEffect(() => (timing ? timerRuns() : undefined), [timing]);
  const timerState: "idle" | "solving" | "solved" = state.phase === "active" ? "solving" : state.phase === "done" ? "solved" : "idle";
  const hintText = !cube.connected
    ? "Connect your cube to try it"
    : state.phase === "setup"
      ? "Bring your cube to the case shown, then make the first move"
      : state.phase === "done"
        ? "Nice — resetting for another go…"
        : null;

  const bestMs = attemptsMs.length > 0 ? Math.min(...attemptsMs) : null;

  return (
    <>
      <CubeBox prefs={prefs}>
        <CubeVisualisation
          ref={cubeRef}
          visualization="3D"
          cameraLatitude={camera.latitude}
          cameraLongitude={camera.longitude}
          stickering={stickering}
          stickeringMaskOrbits={stickeringMaskOrbits}
          mask={cubeMask}
          orientation={heldFrame}
          followGyro
          regrip={pictureRotations(tokens, shownProgress)}
          {...backProps(prefs)}
          setupAlg=""
          className="size-full"
        />
      </CubeBox>
      <div ref={cubeRowRef} className="flex flex-wrap items-center justify-center gap-2 px-5 py-2 border-t border-white/[0.06]">
        <ConnectionPanel cube={cube} onConnectCube={cube.connect} onDisconnectCube={cube.disconnect} />
        <CubeOptions prefs={prefs} flat={false} inWindow />
      </div>
      <div className="px-5 py-4 border-t border-white/[0.06]">
        <MoveSequenceDisplay
          moves={tokens}
          progress={selectCurrentProgress(state)}
          tracking={selectTracking(state)}
          kind="alg"
          completeText="Done!"
          arrowTarget={arrowTarget}
        />
      </div>
      <div className="px-5 py-4 border-t border-white/[0.06] flex flex-col items-center gap-2">
        <div className="flex items-center gap-3">
          <TimerDisplay time={time} state={timerState} className="text-4xl font-extrabold" />
          <button onClick={startOver} title="The case from its start again — the attempt under way isn't counted (R)" className="btn-secondary text-xs">
            <RotateCcw size={13} /> Start over
          </button>
        </div>
        {/* Always a line: the timer doesn't move as hints come and go. */}
        <p className="text-gray-500 text-sm tracking-wide text-center" aria-hidden={!hintText}>
          {hintText || "\u00a0"}
        </p>
        {attemptsMs.length > 0 && (
          <div className="w-full">
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-1.5 text-center">
              Attempts {bestMs !== null && <>· best <span className="text-emerald-400">{formatTimeMs(bestMs)}</span></>}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {attemptsMs.map((ms, i) => (
                <span key={i} className={`px-2 py-0.5 rounded-md text-xs font-mono tabular-nums ${ms === bestMs ? "bg-emerald-500/15 text-emerald-400" : "bg-white/[0.05] text-gray-300"}`}>
                  {formatTimeMs(ms)}
                </span>
              ))}
            </div>
          </div>
        )}
        <p className="text-[11px] text-gray-600 text-center">Attempts here are not saved to the algorithm's stats.</p>
      </div>
    </>
  );
}
