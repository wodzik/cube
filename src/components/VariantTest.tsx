/**
 * VariantTest — "test drive" popup for a single algorithm variant, opened
 * from CaseEdit's variant list: cube preview pre-set to the case state +
 * the algorithm as a tracked move bar, so the variant can be tried on the
 * physical cube a few times BEFORE committing to it as the default.
 *
 * Self-contained: its own SessionProvider (mode "algorithm", nested inside
 * the host page's provider — context shadowing keeps them independent) and
 * its own useSmartCube listener against the app-global cube connection.
 * NOTE FOR HOST PAGES: every useSmartCube listener receives every move, so
 * a page rendering CaseEdit must suppress its own onMove while the edit
 * modal is open — otherwise test moves would also drive the drill running
 * underneath (see TrainingPage/AttackPage).
 *
 * Attempts here are deliberately NOT recorded to the variant's stats —
 * it's a scratch space for deciding, not practice.
 */

import { useEffect, useRef, useState } from "react";
import { useModalLayer } from "../hooks/useModalLayer";
import { X } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { buildCaseSetupAlg } from "../logic/moveParser";
import { usePuzzle } from "../hooks/usePuzzle";
import { setupFor } from "../logic/puzzle";
import { resolveStickeringProps } from "../services/algGroupRegistry";
import { formatTimeMs } from "../logic/statistics";
import { useSmartCube } from "../hooks/useSmartCube";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { MoveSequenceDisplay } from "./MoveSequenceDisplay";
import { CubeVisualisation, type CubeVisualisationRef } from "./CubeVisualisation";
import { ConnectionPanel } from "./ConnectionPanel";
import { TimerDisplay } from "./TimerDisplay";
import { timerTime } from "../logic/timerState";
import { timerRuns } from "../services/timing";
import type { SessionConfig } from "../types/session";
import type { Frame, Mask } from "@wodzik/cubecore/core";
import { cubeAlg, heldOrientation } from "../logic/heldAs";
import type { DisplayConfig } from "../types/algorithm";

const TEST_CONFIG: SessionConfig = {
  mode: "algorithm",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

interface VariantTestProps {
  caseName: string;
  variantName: string;
  alg: string;
  displayConfig: DisplayConfig;
  /** How the cube is held, when not white up — `alg` is written for that grip, and its turns are followed in it. */
  heldFrame?: Frame;
  /** A cubecore mask (over the display config's stickering). */
  cubeMask?: Mask;
  onClose: () => void;
}

export function VariantTest(props: VariantTestProps) {
  return (
    <SessionProvider config={TEST_CONFIG}>
      <VariantTestInner {...props} />
    </SessionProvider>
  );
}

function VariantTestInner({ caseName, variantName, alg, displayConfig, heldFrame, cubeMask, onClose }: VariantTestProps) {
  const puzzle = usePuzzle();
  const { state } = useSession();
  const cubeRef = useRef<CubeVisualisationRef>(null);
  const [attemptsMs, setAttemptsMs] = useState<number[]>([]);
  const [round, setRound] = useState(0);

  // Another go at the variant after each attempt (hooks/useCaseDrill): moves
  // made while one wraps up are held for the next, so it can be executed
  // several times back to back. Times stay local (never persisted).
  const drill = useCaseDrill({
    view: {
      reset: () => cubeRef.current?.reset(),
      setSetupAlgorithm: (setup, a = "") => cubeRef.current?.setSetupAlgorithm(setup, a),
      addMove: (move) => cubeRef.current?.addMove(move),
    },
    armKey: `${alg}|${round}`,
    arm: () => {
      const setup = setupFor(puzzle, buildCaseSetupAlg(alg));
      return heldFrame ? { alg, setup: cubeAlg(setup, heldFrame), orientation: heldOrientation(heldFrame) } : { alg, setup };
    },
    onComplete: ({ timeMs }) => setAttemptsMs((a) => [...a, timeMs]),
    advanceAfterMs: 1200,
    onAdvance: () => setRound((r) => r + 1),
  });

  const cube = useSmartCube({ onMove: drill.onMove });

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");

  // On the modal stack (page keys pause, Escape closes it when on top), focus kept in its card.
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, cardRef);

  const progress = selectCurrentProgress(state);
  const tokens = alg.trim().split(/\s+/).filter(Boolean);
  const bestMs = attemptsMs.length > 0 ? Math.min(...attemptsMs) : null;

  const timing = "since" in time;
  useEffect(() => (timing ? timerRuns() : undefined), [timing]);
  const timerState: "idle" | "solving" | "solved" =
    state.phase === "active" ? "solving" : state.phase === "done" ? "solved" : "idle";
  const hintText = !cube.connected
    ? "Connect your cube to try it"
    : state.phase === "setup"
      ? "Make a move on the cube to start"
      : state.phase === "done"
        ? "Nice — resetting for another go…"
        : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-3xl max-h-full flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
          <div>
            <h2 className="text-white font-semibold text-base">{heldFrame ? caseName : `Test variant — ${variantName}`}</h2>
            <p className="text-gray-500 text-xs mt-0.5">
              {heldFrame ? "White down, green in front" : caseName} · attempts here are not saved to its stats
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ConnectionPanel cube={cube} onConnectCube={cube.connect} onDisconnectCube={cube.disconnect} />
            <button onClick={onClose} className="p-1.5 text-gray-500 hover:text-gray-200 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-5 border-b border-white/[0.06]">
          <MoveSequenceDisplay moves={tokens} progress={progress} tracking={selectTracking(state)} kind="alg" completeText="Variant complete!" />
        </div>

        <div className="flex flex-col sm:flex-row flex-1 overflow-y-auto">
          <div className="sm:w-80 shrink-0 p-5 flex items-center justify-center sm:border-r border-white/[0.06]">
            <div className="w-64 h-64 rounded-xl overflow-hidden bg-gray-950/50">
              <CubeVisualisation
                ref={cubeRef}
                visualization="3D"
                cameraLatitude={displayConfig.cameraLatitude}
                cameraLongitude={displayConfig.cameraLongitude}
                {...resolveStickeringProps(displayConfig.stickering)}
                mask={cubeMask}
                orientation={heldFrame}
                setupAlg=""
                className="size-full"
              />
            </div>
          </div>

          <div className="flex-1 p-5 flex flex-col items-center justify-center gap-3">
            <TimerDisplay time={time} state={timerState} className="text-5xl font-extrabold" />
            {hintText && <p className="text-gray-500 text-sm tracking-wide text-center">{hintText}</p>}

            {attemptsMs.length > 0 && (
              <div className="w-full mt-2">
                <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-1.5 text-center">
                  Attempts {bestMs !== null && <>· best <span className="text-emerald-400">{formatTimeMs(bestMs)}</span></>}
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {attemptsMs.map((ms, i) => (
                    <span
                      key={i}
                      className={`px-2 py-0.5 rounded-md text-xs font-mono tabular-nums ${
                        ms === bestMs ? "bg-emerald-500/15 text-emerald-400" : "bg-white/[0.05] text-gray-300"
                      }`}
                    >
                      {formatTimeMs(ms)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
