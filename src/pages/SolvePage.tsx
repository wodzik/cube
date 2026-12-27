/**
 * SolvePage — speed solve mode: random scramble -> timed solve.
 *
 * Thin controller over the shared session reducer + TrainerPanel: wires
 * hardware/spacebar/solved-detection hooks to the session, and maps session
 * state to TrainerPanel props. Matching, timing and error tracking come from
 * sessionReducer (cubecore's SequenceTracker); the saved record and the
 * scramble's reactions to the cube from logic/solveAttempt.
 *
 * The 3D cube is a live mirror of physical moves: every move from hardware
 * is applied to it via addMove(), unconditionally, regardless of phase. This
 * keeps it in sync with the real cube without any phase-specific logic, and
 * is what makes isSolved() detection valid during free solving.
 */

import { timerStateOf, timerTime } from "../logic/timerState";
import { cubeTimesTrusted } from "../logic/cubeTimesTrusted";
import { hiddenIntervals } from "../services/pageVisibility";
import { activeCubeId } from "../services/cubeRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardPaste, CheckCircle2, FolderInput, Info, Plus, Smartphone, Trash2 } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectMoveCount, selectSolveTimeMs, selectTPS, selectTracking } from "../state/sessionSelectors";
import { parseMove } from "../logic/moveParser";
import { sessionMethodsForInput } from "../logic/inputMethod";
import { useSmartCube } from "../hooks/useSmartCube";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { gripRecorder, gyroTrackRecorder, isCalibrated, mostGrip } from "../services/gyroOrientation";
import { encodeOrientations } from "@wodzik/cubecore/timeline";
import { useSpacebar } from "../hooks/useSpacebar";
import { useTimerDevice } from "../hooks/useTimerDevice";
import { useSolvedDetection } from "../hooks/useSolvedDetection";
import { useSolveScramble } from "../hooks/useSolveScramble";
import { usePuzzle } from "../hooks/usePuzzle";
import { type Puzzle, puzzleOf } from "../logic/puzzle";
import { solvedState } from "@wodzik/cubecore/core";
import { useCountdown } from "../hooks/useCountdown";
import { useMethodProgress } from "../hooks/useMethodProgress";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { useInspectionBeeps } from "../hooks/useInspectionBeeps";
import { TrainerPanel } from "../components/TrainerPanel";
import { PageBar } from "../components/PageBar";
import { SolveControls } from "../components/SolveControls";
import { StageStepper } from "../components/StageStepper";
import { SolveAnalysis } from "../components/SolveAnalysis";
import { SolveFinish } from "../components/SolveFinish";
import { newBests } from "../logic/sessionBests";
import { solveAnimationOn } from "../hooks/useSolveAnimation";
import { useCubeLook } from "../hooks/useCubeLook";
import { ReservedSolveSummary, SolveSummary } from "../components/SolveSummary";
import { recordFluency, FLUENCY_TOOLTIP } from "../logic/stageDetection/fluency";
import { CompactRecentList } from "../components/CompactRecentList";
import { SessionPicker, SessionEditModal } from "../components/SessionManager";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import type { SessionConfig, StartMethod } from "../types/session";
import type { SolveRecord, StoredSession } from "../types/solve";
import { type AttemptSnapshot, type ScrambleEvent, scrambleReactions, dnfRecordOf, solveRecordOf } from "../logic/solveAttempt";
import { detectorForMethod } from "../logic/stageDetection/methodRegistry";
import { ao5, formatShortDate, formatTimeMs, formatRelativeTime, seriesMoves, seriesTimeMs } from "../logic/statistics";
import { useIsPhone, usePhoneSolve } from "../hooks/usePhoneSolve";
import { SolveSheet } from "../components/SolveSheet";
import { DetourNotes } from "../components/DetourNotes";
import { type DetourNote, detourNoteOn } from "../services/toLearnStore";
import { noteSolve } from "../services/toLearnSolves";
import { ChoiceRow, PageOptions, SwitchRow } from "../components/OptionRows";
import {
  CUSTOM_SCRAMBLES_SESSION_NAME,
  deleteSessionAndSolves,
  deleteSolve,
  ensureCustomScramblesSession,
  ensureDefaultSession,
  getSessions,
  getSolvesForSession,
  patchSolve,
  saveSession,
  saveSolve,
  saveGyroTrack,
  storageFullness,
  solveStorageMode,
  onSolveWriteError,
  solveEndedAt,
} from "../services/solveStore";

function buildStartHint(methods: readonly StartMethod[]): string {
  // Only the cube starts it: say so plainly (the timer shows ready, in green).
  if (methods.length === 1 && methods[0] === "cube-move") return "Start turning — the first move starts the timer";
  const labels: string[] = [];
  if (methods.includes("cube-move")) labels.push("make a move");
  if (methods.includes("spacebar")) labels.push("press space");
  if (methods.includes("timer-device")) labels.push("start the timer");
  if (labels.length === 0) return "";
  const text =
    labels.length === 1
      ? labels[0]
      : labels.length === 2
        ? `${labels[0]} or ${labels[1]}`
        : `${labels.slice(0, -1).join(", ")}, or ${labels[labels.length - 1]}`;
  return `${text[0].toUpperCase()}${text.slice(1)} to begin`;
}

type SolveSortKey = "nr" | "time" | "moves" | "tps" | "fluency";

/**
 * Sort options for the Recent solves list. `defaultAsc` is the direction a
 * FIRST click on that key gets — chosen per what a solver most likely wants
 * to see on top: newest solve (# desc), fastest time (asc), fewest moves
 * (asc), highest TPS (desc), highest (best) fluency (desc). Clicking the
 * already-active key flips it. Rendered as clickable column headers in the
 * expanded table (see SortableTh below), not a separate row of chips.
 */
const SOLVE_SORT_OPTIONS: { key: SolveSortKey; label: string; defaultAsc: boolean }[] = [
  { key: "nr", label: "#", defaultAsc: false },
  { key: "time", label: "Time", defaultAsc: true },
  { key: "moves", label: "Moves", defaultAsc: true },
  { key: "tps", label: "TPS", defaultAsc: false },
  { key: "fluency", label: "Fluency", defaultAsc: false },
];

/** Sort keys that need time data — unreachable (and irrelevant) in a moveCountOnly session; see effectiveSortKey. */
const TIME_BASED_SORT_KEYS = new Set<SolveSortKey>(["time", "tps", "fluency"]);

/** A `<th>` that sorts the solves table by `sortKey` on click, showing an arrow when it's the active column. */
function SortableTh({
  label,
  sortKey,
  activeKey,
  ascending,
  onSort,
  align = "left",
  tooltip,
}: {
  label: string;
  sortKey: SolveSortKey;
  activeKey: SolveSortKey;
  ascending: boolean;
  onSort: (key: SolveSortKey) => void;
  align?: "left" | "right";
  /** Explanation icon after the label — e.g. what "Fluency" means. */
  tooltip?: string;
}) {
  const active = activeKey === sortKey;
  return (
    <th className={`py-2 font-semibold ${align === "right" ? "text-right" : "text-left"}`}>
      <span className="inline-flex items-center gap-1">
        <button
          onClick={() => onSort(sortKey)}
          className={`inline-flex items-center gap-1 text-[10px] uppercase tracking-wider transition-colors hover:text-gray-200 ${
            active ? "text-white" : "text-gray-500"
          }`}
        >
          {label}
          <span className="w-2.5 inline-block text-gray-400">{active ? (ascending ? "↑" : "↓") : ""}</span>
        </button>
        {tooltip && (
          <span title={tooltip} className="inline-flex shrink-0">
            <Info size={11} className="text-gray-600" />
          </span>
        )}
      </span>
    </th>
  );
}

