/**
 * PocketBldPage — blindfolded on a 2x2 (GLOSSARY: BLD): whole solves only,
 * Old Pochmann corners. The 3x3 page's attempt (BldTrainerPage) without what
 * a 2x2 hasn't got: no edges, no parity, and no following of the letters
 * turn by turn — the memo is shown as letters, and the split is memo /
 * execution by the first turn.
 *
 * The letters are read in the hold the cube has when the memo starts: the
 * app's picture of it (logic/pocketBld).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type State, applyMoves, buildMask, solvedState } from "@wodzik/cubecore/core";
import { timerStateOf, timerTime } from "../logic/timerState";
import { type PocketScheme, pocketMemo } from "../logic/pocketBld";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { useSmartCube } from "../hooks/useSmartCube";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { useSolveScramble } from "../hooks/useSolveScramble";
import { useSolvedDetection } from "../hooks/useSolvedDetection";
import { useSpacebar } from "../hooks/useSpacebar";
import { TrainerPanel } from "../components/TrainerPanel";
import { ChoiceRow, PageOptions } from "../components/OptionRows";
import { PageBar } from "../components/PageBar";
import { SolveControls } from "../components/SolveControls";
import { activeCubeId, cubeLabel } from "../services/cubeRegistry";
import { formatTimeMs } from "../logic/statistics";
import type { SessionConfig } from "../types/session";

const SETTINGS_KEY = "nact_bld_2x2";
const TIMES_KEY = "nact_bld_times_2x2";

type View = "colours" | "hidden";
type Reveal = "all" | "none";
interface Settings {
  scheme: PocketScheme;
  view: View;
  reveal: Reveal;
}
const DEFAULTS: Settings = { scheme: "speffz", view: "colours", reveal: "all" };

interface BldTime {
  at: number;
  memoMs: number;
  execMs: number;
  solved: boolean;
  /** Which smart cube (services/cubeRegistry short id). */
  cube?: string;
}

const CONFIG: SessionConfig = { mode: "solve", startMethod: ["spacebar"], stopMethod: ["cube-solved"], useInspection: false, inspectionSeconds: 15 };
const HIDDEN = buildMask(() => "ignored");

function readSettings(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
    return {
      scheme: v?.scheme === "ruwix" ? "ruwix" : "speffz",
      view: v?.view === "hidden" ? "hidden" : "colours",
      reveal: v?.reveal === "none" ? "none" : "all",
    };
  } catch {
    return DEFAULTS;
  }
}
function readTimes(): BldTime[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((t): t is BldTime => !!t && typeof t === "object" && Number.isFinite(t.at) && Number.isFinite(t.memoMs) && Number.isFinite(t.execMs) && typeof t.solved === "boolean" && (t.cube === undefined || typeof t.cube === "string"));
  } catch {
    return [];
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not persisted
  }
}

export default function PocketBldPage() {
  return (
    <SessionProvider config={CONFIG}>
      <Inner />
    </SessionProvider>
  );
}