// Recent solves list page size — persisted (shared across sessions) so it
// doesn't have to be re-picked every time.
const PAGE_SIZE_STORAGE_KEY = "nact_solve_list_page_size";
const PAGE_SIZE_OPTIONS: (number | "all")[] = [10, 25, 50, 100, "all"];

function readStoredPageSize(): number | "all" {
  try {
    const raw = localStorage.getItem(PAGE_SIZE_STORAGE_KEY);
    if (raw === "all") return "all";
    const n = Number(raw);
    if (Number.isFinite(n) && PAGE_SIZE_OPTIONS.includes(n)) return n;
  } catch {
    // localStorage unavailable — fall through to the default.
  }
  return 25;
}

export interface SolvePageProps {
  /** Called once per completed (and persisted) solve. */
  onSolved?: (record: SolveRecord) => void;
}

/** What to tell the user after saving a solve, about storage: null when there's room. */
function storageNotice(dropped: number | null): string | null {
  if (dropped === null) return "Storage full — this solve couldn't be saved. Export a backup in Settings, then clear old solves";
  if (dropped > 0) return `Storage full — the ${dropped} oldest solves were removed to make room. Export a backup in Settings`;
  // In IndexedDB (ADR 8) solves don't fill localStorage.
  if (solveStorageMode() === "idb") return null;
  const full = storageFullness();
  return full > 0.8 ? `Storage ${Math.round(full * 100)}% full — export a backup in Settings; when full, the oldest solves are removed` : null;
}

export default function SolvePage({ onSolved }: SolvePageProps) {
  // The page is on one puzzle (App remounts it on the other): its sessions only.
  const puzzle = usePuzzle();
  const sessionsOf = useCallback(() => getSessions().filter((s) => puzzleOf(s) === puzzle), [puzzle]);
  const [sessions, setSessionList] = useState<StoredSession[]>(() => {
    ensureDefaultSession(puzzle);
    // (Pasted and reused 2x2 scrambles stay in the session they were solved in.)
    if (puzzle === "3x3") ensureCustomScramblesSession();
    return sessionsOf();
  });
  const setSessions = (_all: StoredSession[]) => setSessionList(sessionsOf());
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => sessions.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME)?.id ?? sessions[0].id
  );
  const [editModal, setEditModal] = useState<"new" | StoredSession | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const customScramblesSessionId = useMemo(
    () => sessions.find((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME)?.id ?? activeSession.id,
    [sessions, activeSession.id]
  );

  const config = useMemo<SessionConfig>(
    () => ({
      mode: "solve",
      ...sessionMethodsForInput(activeSession.inputMethod),
      useInspection: activeSession.inspectionMode !== "unlimited",
      inspectionSeconds: activeSession.inspectionMode === "custom" ? activeSession.customInspectionSeconds : 15,
    }),
    [activeSession.inputMethod, activeSession.inspectionMode, activeSession.customInspectionSeconds]
  );

  // Every behavior-affecting session setting is part of the remount key, so
  // EDITING the active session applies immediately — id alone is not enough:
  // SessionProvider takes `config` only as the reducer's initial state, so
  // a same-id save (settings edit via the gear) used to change nothing
  // until you switched away and back. Name and solveMethod are deliberately
  // NOT in the key: name is cosmetic, and the live tracker already handles
  // a method change on its own (see useMethodProgress's walker reset).
  const providerKey = [
    activeSessionId,
    activeSession.inputMethod,
    activeSession.startingStage,
    activeSession.inspectionMode,
    activeSession.customInspectionSeconds,
  ].join(":");

  function handleSaveSession(session: StoredSession) {
    saveSession(session);
    setSessions(getSessions());
    setActiveSessionId(session.id);
    setEditModal(null);
  }

  function handleDeleteSession(session: StoredSession) {
    deleteSessionAndSolves(session.id);
    ensureDefaultSession(puzzle); // (the puzzle's last one deleted: it gets a new default)
    const next = sessionsOf();
    setSessions(next);
    if (activeSessionId === session.id) {
      setActiveSessionId(next.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME)?.id ?? next[0].id);
    }
  }

  return (
    <>
      {/* The key forces a clean remount of the whole session reducer +
          SolvePageInner's local state whenever the active session OR its
          behavior-affecting settings change — simpler and safer than
          reconciling every piece of transient in-flight state (moveLog,
          paste box, analysis modal...) against a config swap mid-render. */}
      <SessionProvider key={providerKey} config={config}>
        <SolvePageInner
          onSolved={onSolved}
          session={activeSession}
          customScramblesSessionId={customScramblesSessionId}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSwitchSession={setActiveSessionId}
          onCreateSession={() => setEditModal("new")}
          onEditSession={(s) => setEditModal(s)}
          onDeleteSession={handleDeleteSession}
          onSessionsChanged={() => setSessions(getSessions())}
          puzzle={puzzle}
        />
      </SessionProvider>

      {editModal && (
        <SessionEditModal session={editModal === "new" ? null : editModal} puzzle={puzzle} onClose={() => setEditModal(null)} onSave={handleSaveSession} />
      )}
    </>
  );
}

interface SolvePageInnerProps extends SolvePageProps {
  session: StoredSession;
  customScramblesSessionId: string;
  sessions: StoredSession[];
  activeSessionId: string;
  onSwitchSession: (id: string) => void;
  onCreateSession: () => void;
  onEditSession: (session: StoredSession) => void;
  onDeleteSession: (session: StoredSession) => void;
  /** The sessions list in storage changed outside the parent's own handlers (e.g. a session created inline as a move target) — re-read it. */
  onSessionsChanged: () => void;
  puzzle: Puzzle;
}

function SolvePageInner({
  onSolved,
  session,
  customScramblesSessionId,
  sessions,
  activeSessionId,
  onSwitchSession,
  onCreateSession,
  onEditSession,
  onDeleteSession,
  onSessionsChanged,
  puzzle,
}: SolvePageInnerProps) {
  const whole = puzzle === "3x3";
  const { state, submitCubeMove, startInspection, setTarget, confirmManualSetup } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const viewPrefs = useCaseViewPrefs(false, "solve");
  const { generate, use: armScramble, rearm, settle, manual, official, isGenerating, error: scrambleError } = useSolveScramble();

  // Custom scramble entry — paste/type your own instead of a random one.
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteInput, setPasteInput] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const pasteInputRef = useRef<HTMLInputElement>(null);

  // Set right before a paste/reuse-triggered setTarget() call — read once at
  // save time so that ONE attempt's resulting solve routes into the Custom
  // Scrambles session regardless of which session is otherwise active, then
  // reset so the next (normally-generated) attempt goes back to normal.
  const isCustomScrambleRef = useRef(false);

  const [solves, setSolves] = useState<SolveRecord[]>(() => getSolvesForSession(session.id));
  // The full-screen analysis modal — opened by clicking a PAST solve in the
  // history list (or the expand button on the inline summary), never
  // automatically.
  const [analysisRecord, setAnalysisRecord] = useState<SolveRecord | null>(null);
  // The solve that JUST finished, shown inline in the stats column so the
  // freshly generated next scramble stays visible — dismissed by the first
  // move of that next scramble (see the effect below the completion one).
  const { skin } = useCubeLook();
  // How that solve's end is shown (SolveFinish): settled as it's saved — deleting or moving solves later doesn't change it.
  const [finish, setFinish] = useState<{ animated: boolean; best: { result: string; what: string } | null } | null>(null);
  const solvesRef = useRef(solves);
  solvesRef.current = solves;
  const [summaryRecord, setSummaryRecord] = useState<SolveRecord | null>(null);
  /** The solve just done: its detours on cases not on To learn yet (shown with its summary). */
  const [detours, setDetours] = useState<{ id: string; notes: DetourNote[] } | null>(null);
  // Said in the hint line until the next attempt gets going: the last solve wasn't saved (its
  // cube times couldn't be trusted — see the save effect), or storage is (nearly) full.
  const [notice, setNotice] = useState<string | null>(null);
  // A solve that couldn't be written to IndexedDB stays in memory and is retried with the next change (ADR 8).
  useEffect(() => onSolveWriteError(() => setNotice("A solve couldn't be saved to storage yet — it'll be retried; export a backup in Settings to be safe")), []);
  // Per-row action state for the Recent solves list.
  const [moveMenuSolveId, setMoveMenuSolveId] = useState<string | null>(null);
  const [confirmDeleteSolveId, setConfirmDeleteSolveId] = useState<string | null>(null);
  // "Move to a session that doesn't exist yet": which solve to move once the
  // create-session modal (rendered at the bottom) is saved. Deliberately
  // does NOT switch the active session — the point is to file the solve
  // away, not to go there.
  const [createSessionForSolve, setCreateSessionForSolve] = useState<SolveRecord | null>(null);

  // Recent solves list sorting — see SOLVE_SORT_OPTIONS. Solve numbers are
  // POSITIONAL within the session (1 = oldest), assigned before sorting, so
  // they stay stable across re-sorts (and renumber on deletion, csTimer-style).
  const [sortKey, setSortKey] = useState<SolveSortKey>("nr");
  const [sortAsc, setSortAsc] = useState(false);
  // A "time"/"tps"/"recognition" sort chosen before Move count only was
  // switched on stays applied (nothing to reset it), just no longer
  // reachable via a header — fall back to session order so the
  // un-highlighted list isn't silently sorted by a metric the UI no longer
  // shows a column for.
  const effectiveSortKey = session.moveCountOnly && TIME_BASED_SORT_KEYS.has(sortKey) ? "nr" : sortKey;
  const handleSort = (key: SolveSortKey) => {
    if (effectiveSortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(SOLVE_SORT_OPTIONS.find((o) => o.key === key)!.defaultAsc);
    }
    setPage(1);
  };
  const sortedSolves = useMemo(() => {
    const numbered = solves.map((record, i) => ({ record, nr: i + 1 }));
    const value = (e: (typeof numbered)[number]): number => {
      switch (effectiveSortKey) {
        case "nr":
          return e.nr;
        case "time":
          return seriesTimeMs(e.record);
        case "moves":
          return e.record.moveCount;
        case "tps":
          return e.record.tps;
        case "fluency":
          // Solves with no fluency data (unknown method) sort last
          // regardless of direction, rather than skewing among real values.
          return recordFluency(e.record) ?? (sortAsc ? Infinity : -Infinity);
      }
    };
    // Not a − b: two DNFs (Infinity − Infinity) would be NaN.
    numbered.sort((a, b) => {
      const va = value(a), vb = value(b);
      return (va === vb ? 0 : va < vb ? -1 : 1) * (sortAsc ? 1 : -1);
    });
    return numbered;
  }, [solves, effectiveSortKey, sortAsc]);

  // The compact "Recent solves" sidebar is always newest first, whatever the
  // expanded table is sorted by — sorting the table must not reshuffle it.
  const recentSolves = useMemo(() => solves.map((record, i) => ({ record, nr: i + 1 })).reverse().slice(0, 25), [solves]);

  // Recent solves list: collapsed by default to the compact sidebar preview
  // (CompactRecentList, in statsAside) — this flips it to the full sortable/
  // paginated table (the `bottom` block below) instead.
  const [solvesExpanded, setSolvesExpanded] = useState(false);

  // Recent solves pagination — page size persists across sessions (csTimer-
  // style), current page does not (SolvePageInner remounts per session via
  // providerKey, and re-sorting/re-sizing jumps back to page 1 below).
  const [itemsPerPage, setItemsPerPage] = useState<number | "all">(readStoredPageSize);
  const [page, setPage] = useState(1);
  const totalPages = itemsPerPage === "all" ? 1 : Math.max(1, Math.ceil(sortedSolves.length / itemsPerPage));
  const clampedPage = Math.min(page, totalPages);
  const pagedSolves = useMemo(() => {
    if (itemsPerPage === "all") return sortedSolves;
    const start = (clampedPage - 1) * itemsPerPage;
    return sortedSolves.slice(start, start + itemsPerPage);
  }, [sortedSolves, itemsPerPage, clampedPage]);

  function handlePageSizeChange(next: number | "all") {
    setItemsPerPage(next);
    setPage(1);
    try {
      localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(next));
    } catch {
      // localStorage unavailable — preference just won't persist across reloads.
    }
  }

  function handleDeleteSolve(record: SolveRecord) {
    deleteSolve(record.id);
    setSolves(getSolvesForSession(session.id));
    if (analysisRecord?.id === record.id) setAnalysisRecord(null);
    if (summaryRecord?.id === record.id) setSummaryRecord(null);
    setConfirmDeleteSolveId(null);
  }

  function handleMoveSolve(record: SolveRecord, targetSessionId: string) {
    patchSolve(record.id, { sessionId: targetSessionId });
    // Re-read rather than splice locally — covers both directions (a record
    // leaving this session's list, or a Custom-Scrambles-routed one opened
    // from the summary being moved INTO it).
    setSolves(getSolvesForSession(session.id));
    if (analysisRecord?.id === record.id) setAnalysisRecord(null);
    if (summaryRecord?.id === record.id) setSummaryRecord(null);
    setMoveMenuSolveId(null);
  }
  const sessionTimesMs = solves.map(seriesTimeMs);
  const sessionMoveCounts = solves.map(seriesMoves);
  const { maskMoves, toggleMaskMoves } = useMaskMoves();

  // Starting the next attempt: a "scratch" session gets a fresh random
  // scramble same as before. Any other starting stage has no scramble to
  // generate — it hands off straight to the manual-setup flow (empty
  // target, "setup" phase) so the solver builds the starting position by
  // hand and taps Ready (confirmManualSetup / ActionType.MANUAL_SETUP_DONE)
  // whenever they're set up.
  const startNextAttempt = useCallback(() => {
    if (session.startingStage === "scratch" || !whole) {
      void generate();
    } else {
      manual();
    }
  }, [session.startingStage, whole, generate, manual]);



  // Every physical move mirrors 1:1 into the 3D view, unconditionally —
  // it's a live shadow of the real cube, not phase-aware.
  const handleMove = useCallback(
    (move: string, timestamp: number) => {
      submitCubeMove(move, timestamp);
      view.addMove(move);
    },
    [submitCubeMove, view]
  );

  const cube = useSmartCube({ onMove: handleMove });
  const timer = useTimerDevice();
  // Hold-to-start (cstimer/StackMat style): release before holdDurationMs
  // and nothing happens; release at/after it and the attempt starts. See
  // useSpacebar's doc comment for why there's no maximum hold time.
  const { pressState: spacebarPressState } = useSpacebar({ holdToStart: true });
  useSolvedDetection();

  // One unified "hold to start" indicator regardless of which input method
  // is actually armed — spacebar and the BT timer are mutually exclusive in
  // practice (only one is the configured startMethod at a time), but this
  // avoids ever having to ask which one is "active" here.
  const pressState = timer.pressState !== "idle" ? timer.pressState : spacebarPressState;

  // Start the first attempt on mount (scratch: generate; other stages: manual setup).
  useEffect(() => {
    startNextAttempt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The scramble follows the cube (logic/solveAttempt's scrambleReactions):
  // a reconnect after a disconnect wiped the attempt, a resync (Mark solved),
  // a cube connected while a scramble waits untouched, scrambling done.
  const snapshot = (): AttemptSnapshot => ({
    phase: state.phase,
    moves: state.moveLog.length,
    hasTarget: state.targetNotation !== "",
    useInspection: state.config.useInspection,
  });
  const react = (event: ScrambleEvent) => {
    for (const reaction of scrambleReactions(event, snapshot())) {
      if (reaction === "start-next") startNextAttempt();
      else if (reaction === "rearm") void rearm();
      else if (reaction === "settle") void settle(state.targetNotation);
      else startInspection();
    }
  };

  const wasCubeConnectedRef = useRef(cube.connected);
  useEffect(() => {
    if (!wasCubeConnectedRef.current && cube.connected) react("reconnected");
    wasCubeConnectedRef.current = cube.connected;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.connected, state.phase]);

  const resyncs = cube.resyncs;
  const firstResyncRef = useRef(resyncs);
  useEffect(() => {
    if (resyncs !== firstResyncRef.current) react("resync");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resyncs]);

  const lastSessionRef = useRef(cube.session);
  useEffect(() => {
    const connectedNow = cube.session && cube.session !== lastSessionRef.current;
    lastSessionRef.current = cube.session;
    if (connectedNow) react("cube-connected");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.session]);

  // Whenever a new scramble is set, the 3D view starts from where the cube
  // is (the target's start: the smart cube's state then) and mirrors every
  // move from there.
  const targetStart = state.target?.start;
  useEffect(() => {
    view.setState(targetStart ?? solvedState());
  }, [targetStart, view]);

  useEffect(() => {
    if (isPasteOpen) {
      const id = setTimeout(() => pasteInputRef.current?.focus(), 30);
      return () => clearTimeout(id);
    }
  }, [isPasteOpen]);

  // Leaving "setup" (scrambling done, solve starting some other way) closes
  // any still-open paste box rather than leaving it stranded mid-solve.
  useEffect(() => {
    if (state.phase !== "setup") {
      setIsPasteOpen(false);
      setPasteError(null);
    }
  }, [state.phase]);

  function applyCustomScramble() {
    const tokens = pasteInput.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      setPasteError("Enter at least one move.");
      return;
    }
    const invalid = tokens.filter((t) => !parseMove(t));
    if (invalid.length > 0) {
      setPasteError(`Not valid cube notation: ${invalid.join(" ")}`);
      return;
    }
    isCustomScrambleRef.current = true;
    void armScramble(tokens.join(" "));
    setIsPasteOpen(false);
    setPasteInput("");
    setPasteError(null);
  }

  // Scrambling done: the official scramble for the state the cube is in
  // (unchanged when the shown one was followed; found by the solver when it
  // was scrambled by hand), then inspection when it's on.
  useEffect(() => {
    if (state.phase === "ready") react("ready");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  // The finished solve's time keeps showing on the BIG timer across the
  // next scramble being armed (state.startTime/endTime null out the moment
  // the fresh target lands, which would otherwise snap the timer to
  // 0.000 before the solver has even looked away) — held until they
  // actually move on: the first move of scrambling/setup, or starting the
  // next solve via the timer/spacebar. `phase !== "active"` guards a solve
  // that starts WITHOUT any scrambling move ever ticking (so summaryRecord
  // is still non-null for the render where phase first flips to "active");
  // matches the dismiss effect below exactly.
  const holdingLastResult = summaryRecord !== null && state.phase !== "active";
  const detourNotes = summaryRecord && detours?.id === summaryRecord.id && detours.notes.length ? <DetourNotes key={detours.id} notes={detours.notes} /> : null;
  // While no summary is up, an invisible one (the session's last solve) holds its place under the
  // scramble — so the first solve's summary doesn't push the timer and cube down.
  const reserveRecord = summaryRecord ? null : (solves.at(-1) ?? null);

  // A phone: the page by its phase (style.css), and the solve just done as a card (SolveSheet).
  const isPhone = useIsPhone();
  const phonePrefs = usePhoneSolve();
  const phonePhase = state.phase === "ready" || state.phase === "inspecting" || state.phase === "active" ? "solving" : "mixing";
  /** The card: up by itself when a solve is done (unless switched off), closed or brought back by hand. */
  const [sheet, setSheet] = useState<"auto" | "closed" | "open">("auto");
  const summaryId = summaryRecord?.id;
  useEffect(() => setSheet("auto"), [summaryId]);
  const sheetRecord = isPhone && holdingLastResult && summaryRecord && !analysisRecord && (sheet === "open" || (sheet === "auto" && phonePrefs.summary)) ? summaryRecord : null;
  const lastSolve = solves.at(-1);
  const lastAo5 = solves.length >= 5 ? ao5(solves.slice(-5).map(seriesTimeMs)) : null;
  // The attempt's time (TimerDisplay ticks it while running — the page doesn't re-render per frame);
  // timerTime gives the final value once start and end are set (the "done" case).
  const time = summaryRecord && state.phase !== "active" ? { ms: seriesTimeMs(summaryRecord) } : timerTime(state.startTime, state.endTime, state.phase === "active");
  // Whole seconds: the page re-renders once a second during inspection, not every frame.
  const inspectionRemaining = useCountdown(state.phase === "inspecting" ? state.inspectionStartTime : null, state.config.inspectionSeconds);
  // Beep at 7s and 3s remaining — for the official 15s inspection that's
  // exactly the WCA judge's "8 seconds!" / "12 seconds!" calls.
  useInspectionBeeps(state.phase === "inspecting", inspectionRemaining, state.config.inspectionSeconds);

  const solveTimeMs = selectSolveTimeMs(state);
  const moveCount = selectMoveCount(state);
  const tps = selectTPS(state);
  // Mirrors `time`'s "hold the last result" logic. Outside active/done
  // moveLog holds SCRAMBLE moves (it's only reset when the solve starts), so
  // the timer must not count those — show 0, exactly like the time display
  // sits at 0.000 until the solve begins.
  const displayMoveCount =
    summaryRecord && state.phase !== "active"
      ? summaryRecord.moveCount
      : state.phase === "active" || state.phase === "done"
        ? moveCount
        : 0;

  const progress = selectCurrentProgress(state);
  const targetTokens = state.targetNotation.trim().split(/\s+/).filter(Boolean);

  // Live progress for the session's configured solving method (see
  // StoredSession.solveMethod — a per-session setting, not auto-detected;
  // see methodResolvers.ts for the dormant auto-detect/suggestion
  // machinery this could plug into later), over the solve's own moves
  // (moveLog is reset to just the solve once "active" begins). Tracked
  // incrementally via useMethodProgress rather than replayed from scratch
  // on every move.
  const trackMethod = state.phase === "active" || state.phase === "done";
  const activeDetector = detectorForMethod(session.solveMethod);
  const scramble = official || state.targetNotation;
  const { boundaries: liveBoundaries } = useMethodProgress(
    scramble,
    trackMethod ? state.moveLog : [],
    activeDetector
  );

  // Persist exactly once per completed attempt. `method` comes straight
  // from the session's configured solveMethod (see StoredSession) — no
  // auto-detection happens here, that's future work (methodResolvers.ts).
  // Cube rotations (gyroscope) are read back at the end. The gyro isn't snapped to a grip at the
  // start: the cube is held at a tilt then (25° measured), and the shown cube kept it as an error (ADR 9).
  const rotationCounting = useRotationCounting();
  // (Not on a 2x2 yet: its cubes' gyroscopes aren't known.)
  const countRotations = whole && rotationCounting.active ? cube.session : null;

  // Gyro track (GLOSSARY): a cube with a gyroscope has its orientations recorded through each solve, for the replay.
  const trackSession = cube.session?.info.capabilities.gyroscope ? cube.session : null;
  const trackRecorder = useMemo(() => (trackSession ? gyroTrackRecorder(trackSession) : null), [trackSession]);
  useEffect(() => {
    if (trackRecorder) trackRecorder.recording = state.phase === "active";
  }, [trackRecorder, state.phase]);

  // What a saved record of this attempt carries besides the attempt itself.
  const solveContext = useCallback(
    (customScramble: boolean) => ({
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      scramble,
      method: whole ? session.solveMethod : ("unknown" as const),
      puzzle,
      sessionId: session.id,
      customScramblesSessionId,
      customScramble,
      cube: activeCubeId(),
    }),
    [scramble, session.solveMethod, session.id, customScramblesSessionId, whole, puzzle],
  );

  // Save a finished (or given-up) attempt and move on to the next.
  const keepRecord = useCallback(
    (record: SolveRecord) => {
      setNotice(storageNotice(saveSolve(record)));
      // Only mirror into the visible "this session" list/stats if it actually
      // landed in this session — a Custom-Scrambles-routed solve is reviewed
      // by switching to that session instead.
      if (record.sessionId === session.id) setSolves((prev) => [...prev, record]);
      setSummaryRecord(record);
      // Counted towards To learn whatever the setting: that only keeps the word about it back.
      let notes: DetourNote[] = [];
      try {
        notes = noteSolve(record);
      } catch (err) {
        console.error("To learn: the solve wasn't counted", err); // the solve itself is kept, and the next one comes
      }
      setDetours({ id: record.id, notes: detourNoteOn() ? notes : [] });
      const moves = session.moveCountOnly;
      const bests = record.sessionId === session.id ? newBests([...solvesRef.current, record].map(moves ? seriesMoves : seriesTimeMs), !moves) : [];
      setFinish({
        animated: !record.isDNF && solveAnimationOn(),
        best: bests.length
          ? {
              // The solve's own time, or the average when only that is a best one.
              result: moves ? `${bests[0].value} moves` : formatTimeMs(bests[0].value),
              what: bests.map((b) => `${b.what} −${moves ? b.by : (b.by / 1000).toFixed(b.by < 10 ? 3 : 2)}`).join(" · "),
            }
          : null,
      });
      // Auto-advance: the next attempt is started right away, so its scramble
      // is immediately visible next to the inline summary — the summary (its
      // own snapshot of `record`, independent of live session state) stays up
      // until the user actually starts performing that scramble (see the
      // dismissing effect below).
      startNextAttempt();
    },
    [session.id, session.moveCountOnly, startNextAttempt],
  );

  // The moves of the cube's stream the scramble was made with: how it was held through them (mostGrip).
  const scrambledRef = useRef<{ from: number; to: number } | null>(null);
  const scrambleMoves = state.phase === "setup" ? state.moveLog.length : null;
  useEffect(() => {
    if (!countRotations) scrambledRef.current = null;
    else if (scrambleMoves !== null) scrambledRef.current = { from: countRotations.moveCount - scrambleMoves, to: countRotations.moveCount };
    else if (scrambledRef.current && state.phase === "ready") scrambledRef.current.to = countRotations.moveCount;
  }, [countRotations, scrambleMoves, state.phase]);

  const notifiedRef = useRef(false);
  // The start of the attempt last given up (Save as DNF): it isn't saved again if finished after.
  const givenUpRef = useRef<number | null>(null);
  useEffect(() => {
    if (state.phase !== "done") {
      notifiedRef.current = false;
      return;
    }
    if (notifiedRef.current || solveTimeMs === null || state.startTime === null || state.endTime === null) return;
    notifiedRef.current = true;
    // Given up (saved as a DNF) and then finished before the next attempt replaced it: saved already.
    if (state.startTime === givenUpRef.current) return;

    // Pasted / reused scrambles: this one attempt goes to Custom Scrambles.
    const customScramble = isCustomScrambleRef.current;
    isCustomScrambleRef.current = false;

    // Timed by the cube while the app was suspended in the background: its moves arrived in one
    // burst on return, so the time is the burst's, not the solve's. Not saved — say so.
    const cubeTimed = state.startedBy === "cube-move" || state.endedBy === "cube-solved";
    if (cubeTimed && cube.session && !cubeTimesTrusted(state.moveLog.map((m) => m.timestamp), hiddenIntervals())) {
      setNotice("Last solve not saved — the app was in the background, so its time couldn't be measured");
      startNextAttempt();
      return;
    }

    // The rotations among the solve's moves in the cube's stream (cubecore GripRecorder).
    // Only from a gyro that was told how the cube is held (a view following it, or Reset gyro):
    // else its first reading counts as white top / green front, however the cube lay.
    const rec = countRotations && isCalibrated(countRotations) && state.moveLog.length > 0 ? gripRecorder(countRotations) : null;
    const firstMove = rec ? rec.moveNumberAt(state.moveLog[0].timestamp) : null;
    const rotations = rec && firstMove !== null ? rec.forMoves(firstMove, state.moveLog.length, state.startTime) : null;
    const scrambleGrip = rotations && scrambledRef.current ? mostGrip(rec!, scrambledRef.current.from, Math.min(scrambledRef.current.to, firstMove!)) : null;
    const record = solveRecordOf(state, {
      ...solveContext(customScramble),
      rotations: rotations && (scrambleGrip === null ? rotations : { ...rotations, scrambleGrip }),
    });
    if (!record) return;
    keepRecord(record);
    if (trackRecorder && state.startTime !== null) {
      const track = trackRecorder.track(state.startTime, state.endTime ?? performance.now());
      if (track.length > 1) saveGyroTrack(record.id, encodeOrientations(track));
    }
    onSolved?.(record);
  }, [state, solveTimeMs, onSolved, countRotations, cube, solveContext, keepRecord, startNextAttempt, trackRecorder]);

  // Save as DNF: the attempt so far, saved as a DNF (counted as one in the averages).
  const saveAsDNF = () => {
    const customScramble = isCustomScrambleRef.current;
    isCustomScrambleRef.current = false;
    const record = dnfRecordOf(state, solveContext(customScramble), performance.now());
    if (record) {
      givenUpRef.current = record.timerStartedAt;
      keepRecord(record);
    } else startNextAttempt();
  };

  // Cancel → Discard: the attempt's pasted scramble (if any) goes with it.
  const discardAttempt = () => {
    isCustomScrambleRef.current = false;
    startNextAttempt();
  };

  // Dismiss the inline summary (and any open analysis modal, and the held
  // timer display above) the moment the user moves on to the next attempt —
  // either by starting to mix the auto-generated scramble (first move of
  // the new "setup" phase) or by starting the solve itself (spacebar/BT
  // timer, in case that ever fires with no scrambling move logged) —
  // returns to the plain cube + scramble view.
  useEffect(() => {
    if (notice && ((state.phase === "setup" && state.moveLog.length > 0) || state.phase === "active")) setNotice(null);
  }, [notice, state.phase, state.moveLog.length]);

  // A solve given up (Save as DNF) is kept while its own attempt is still "active", for the
  // moment before the next attempt replaces it: only a NEW attempt's start dismisses it.
  const ownAttempt = summaryRecord !== null && state.startTime === summaryRecord.timerStartedAt;
  const underway = (state.phase === "setup" && state.moveLog.length > 0) || (state.phase === "active" && !ownAttempt);
  useEffect(() => {
    if (underway && summaryRecord) setSummaryRecord(null);
  }, [underway, summaryRecord]);
  // The analysis only as the attempt gets going: one opened with the cube already turned stays.
  useEffect(() => {
    if (underway) setAnalysisRecord(null);
  }, [underway]);

  // Scrambled and waiting shows ready: the next move (or press) starts the timer.
  const timerState = timerStateOf(state.phase, { press: pressState, heldResult: holdingLastResult, showReady: true });

  const hintText =
    notice && state.phase === "setup" && state.moveLog.length === 0
      ? notice
      : state.phase === "setup"
      ? session.startingStage === "scratch"
        ? isPhone
          ? null // said by the page itself there: the scramble and the cube are all it shows
          : "Perform the scramble shown above"
        : "Set up your cube by hand, then tap Ready"
      : state.phase === "ready" || state.phase === "inspecting"
        ? pressState === "armed"
          ? "Release to start!"
          : pressState === "holding"
            ? "Keep holding…"
            : buildStartHint(state.config.startMethod)
        : state.phase === "done"
          ? session.moveCountOnly
            ? `${moveCount} moves`
            : `${moveCount} moves · ${tps ? tps.toFixed(2) : "—"} TPS`
          : null;

  // The scramble notation is only useful while it's actually being
  // performed (phase "setup") — the moment it's fully matched, the bar
  // switches to the stage stepper (the dot/circle progress view) for the
  // rest of the attempt, rather than showing a small status text. A fresh
  // scramble (from the auto-advance in the completion effect above) brings
  // the notation back the moment the next "setup" phase's target lands.
  const showStepperInBar = whole && (state.phase === "ready" || state.phase === "inspecting" || state.phase === "active" || state.phase === "done");

  return (
    <>
    <TrainerPanel
      layout="side"
      header={
        <PageBar
          title="Speed Solve"
          right={
            // A phone's own options: there's no such choice on a wider screen.
            <span className={isPhone ? "" : "hidden"}>
              <PageOptions icon={<Smartphone size={14} />}>
                <ChoiceRow
                  label="During a solve, show"
                  items={[
                    { id: "timer", label: "Timer", title: "The stages and the running time" },
                    { id: "cube", label: "Cube", title: "The stages and the cube" },
                  ]}
                  value={phonePrefs.show}
                  onChange={phonePrefs.setShow}
                />
                <SwitchRow label="Summary after a solve" hint="A card with the time and the stages; the next turn puts it away" on={phonePrefs.summary} onToggle={phonePrefs.toggleSummary} />
              </PageOptions>
            </span>
          }
          beside={
            <SessionPicker
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSwitch={onSwitchSession}
              onCreate={onCreateSession}
              onEdit={onEditSession}
              onDelete={onDeleteSession}
            />
          }
        />
      }
      moves={targetTokens}
      progress={progress}
      tracking={selectTracking(state)}
      maskMoves={maskMoves}
      onToggleMask={toggleMaskMoves}
      showRefresh
      onRefresh={startNextAttempt}
      loadingText={isGenerating ? "Generating scramble…" : (scrambleError ?? undefined)}
      reserveScramble
      holdSequenceSpace
      sequenceTop={
        // While the previous solve's summary is still up, make it obvious
        // the bar already shows the NEXT attempt's scramble — disappears
        // together with the summary on the first scrambling move.
        (summaryRecord && state.phase === "setup") || reserveRecord ? (
          <p
            className={`text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 px-1 ${reserveRecord ? "invisible" : ""}`}
            aria-hidden={reserveRecord ? true : undefined}
          >
            Next scramble
          </p>
        ) : undefined
      }
      sequenceTrailing={
        // Shown from idle too (disabled until the attempt is set up), so the refresh button beside it doesn't move when it appears.
        session.startingStage === "scratch" && (state.phase === "idle" || state.phase === "setup" || state.phase === "ready") ? (
          <button
            disabled={state.phase === "idle"}
            onClick={() => {
              setIsPasteOpen(true);
              setPasteInput("");
              setPasteError(null);
            }}
            title="Paste or type a custom scramble"
            className="control-button"
          >
            <ClipboardPaste size={20} />
          </button>
        ) : undefined
      }
      sequenceContent={
        isPasteOpen ? (
          <div className="scramble-card">
            <div className="flex items-center gap-2 p-3">
              <input
                ref={pasteInputRef}
                type="text"
                value={pasteInput}
                onChange={(e) => {
                  setPasteInput(e.target.value);
                  setPasteError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyCustomScramble();
                  if (e.key === "Escape") setIsPasteOpen(false);
                }}
                placeholder="Paste or type a scramble, e.g. R U2 R' F D2…"
                className="flex-1 bg-gray-950/60 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-white placeholder-gray-600 focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
              <button onClick={applyCustomScramble} disabled={!pasteInput.trim()} className="btn-primary py-2">
                <CheckCircle2 size={13} /> Apply
              </button>
              <button onClick={() => setIsPasteOpen(false)} className="btn-secondary py-2">
                Cancel
              </button>
            </div>
            {pasteError && <p className="px-3 pb-3 text-xs text-red-400">{pasteError}</p>}
          </div>
        ) : showStepperInBar ? (
          <div className="scramble-card">
            <StageStepper stages={activeDetector.stages} boundaries={liveBoundaries} />
          </div>
        ) : undefined
      }
      isInspecting={state.phase === "inspecting"}
      inspectionSecondsLeft={inspectionRemaining}
      inspectionMode={session.inspectionMode}
      time={time}
      timerState={timerState}
      moveCountOnly={session.moveCountOnly}
      moveCount={displayMoveCount}
      hintText={hintText}
      summary={
        holdingLastResult && summaryRecord ? (
          <SolveSummary record={summaryRecord} moveCountOnly={session.moveCountOnly} />
        ) : reserveRecord ? (
          <ReservedSolveSummary record={reserveRecord} moveCountOnly={session.moveCountOnly} />
        ) : undefined
      }
      summaryNote={holdingLastResult ? detourNotes : undefined}
      onCenterClick={holdingLastResult && summaryRecord ? () => setAnalysisRecord(summaryRecord) : undefined}
      controls={
        <div className="flex items-center gap-2">
          <SolveControls
            mode="solve"
            // From the moment the scramble is done: cancel the attempt (the cube's
            // state is the app's, so nothing to "reset" — Mark as solved is by the cube button).
            isActive={state.phase === "ready" || state.phase === "active" || state.phase === "inspecting"}
            onDiscard={discardAttempt}
            onSaveAsDNF={state.phase === "active" ? saveAsDNF : undefined}
            // Without a smart cube the view is driven by hand: offer putting it back.
            onResetCube={
              cube.session
                ? undefined
                : () => {
                    view.setState(state.target?.start ?? solvedState());
                    state.moveLog.forEach((m) => view.addMove(m.move));
                  }
            }
            // No manual stop trigger (spacebar/timer) enabled -> Cancel can
            // only mean "give up", so skip the Discard/Save-as-DNF menu and
            // discard directly. Once a manual method is available the user
            // has a legitimate way to end early on purpose, so the full menu
            // (including Save as DNF) applies.
            stopByCube={!state.config.stopMethod.includes("spacebar") && !state.config.stopMethod.includes("timer-device")}
          />
        </div>
      }
      centerBottom={
        // From scratch it takes the cube's own scrambled state — only with a smart cube to read it from.
        state.phase === "setup" && !isPasteOpen && (session.startingStage !== "scratch" || cube.session) ? (
          <button
            onClick={confirmManualSetup}
            className="btn-secondary text-xs"
            title={
              session.startingStage === "scratch"
                ? "Skip matching the shown scramble exactly — use whatever's been scrambled by hand so far"
                : "Lock in the position you've just set up by hand as the start of this attempt"
            }
          >
            <CheckCircle2 size={13} /> {session.startingStage === "scratch" ? "Use my own scramble" : "Ready"}
          </button>
        ) : undefined
      }
      timerNote={
        holdingLastResult && finish?.best ? <span className="new-best">New best {finish.best.what}</span> : undefined
      }
      cubeEffect={
        holdingLastResult && summaryRecord && finish?.animated ? (
          <SolveFinish key={summaryRecord.id} best={finish.best} colors={skin.stickers.colors} sideBySide={viewPrefs.backView === "side-by-side"} renderer={() => cubeRef.current?.renderer() ?? null} />
        ) : undefined
      }
      phone={{ phase: phonePhase, show: phonePrefs.show }}
      phoneLine={
        lastSolve && !session.moveCountOnly ? (
          <button
            onClick={() => (holdingLastResult && summaryRecord ? setSheet("open") : setAnalysisRecord(lastSolve))}
            className="px-3 py-1.5 rounded-lg text-sm font-mono tabular-nums text-gray-400 hover:text-white hover:bg-white/5"
            title="The last solve"
          >
            last <span className="font-bold text-gray-100">{formatTimeMs(seriesTimeMs(lastSolve))}</span>
            {lastAo5 !== null && (
              <>
                {" "}
                · ao5 <span className="font-bold text-gray-100">{Number.isFinite(lastAo5) ? formatTimeMs(lastAo5) : "DNF"}</span>
              </>
            )}
          </button>
        ) : undefined
      }
      cubeRef={cubeRef}
      hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
      hintFaceletsElevation={viewPrefs.hintElevation}
      backView={viewPrefs.backView}
      flatCubeRef={flatCubeRef}
      showFlatView={viewPrefs.flatView}
      viewPrefs={viewPrefs}
      cubeSetupAlg=""
      timesMs={sessionTimesMs}
      moveCounts={sessionMoveCounts}
      onPickSolve={(i) => setAnalysisRecord(solves[i])}
      statsLabel={`Session: ${session.name}`}
      leftAside={
        solves.length > 0 ? (
          <CompactRecentList
            title="Recent solves"
            items={recentSolves}
            keyOf={(e) => e.record.id}
            expanded={solvesExpanded}
            onToggleExpand={() => setSolvesExpanded((v) => !v)}
            className="w-full lg:w-44 xl:w-48"
            renderRow={(e) => (
              <button
                onClick={() => setAnalysisRecord(e.record)}
                className="w-full flex items-center gap-3 py-1.5 text-left hover:bg-white/[0.03] transition-colors rounded-md px-1"
              >
                <span className="text-sm font-mono tabular-nums text-gray-600 w-9 shrink-0">#{e.nr}</span>
                <span className="text-base font-mono tabular-nums text-white flex-1">
                  {session.moveCountOnly ? `${e.record.moveCount} mv` : formatTimeMs(seriesTimeMs(e.record))}
                </span>
              </button>
            )}
            expandedContent={
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex items-center gap-3 pb-3 shrink-0">
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] text-gray-600 uppercase tracking-wider mr-1">Per page</span>
                    <select
                      value={itemsPerPage}
                      onChange={(e) => handlePageSizeChange(e.target.value === "all" ? "all" : Number(e.target.value))}
                      className="bg-gray-950/60 border border-white/10 rounded-md text-[10px] font-semibold text-gray-300 px-1.5 py-0.5 focus:outline-none focus:border-white/30"
                    >
                      {PAGE_SIZE_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n === "all" ? "All" : n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="ml-auto text-[10px] text-gray-600">Click a column to sort</span>
                </div>
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full border-collapse">
                    <thead className="sticky top-0 z-10 bg-gray-900">
                      <tr className="border-b border-gray-800">
                        <SortableTh label="#" sortKey="nr" activeKey={effectiveSortKey} ascending={sortAsc} onSort={handleSort} />
                        <SortableTh
                          label={session.moveCountOnly ? "Moves" : "Time"}
                          sortKey={session.moveCountOnly ? "moves" : "time"}
                          activeKey={effectiveSortKey}
                          ascending={sortAsc}
                          onSort={handleSort}
                        />
                        {!session.moveCountOnly && (
                          <SortableTh label="Moves" sortKey="moves" activeKey={effectiveSortKey} ascending={sortAsc} onSort={handleSort} />
                        )}
                        {!session.moveCountOnly && (
                          <SortableTh label="TPS" sortKey="tps" activeKey={effectiveSortKey} ascending={sortAsc} onSort={handleSort} />
                        )}
                        {!session.moveCountOnly && (
                          <SortableTh
                            label="Fluency"
                            sortKey="fluency"
                            activeKey={effectiveSortKey}
                            ascending={sortAsc}
                            onSort={handleSort}
                            tooltip={FLUENCY_TOOLTIP}
                          />
                        )}
                        <th className="py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-500">Method</th>
                        <th className="py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-500">Date</th>
                        <th className="py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-500">Ended</th>
                        <th className="py-2 w-20" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/40">
                      {pagedSolves.map(({ record: s, nr }) => {
                        const fluency = session.moveCountOnly ? null : recordFluency(s);
                        return (
                          <tr
                            key={s.id}
                            onClick={() => setAnalysisRecord(s)}
                            className="relative cursor-pointer hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-2.5 pr-4 text-sm font-mono tabular-nums text-gray-500">#{nr}</td>
                            <td className="py-2.5 pr-4 text-base font-mono tabular-nums text-white whitespace-nowrap">
                              {session.moveCountOnly ? `${s.moveCount} mv` : formatTimeMs(seriesTimeMs(s))}
                            </td>
                            {!session.moveCountOnly && <td className="py-2.5 pr-4 text-sm font-mono tabular-nums text-gray-400">{s.moveCount}</td>}
                            {!session.moveCountOnly && (
                              <td className="py-2.5 pr-4 text-sm font-mono tabular-nums text-gray-400">{s.tps.toFixed(2)}</td>
                            )}
                            {!session.moveCountOnly && (
                              <td className="py-2.5 pr-4 text-sm font-mono tabular-nums text-gray-400">
                                {fluency === null ? "—" : `${fluency}%`}
                              </td>
                            )}
                            <td className="py-2.5 pr-4 text-sm text-gray-500">{s.method}</td>
                            <td className="py-2.5 pr-4 text-sm text-gray-500 whitespace-nowrap">
                              {solveEndedAt(s) ? formatShortDate(s.endedAt) : "—"}
                            </td>
                            <td className="py-2.5 pr-4 text-sm text-gray-700 whitespace-nowrap">{solveEndedAt(s) ? formatRelativeTime(s.endedAt) : "—"}</td>
                            <td className="py-2.5">
                              <div className="relative flex items-center justify-end gap-1">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMoveMenuSolveId(moveMenuSolveId === s.id ? null : s.id);
                                  }}
                                  className="shrink-0 p-1.5 text-gray-600 hover:text-gray-200 transition-colors"
                                  title="Move to another session"
                                >
                                  <FolderInput size={13} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (confirmDeleteSolveId === s.id) handleDeleteSolve(s);
                                    else setConfirmDeleteSolveId(s.id);
                                  }}
                                  className={`shrink-0 p-1.5 transition-colors ${
                                    confirmDeleteSolveId === s.id ? "text-red-400" : "text-gray-600 hover:text-red-500"
                                  }`}
                                  title={confirmDeleteSolveId === s.id ? "Click again to delete" : "Delete solve"}
                                >
                                  <Trash2 size={13} />
                                </button>
                                {moveMenuSolveId === s.id && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute right-0 top-full mt-1 z-50 w-52 bg-gray-800 border border-white/15 rounded-xl shadow-2xl shadow-black/80 py-1"
                                  >
                                    <p className="px-3 py-1 text-[9px] font-bold text-gray-500 uppercase tracking-wider">Move to session</p>
                                    {sessions
                                      .filter((x) => x.id !== s.sessionId)
                                      .map((x) => (
                                        <button
                                          key={x.id}
                                          onClick={() => handleMoveSolve(s, x.id)}
                                          className="w-full text-left px-3 py-1.5 text-xs text-gray-300 hover:bg-white/5 transition-colors"
                                        >
                                          {x.name}
                                        </button>
                                      ))}
                                    <button
                                      onClick={() => {
                                        setCreateSessionForSolve(s);
                                        setMoveMenuSolveId(null);
                                      }}
                                      className="w-full flex items-center gap-1.5 text-left px-3 py-1.5 text-xs text-gray-400 hover:text-white hover:bg-white/5 border-t border-white/[0.06] mt-1 pt-1.5 transition-colors"
                                    >
                                      <Plus size={12} /> New session…
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {itemsPerPage !== "all" && totalPages > 1 && (
                  <div className="flex items-center justify-center gap-3 pt-2 border-t border-gray-800/40 shrink-0">
                    <button
                      onClick={() => setPage(clampedPage - 1)}
                      disabled={clampedPage <= 1}
                      className="p-1 rounded-md text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
                      title="Previous page"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="text-[10px] font-mono tabular-nums text-gray-500">
                      Page {clampedPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setPage(clampedPage + 1)}
                      disabled={clampedPage >= totalPages}
                      className="p-1 rounded-md text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
                      title="Next page"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            }
          />
        ) : undefined
      }
    />

    {sheetRecord && (
      <SolveSheet
        key={sheetRecord.id}
        record={sheetRecord}
        moveCountOnly={session.moveCountOnly}
        note={
          <>
            {finish?.best && <span className="new-best">New best {finish.best.what}</span>}
            {detourNotes}
          </>
        }
        byHand={sheet === "open"}
        onClose={() => setSheet("closed")}
        onAnalysis={() => setAnalysisRecord(sheetRecord)}
        onDelete={() => handleDeleteSolve(sheetRecord)}
      />
    )}

    {analysisRecord && (
      <SolveAnalysis
        record={analysisRecord}
        onClose={() => setAnalysisRecord(null)}
        onUseScramble={(scramble) => {
          setAnalysisRecord(null);
          isCustomScrambleRef.current = true;
          void armScramble(scramble);
        }}
        moveTargets={sessions.filter((x) => x.id !== analysisRecord.sessionId).map((x) => ({ id: x.id, name: x.name }))}
        onMoveToSession={(sessionId) => handleMoveSolve(analysisRecord, sessionId)}
        onMoveToNewSession={() => setCreateSessionForSolve(analysisRecord)}
        onDelete={() => handleDeleteSolve(analysisRecord)}
        moveCountOnly={session.moveCountOnly}
      />
    )}

    {/* Create-session-as-move-target modal — rendered last so it stacks
        above an open SolveAnalysis when triggered from its footer. */}
    {createSessionForSolve && (
      <SessionEditModal
        session={null}
        puzzle={puzzle}
        onClose={() => setCreateSessionForSolve(null)}
        onSave={(newSession) => {
          saveSession(newSession);
          onSessionsChanged();
          handleMoveSolve(createSessionForSolve, newSession.id);
          setCreateSessionForSolve(null);
        }}
      />
    )}
    </>
  );
}