function Inner() {
  const { state, submitCubeMove } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      submitCubeMove(move, timestamp);
      view.addMove(move);
    },
  });
  const session = cube.session;
  const { generate, isGenerating, error: scrambleError, official } = useSolveScramble();
  useSolvedDetection();
  const { pressState } = useSpacebar();

  const [settings, setSettingsState] = useState<Settings>(readSettings);
  const setSettings = (patch: Partial<Settings>) =>
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      write(SETTINGS_KEY, next);
      return next;
    });
  const [times, setTimes] = useState<BldTime[]>(readTimes);
  /** The last attempt, and the letters it had (to check a memo against, hidden or not). */
  const [last, setLast] = useState<(BldTime & { letters: string }) | null>(null);

  // First scramble.
  useEffect(() => {
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The view follows the real cube from the scramble's start.
  const targetStart = state.target?.start;
  useEffect(() => {
    if (targetStart) view.setState(targetStart);
  }, [targetStart, view]);

  // ─── the letters: of the cube as it is when the timer starts ───

  const phase = state.phase;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const officialRef = useRef(official);
  officialRef.current = official;
  const [memoOf, setMemoOf] = useState<State | null>(null);
  useEffect(() => {
    if (phase === "active") {
      // The cube itself; without one, the scramble done from solved.
      setMemoOf((prev) => {
        if (prev) return prev;
        if (sessionRef.current) return sessionRef.current.state;
        try {
          return applyMoves(solvedState(), officialRef.current);
        } catch {
          return null;
        }
      });
    } else if (phase === "setup" || phase === "idle") setMemoOf(null);
  }, [phase]);
  const memo = useMemo(() => (memoOf ? pocketMemo(memoOf, settings.scheme) : null), [memoOf, settings.scheme]);
  const memoRef = useRef(memo);
  memoRef.current = memo;

  // ─── the result ───

  const record = useCallback(
    (solved: boolean) => {
      if (state.startTime === null) return;
      const end = state.endTime ?? performance.now();
      const firstMove = state.moveLog[0]?.timestamp ?? end;
      const t: BldTime = { at: Date.now(), memoMs: Math.max(0, firstMove - state.startTime), execMs: Math.max(0, end - firstMove), solved, cube: activeCubeId() };
      setTimes((prev) => {
        const next = [t, ...prev].slice(0, 200);
        write(TIMES_KEY, next);
        return next;
      });
      setLast({ ...t, letters: memoRef.current?.text ?? "" });
    },
    [state.startTime, state.endTime, state.moveLog]
  );
  const recordedRef = useRef<number | null>(null);
  useEffect(() => {
    if (state.phase !== "done" || state.endTime === null || recordedRef.current === state.endTime) return;
    recordedRef.current = state.endTime;
    record(true);
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.endTime]);
  // The last result stays until the next scramble is started.
  useEffect(() => {
    if (state.phase === "setup" && state.moveLog.length > 0) setLast(null);
  }, [state.phase, state.moveLog.length]);

  // ─── view ───

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");
  const firstMoveAt = state.moveLog[0]?.timestamp;
  const timerState = timerStateOf(state.phase, { press: pressState });
  const hintText =
    state.phase === "setup"
      ? "Perform the scramble shown above"
      : state.phase === "ready"
        ? "Space — start the memo (the timer runs)"
        : state.phase === "active"
          ? firstMoveAt !== undefined && state.startTime !== null
            ? `Execution · memo ${formatTimeMs(firstMoveAt - state.startTime)}`
            : "Memo — hold the cube as it is now; your first turn starts the execution"
          : null;

  const solvedTimes = times.filter((t) => t.solved);
  const successRate = times.length ? Math.round((solvedTimes.length / times.length) * 100) : null;
  const best = solvedTimes.length ? Math.min(...solvedTimes.map((t) => t.memoMs + t.execMs)) : null;

  // Once the timer runs, the letters take the scramble's place.
  const showLetters = state.phase === "active" && memo !== null;

  return (
    <TrainerPanel
      header={
        <PageBar
          title="Blindfolded"
          right={
            <PageOptions>
              <ChoiceRow label="Letters" items={[{ id: "speffz", label: "Speffz" }, { id: "ruwix", label: "ruwix" }]} value={settings.scheme} onChange={(scheme) => setSettings({ scheme })} />
              <ChoiceRow label="The cube on screen" items={[{ id: "colours", label: "Colours" }, { id: "hidden", label: "Hidden" }]} value={settings.view} onChange={(view) => setSettings({ view })} />
              <ChoiceRow label="Memo letters" items={[{ id: "all", label: "Shown" }, { id: "none", label: "Hidden" }]} value={settings.reveal} onChange={(reveal) => setSettings({ reveal })} />
            </PageOptions>
          }
        />
      }
      moves={state.targetNotation.trim().split(/\s+/).filter(Boolean)}
      progress={selectCurrentProgress(state)}
      tracking={selectTracking(state)}
      showRefresh
      onRefresh={() => void generate()}
      loading={isGenerating}
      loadingText={isGenerating ? "Generating scramble…" : (scrambleError ?? undefined)}
      reserveScramble
      sequenceTop={
        state.phase === "setup" && official && official !== state.targetNotation ? (
          <p className="mb-1.5 px-1 text-[10px] font-bold text-gray-500 uppercase tracking-widest">
            From your cube as it is — the scramble from solved: <span className="font-mono normal-case tracking-normal text-gray-400">{official}</span>
          </p>
        ) : undefined
      }
      sequenceContent={
        showLetters ? (
          <div className="scramble-card">
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Corners · buffer {memo.buffer}</p>
            <p className="mt-1 font-mono text-2xl tracking-wider text-white">
              {settings.reveal === "none" ? <span className="text-gray-600">hidden</span> : memo.letters.length ? memo.text : <span className="text-gray-500">nothing to shoot</span>}
            </p>
          </div>
        ) : undefined
      }
      summary={
        last ? (
          <p className="text-sm text-center text-gray-400 font-mono tabular-nums">
            memo {formatTimeMs(last.memoMs)} · execution {formatTimeMs(last.execMs)} ·{" "}
            <span className={last.solved ? "text-emerald-300" : "text-red-400"}>{last.solved ? formatTimeMs(last.memoMs + last.execMs) : "DNF"}</span>
            {last.letters && <span className="block mt-0.5 text-gray-500">its letters: {last.letters}</span>}
          </p>
        ) : undefined
      }
      time={time}
      timerState={timerState}
      hintText={hintText}
      controls={
        <SolveControls
          mode="solve"
          isActive={state.phase === "active" || state.phase === "ready"}
          onDiscard={() => void generate()}
          onSaveAsDNF={() => {
            record(false);
            void generate();
          }}
        />
      }
      cubeRef={cubeRef}
      visualization="3D"
      cubeMask={settings.view === "hidden" ? HIDDEN : null}
      flatCubeRef={flatCubeRef}
      timesMs={solvedTimes.map((t) => t.memoMs + t.execMs).reverse()}
      statsLabel="Blindfolded 2x2"
      showAo12={false}
      layout="side"
      statsAside={
        times.length ? (
          <div className="panel p-5 h-full flex flex-col justify-center gap-4">
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Success rate</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{successRate}%</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Best</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{best !== null ? formatTimeMs(best) : "—"}</p>
            </div>
            <p className="text-[11px] text-gray-600">
              {times.length} {times.length === 1 ? "attempt" : "attempts"}
            </p>
          </div>
        ) : undefined
      }
      bottom={
        times.length ? (
          <div className="flex flex-col">
            <div className="px-4 sm:px-6 pt-3 pb-1">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Recent attempts</span>
            </div>
            <div className="divide-y divide-gray-800/40">
              {times.slice(0, 30).map((t) => (
                <div key={t.at} className="flex items-center gap-3 px-4 sm:px-6 py-1.5 hover:bg-white/[0.03] transition-colors">
                  <span className={`text-xs font-mono tabular-nums w-24 shrink-0 ${t.solved ? "text-white" : "text-red-400"}`}>{t.solved ? formatTimeMs(t.memoMs + t.execMs) : "DNF"}</span>
                  <span className="text-xs font-mono tabular-nums text-gray-500 flex-1">
                    memo {formatTimeMs(t.memoMs)} · execution {formatTimeMs(t.execMs)}
                  </span>
                  {cubeLabel(t.cube) && <span className="text-[10px] text-gray-500 shrink-0 max-w-32 truncate">{cubeLabel(t.cube)}</span>}
                  <span className="text-[10px] text-gray-700 shrink-0">{new Date(t.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
              ))}
            </div>
          </div>
        ) : undefined
      }
    />
  );
}
