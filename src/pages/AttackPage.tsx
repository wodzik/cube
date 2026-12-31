/**
 * AttackPage — OLL/PLL Attack: execute every case in a group, in a
 * reorderable queue, timing each and the whole session.
 *
 * Same session reducer as TrainingPage (mode: "attack") — the only
 * difference in reducer terms is which store the result is saved to.
 * Queue advancement and session totals are page-level concerns, not
 * reducer concerns (matches plan.md §6.1: mode only changes what target
 * populates the tracker and where the result is persisted).
 */

import { edgesOfSet, setCaseMask } from "../logic/edgeView";
import { useEdgeView } from "../hooks/useEdgeView";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { activeCubeId } from "../services/cubeRegistry";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, RotateCcw, ChevronRight, ChevronLeft, Video } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { buildCaseSetupAlg, stripLeadingRotations } from "../logic/moveParser";
import { pictureRotations, pictureChange, pictureTurns, sequenceProgress } from "../logic/cubecoreSequence";
import { getDefaultVariant } from "../logic/algGroupConfig";
import {
  getGroupMeta,
  resolveDisplayConfig,
  resolveStickeringProps,
  getSubgroupCases,
} from "../services/algGroupRegistry";
import {
  loadAlgGroup,
} from "../services/algorithmStore";
import { saveAttackSession, getAttackSessions, type AttackSession } from "../services/attackStore";
import { useSmartCube } from "../hooks/useSmartCube";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { caseList } from "../services/caseList";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { TrainerPanel } from "../components/TrainerPanel";
import { CompactRecentList } from "../components/CompactRecentList";
import { CaseListItem } from "../components/CaseListItem";
import { CaseEdit } from "../components/CaseEdit";
import { AlgWindow } from "../components/AlgWindow";
import { noteTried } from "../services/triedAlgs";
import { tryWindowIsOpen } from "../services/tryWindow";
import { GroupBar } from "../components/GroupBar";
import { SubgroupCard } from "../components/SubgroupCard";
import type { SessionConfig } from "../types/session";
import type { AlgGroup, AlgorithmCase, DisplayConfig } from "../types/algorithm";
import { formatTimeMs } from "../logic/statistics";
import { timerTime } from "../logic/timerState";
import { loadGroupView, saveGroupView, ATTACK_VIEW_KEY, ATTACK_VIEW_KEY_2X2 } from "../services/lastView";
import { usePuzzle } from "../hooks/usePuzzle";
import { setupFor } from "../logic/puzzle";

const ATTACK_CONFIG: SessionConfig = {
  mode: "attack",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};


/**
 * User's preferred queue order, per group — captured on every drag and
 * reapplied whenever the queue is (re)built. Stored as the full list of
 * case names; cases added since the save are appended in default order,
 * renamed/removed ones silently drop out.
 */
function orderStorageKey(group: AlgGroup): string {
  return `nact_attack_order_${group}`;
}

function applyStoredOrder(group: AlgGroup, names: string[]): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(orderStorageKey(group)) ?? "null");
    if (!Array.isArray(stored)) return names;
    const known = stored.filter((n): n is string => typeof n === "string" && names.includes(n));
    const rest = names.filter((n) => !known.includes(n));
    return [...known, ...rest];
  } catch {
    return names;
  }
}

function saveStoredOrder(group: AlgGroup, order: string[]) {
  localStorage.setItem(orderStorageKey(group), JSON.stringify(order));
}

// Recent attack sessions list page size — persisted (shared across groups),
// same convention as the Solve page's Recent solves list.
const PAGE_SIZE_STORAGE_KEY = "nact_attack_history_page_size";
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
  return 10;
}

export default function AttackPage() {
  return (
    <SessionProvider config={ATTACK_CONFIG}>
      <AttackPageInner />
    </SessionProvider>
  );
}

function AttackPageInner() {
  const { state } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const { maskMoves, toggleMaskMoves } = useMaskMoves();

  // Where you were when you last left this tab (validated against what is Attack-enabled now).
  // (The page is on one puzzle — App remounts it on the other — with its own groups and last view.)
  const puzzle = usePuzzle();
  const viewKey = puzzle === "2x2" ? ATTACK_VIEW_KEY_2X2 : ATTACK_VIEW_KEY;
  const [restoredView] = useState(() => loadGroupView(viewKey, { attackOnly: true, puzzle }));
  const [group, setGroup] = useState<AlgGroup>(() => restoredView?.group ?? (puzzle === "2x2" ? "2x2-ortega-oll" : "oll"));
  const viewPrefs = useCaseViewPrefs(group.startsWith("f2l"), "attack");
  /** When the active group hasSubgroups: null = browsing the folder grid, set = drilled into one subgroup's own queue. */
  const [activeSubgroupId, setActiveSubgroupId] = useState<string | null>(() => restoredView?.subgroup ?? null);
  const groupMeta = getGroupMeta(group);
  const activeSubgroup = groupMeta?.hasSubgroups ? groupMeta.subgroups?.find((s) => s.id === activeSubgroupId) : undefined;
  const isSubgroupHome = Boolean(groupMeta?.hasSubgroups) && !activeSubgroup;
  const displayConfig = resolveDisplayConfig(groupMeta, activeSubgroup?.displayConfig);
  // Sessions/queue-order are stored per (group, subgroup) — attackStore just
  // uses this as an opaque localStorage key suffix, no registry lookup.
  const sessionKey = activeSubgroupId ? `${group}:${activeSubgroupId}` : group;
  // Hidden built-in cases stay out of the queue.
  const loadCases = () => caseList(group, activeSubgroupId).cases().filter((c) => !c.hidden);
  const [cases, setCases] = useState<AlgorithmCase[]>(() => loadCases());
  const [queue, setQueue] = useState<string[]>(() => applyStoredOrder(sessionKey, cases.map((c) => c.name)));
  const [completed, setCompleted] = useState<{ caseName: string; timeMs: number }[]>([]);
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);
  const [history, setHistory] = useState<AttackSession[]>(() => getAttackSessions(sessionKey));
  const [editingCase, setEditingCase] = useState<AlgorithmCase | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  // Recent attack sessions list: collapsed by default to the compact sidebar
  // preview (CompactRecentList, in statsAside) — this flips it to the full
  // sortable/paginated table below instead.
  const [historyExpanded, setHistoryExpanded] = useState(false);
  // Recent attack sessions pagination — page size persists across groups,
  // current page resets on group switch (armSession) and page-size change.
  const [historyItemsPerPage, setHistoryItemsPerPage] = useState<number | "all">(readStoredPageSize);
  const [historyPage, setHistoryPage] = useState(1);
  /** "Show me how" playback for the current queue case — no need to open the editor. */
  const [showPlayback, setShowPlayback] = useState(false);
  // Bumped by Restart so the case-arming effect below re-runs even when the
  // restarted queue's first case happens to be the SAME one already active
  // (e.g. restarting right after a wrong move, before ever advancing) —
  // keying only on variant?.id would otherwise skip re-arming, leaving the
  // stale UNDO correction stack and the mid-mistake cube view in place.
  const [restartToken, setRestartToken] = useState(0);
  /**
   * The just-completed session's result — shown as a "Session Complete!"
   * banner WITHOUT blocking the next one: the queue refills and the first
   * case arms immediately (see the completion effect below), so the app is
   * ready to attack again right away. Cleared the moment the user actually
   * starts that next attempt (phase -> "active"), same dismiss pattern as
   * SolvePage's inline summary.
   */
  const [justFinished, setJustFinished] = useState<{
    totalMs: number;
    caseTimes: { caseName: string; timeMs: number }[];
  } | null>(null);

  const armSession = (key: string, loaded: AlgorithmCase[]) => {
    setCases(loaded);
    setQueue(applyStoredOrder(key, loaded.map((c) => c.name)));
    setCompleted([]);
    setSessionStartTime(null);
    setJustFinished(null);
    setHistory(getAttackSessions(key));
    setExpandedSessionId(null);
    setHistoryPage(1);
    drill.clear(); // manual navigation — held moves belonged to the old queue
  };

  // Switching to a DIFFERENT group leaves any open folder (a restored folder on
  // first load is kept: the reset lives here, not in the effect below).
  const selectGroup = (next: AlgGroup) => {
    if (next === group) return;
    setGroup(next);
    setActiveSubgroupId(null);
  };

  useEffect(() => {
    saveGroupView(viewKey, group, activeSubgroupId);
  }, [viewKey, group, activeSubgroupId]);

  useEffect(() => {
    const meta = getGroupMeta(group);
    const openFolder = meta?.hasSubgroups ? meta.subgroups?.find((s) => s.id === activeSubgroupId && s.availableInAttack === true) : undefined;
    if (openFolder) armSession(`${group}:${openFolder.id}`, getSubgroupCases(group, openFolder.id));
    else armSession(group, meta?.hasSubgroups ? [] : loadAlgGroup(group));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const openSubgroup = (subgroupId: string) => {
    setActiveSubgroupId(subgroupId);
    armSession(`${group}:${subgroupId}`, getSubgroupCases(group, subgroupId));
  };

  const backToFolders = () => {
    setActiveSubgroupId(null);
    armSession(group, []);
  };

  const currentCase = useMemo(() => cases.find((c) => c.name === queue[0]) ?? null, [cases, queue]);
  const variant = currentCase ? getDefaultVariant(currentCase) : undefined;

  // The view is driven by the algorithm's completed tokens, not the cube's raw
  // moves (as in Drill Algorithms — see TrainingPage): after a leading rotation,
  // or a slice or wide move, the cube reports other face letters than the
  // picture — set up without that rotation — is to turn.
  // An edge-orientation set (EO4A): its edges as the edge view chosen under the cube has them — worked out for the algorithm drilled.
  const setEdges = edgesOfSet(group);
  const orbits = resolveStickeringProps(displayConfig.stickering).stickeringMaskOrbits;
  // (A named stickering has no mask to redraw: no choice then.)
  const edgeView = useEdgeView(orbits ? setEdges?.view : undefined, setEdges?.kind);
  const orientationMask = useMemo(() => {
    return setEdges && edgeView && variant && orbits ? setCaseMask(orbitMaskToCubecore(orbits), currentCase?.setup ?? null, variant.alg, setEdges, edgeView.view, !!edgeView.whole) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setEdges, edgeView?.view, edgeView?.whole, variant?.alg, currentCase?.setup, JSON.stringify(displayConfig.stickering)]);
  const algTokens = useMemo(() => (variant ? variant.alg.trim().split(/\s+/).filter(Boolean) : []), [variant?.id, variant?.alg]);
  const leadingRotationCount = useMemo(() => algTokens.length - stripLeadingRotations(algTokens).length, [algTokens]);
  /** The turns drawn on the view since the case was set up (pictureTurns). */
  const turnsDrawnRef = useRef<string[]>([]);

  // Arm the case at the head of the queue; record each completed case and
  // move the queue on (hooks/useCaseDrill holds moves made in between).
  const drill = useCaseDrill({
    view,
    armKey: `${variant?.id}|${variant?.alg}|${restartToken}`,
    mirrorMoves: false,
    arm: () => {
      turnsDrawnRef.current = [];
      return variant ? { alg: variant.alg, setup: currentCase?.setup ?? setupFor(puzzle, buildCaseSetupAlg(variant.alg)) } : null;
    },
    onComplete: ({ timeMs, state: done }) => {
      if (!currentCase || !variant) return;
      const endTime = done.endTime!;
      const attempt = { time: timeMs / 1000, hadErrors: false, source: "attack" as const, cube: activeCubeId() };
      caseList(group, activeSubgroupId).recordAttempt(currentCase.name, variant.id, attempt);
      const loadedCases = loadCases();
      setCases(loadedCases);

      const newCompleted = [...completed, { caseName: currentCase.name, timeMs }];
      const newQueue = queue.slice(1);

      if (newQueue.length > 0 || sessionStartTime === null) {
        setCompleted(newCompleted);
        setQueue(newQueue);
        return;
      }

      // Last case of the session just landed — save it, then immediately
      // requeue so the next attack is armed right away (no manual Restart).
      // The just-finished summary is shown separately and self-dismisses on
      // the first move of the new attempt.
      saveAttackSession({
        id: crypto.randomUUID(),
        date: Date.now(),
        group: sessionKey,
        totalMs: endTime - sessionStartTime,
        caseTimes: newCompleted,
      });
      setHistory(getAttackSessions(sessionKey));
      setJustFinished({ totalMs: endTime - sessionStartTime, caseTimes: newCompleted });
      setQueue(applyStoredOrder(sessionKey, loadedCases.map((c) => c.name)));
      setCompleted([]);
      setSessionStartTime(null);
      drill.clear(); // fiddling right after completion doesn't belong to the fresh queue
    },
  });

  // (From the move log, not selectCurrentProgress: that is null once the phase is "done", and the last token would never be drawn.)
  const liveProgress = useMemo(
    () => (state.target ? sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move)) : null),
    [state.targetNotation, state.target, state.moveLog]
  );
  // The picture is where the cube is: the written moves done so far, then a slip — and each taken back when it is undone.
  // (Only of the algorithm on the screen: at a change of case the attempt held is still the last one's.)
  const shownProgress = liveProgress && state.targetNotation === variant?.alg ? liveProgress : null;
  const wantedTurns = shownProgress ? pictureTurns(shownProgress, algTokens, leadingRotationCount) : [];
  useEffect(() => {
    if (!liveProgress) return;
    for (const turn of pictureChange(turnsDrawnRef.current, wantedTurns)) view.addMove(turn);
    turnsDrawnRef.current = wantedTurns;
    // (And once after each new target: the picture was set up anew, whatever was wanted before.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedTurns.join(" "), state.target]);

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      // While the edit modal is open, or an algorithm's window is on "Try"
      // (it runs its own listener/session: services/tryWindow), moves belong to
      // IT — feeding them into the attack underneath would advance it (or even
      // start the session timer) unnoticed.
      if (editingCase || tryWindowIsOpen()) return;
      if (sessionStartTime === null) setSessionStartTime(timestamp);
      drill.onMove(move, timestamp);
    },
  });

  // Attack measures the WHOLE session, not each case individually — the
  // timer runs continuously from the first move of the first case until the
  // last case is completed. sessionStartTime nulls out the instant the
  // queue refills (see the completion effect), which would otherwise snap
  // this straight to 0.000 before the solver has even seen their total —
  // held on the finished total instead (same lifetime as justFinished /
  // the results list below) until they actually move on.
  const sessionTime = justFinished ? { ms: justFinished.totalMs } : timerTime(sessionStartTime, null, sessionStartTime !== null);

  // Dismiss the completion banner the moment the user actually starts the
  // next attempt (attack/algorithm mode jumps straight setup -> active on
  // the first move — there's no "setup phase with moves logged" middle
  // state to key off, unlike SolvePage's scramble tracking).
  useEffect(() => {
    if (justFinished && state.phase === "active") setJustFinished(null);
  }, [justFinished, state.phase]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setQueue((items) => {
        const next = arrayMove(items, items.indexOf(active.id as string), items.indexOf(over.id as string));
        // Persist the FULL order: mid-session the queue is missing the
        // already-completed cases — keep them at the front (in play order)
        // so they don't vanish from the saved arrangement.
        saveStoredOrder(sessionKey, [...completed.map((c) => c.caseName), ...next]);
        return next;
      });
    }
  }

  function handleRestart() {
    armSession(sessionKey, loadCases());
    setRestartToken((t) => t + 1); // force a full re-arm (target, UNDO stack, cube view) even on a same-case restart
  }

  const progress = selectCurrentProgress(state);
  const targetTokens = variant ? variant.alg.trim().split(/\s+/).filter(Boolean) : [];
  // `completed` itself resets to [] the instant the queue refills (it has
  // to, so the NEW session's own progress starts counting from zero — see
  // the completion effect). What's actually SHOWN (header counter + the
  // per-case breakdown below the queue) keeps the just-finished session's
  // results up instead, for exactly as long as justFinished is held.
  const displayedCompleted = justFinished ? justFinished.caseTimes : completed;
  // True only when the group genuinely has no cases to attack (e.g. every
  // case deselected/deleted) — a finished session no longer lands here,
  // since the completion effect refills the queue immediately.
  const noCases = cases.length === 0;

  // "Attack times" tracks the full-execution total per past session
  // (oldest -> newest), not individual case times within the current run —
  // that's what the per-case list below the queue is for.
  const sessionTotalsMs = useMemo(() => [...history].sort((a, b) => a.date - b.date).map((s) => s.totalMs), [history]);

  const sortedHistory = useMemo(() => [...history].sort((a, b) => b.date - a.date), [history]);
  const historyTotalPages =
    historyItemsPerPage === "all" ? 1 : Math.max(1, Math.ceil(sortedHistory.length / historyItemsPerPage));
  const clampedHistoryPage = Math.min(historyPage, historyTotalPages);
  const pagedHistory = useMemo(() => {
    if (historyItemsPerPage === "all") return sortedHistory;
    const start = (clampedHistoryPage - 1) * historyItemsPerPage;
    return sortedHistory.slice(start, start + historyItemsPerPage);
  }, [sortedHistory, historyItemsPerPage, clampedHistoryPage]);

  function handleHistoryPageSizeChange(next: number | "all") {
    setHistoryItemsPerPage(next);
    setHistoryPage(1);
    try {
      localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(next));
    } catch {
      // localStorage unavailable — preference just won't persist across reloads.
    }
  }

  const timerState: "idle" | "solving" | "solved" =
    justFinished ? "solved" : state.phase === "active" ? "solving" : "idle";

  const attackSubgroups = (groupMeta?.subgroups ?? []).filter((sg) => sg.availableInAttack === true);
  const bar = (
    <GroupBar
      title="Time Attack"
      activeId={group}
      onSelect={selectGroup}
      attackContext
      right={
        isSubgroupHome ? undefined : (
          <span className="text-xs text-gray-400 tabular-nums font-mono" title="Cases done">
            {displayedCompleted.length} / {cases.length}
          </span>
        )
      }
      subgroups={activeSubgroup ? { items: attackSubgroups, activeId: activeSubgroupId ?? "", onOpen: openSubgroup, onBack: backToFolders } : undefined}
    />
  );

  if (isSubgroupHome) {
    return (
      <>
        {bar}
        <div className="px-4 sm:px-6 py-4 pb-10">
          {attackSubgroups.length === 0 && (
            <p className="text-sm text-gray-600">
              No subgroups of {groupMeta?.name} are available in Attack yet — enable one from its settings on the Practice tab.
            </p>
          )}
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))" }}>
            {attackSubgroups.map((sg) => (
              <SubgroupCard
                key={sg.id}
                subgroup={sg}
                groupDisplayConfig={resolveDisplayConfig(groupMeta)}
                onOpen={() => openSubgroup(sg.id)}
              />
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
    <TrainerPanel
      header={bar}
      moves={targetTokens}
      arrowsHeld={shownProgress?.held}
      cubeRegrip={pictureRotations(algTokens, shownProgress)}
      progress={progress}
      tracking={selectTracking(state)}
      sequenceKind="alg"
      showMaskToggle
      maskMoves={maskMoves}
      onToggleMask={toggleMaskMoves}
      loadingText={noCases ? "No cases selected" : undefined}
      completeText="Algorithm complete!"
      centerTop={
        <div className="flex flex-col items-center gap-1 text-center">
          {justFinished && (
            <div className="flex flex-col items-center gap-0.5 mb-1">
              <p className="text-sm font-semibold text-emerald-400">
                Session complete! ({justFinished.caseTimes.length} case{justFinished.caseTimes.length === 1 ? "" : "s"})
              </p>
              <p className="text-xs text-gray-500 font-mono tabular-nums">Total: {formatTimeMs(justFinished.totalMs)}</p>
            </div>
          )}
          {currentCase && (
            <>
              <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{currentCase.name}</h2>
              <p className="text-xs text-gray-500">{currentCase.category}</p>
            </>
          )}
        </div>
      }
      time={sessionTime}
      timerState={timerState}
      hintText={state.phase === "setup" ? "Make a move to start" : null}
      controls={
        <div className="flex items-center gap-2">
          {currentCase && variant && (
            <button
              onClick={() => setShowPlayback(true)}
              className="btn-secondary text-xs"
              title="Watch this algorithm performed move by move"
            >
              <Video size={13} /> Show me how
            </button>
          )}
          <button onClick={handleRestart} className="btn-secondary">
            <RotateCcw size={13} /> Restart
          </button>
        </div>
      }
      caseOnScreen
      cubeRef={cubeRef}
      visualization="3D"
      {...resolveStickeringProps(displayConfig.stickering)}
      cubeMask={orientationMask}
      edgeView={edgeView}
      hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
      hintFaceletsElevation={viewPrefs.hintElevation}
      backView={viewPrefs.backView}
      flatCubeRef={flatCubeRef}
      showFlatView={viewPrefs.flatView}
      viewPrefs={viewPrefs}
      cameraLatitude={displayConfig.cameraLatitude}
      cameraLongitude={displayConfig.cameraLongitude}
      cubeSetupAlg=""
      timesMs={sessionTotalsMs}
      statsLabel="Attack times"
      layout="side"
      showAo12={false}
      leftAside={
        history.length > 0 ? (
          <CompactRecentList
            title="Recent sessions"
            items={sortedHistory}
            keyOf={(s) => s.id}
            expanded={historyExpanded}
            onToggleExpand={() => setHistoryExpanded((v) => !v)}
            className="w-full lg:w-48 xl:w-52"
            renderRow={(s) => (
              <div className="flex items-center gap-3 py-1.5">
                <span className="text-sm text-gray-500 flex-1 truncate">
                  {new Date(s.date).toLocaleDateString()}
                </span>
                <span className="text-sm text-gray-700 shrink-0">{s.caseTimes.length}c</span>
                <span className="text-base font-mono tabular-nums text-white shrink-0">{formatTimeMs(s.totalMs)}</span>
              </div>
            )}
            expandedContent={
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex items-center gap-1 pb-3 shrink-0">
                  <span className="text-[9px] text-gray-600 uppercase tracking-wider mr-1">Per page</span>
                  <select
                    value={historyItemsPerPage}
                    onChange={(e) => handleHistoryPageSizeChange(e.target.value === "all" ? "all" : Number(e.target.value))}
                    className="bg-gray-950/60 border border-white/10 rounded-md text-[10px] font-semibold text-gray-300 px-1.5 py-0.5 focus:outline-none focus:border-white/30"
                  >
                    {PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n === "all" ? "All" : n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-h-0 flex flex-col overflow-y-auto divide-y divide-gray-800/40">
                  {pagedHistory.map((s) => {
                    const isExpanded = expandedSessionId === s.id;
                    return (
                      <div key={s.id}>
                        <button
                          onClick={() => setExpandedSessionId(isExpanded ? null : s.id)}
                          className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-white/[0.03] transition-colors"
                        >
                          <ChevronRight size={13} className={`shrink-0 text-gray-600 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                          <span className="flex-1 text-sm text-gray-500">
                            {new Date(s.date).toLocaleDateString()} {new Date(s.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                          <span className="text-xs text-gray-700">{s.caseTimes.length} cases</span>
                          <span className="text-base font-mono tabular-nums text-gray-300">{formatTimeMs(s.totalMs)}</span>
                        </button>
                        {isExpanded && (
                          <div className="pl-8 pr-2 pb-2 divide-y divide-gray-800/30">
                            {s.caseTimes.map((c, i) => (
                              <div key={`${c.caseName}-${i}`} className="flex items-center gap-3 py-1.5">
                                <span className="flex-1 text-sm text-gray-500 truncate">{c.caseName}</span>
                                <span className="text-sm font-mono tabular-nums text-gray-400">{formatTimeMs(c.timeMs)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {historyItemsPerPage !== "all" && historyTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-3 pt-2 border-t border-gray-800/40 shrink-0">
                    <button
                      onClick={() => setHistoryPage(clampedHistoryPage - 1)}
                      disabled={clampedHistoryPage <= 1}
                      className="p-1 rounded-md text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
                      title="Previous page"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="text-[10px] font-mono tabular-nums text-gray-500">
                      Page {clampedHistoryPage} / {historyTotalPages}
                    </span>
                    <button
                      onClick={() => setHistoryPage(clampedHistoryPage + 1)}
                      disabled={clampedHistoryPage >= historyTotalPages}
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
      bottom={
        <div className="flex flex-col min-h-0">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={queue} strategy={verticalListSortingStrategy}>
              <div className="divide-y divide-gray-800/40">
                {queue.map((name, i) => {
                  const c = cases.find((x) => x.name === name);
                  if (!c) return null;
                  return (
                    <SortableQueueItem
                      key={name}
                      id={name}
                      case_={c}
                      group={group}
                      groupDisplayConfig={displayConfig}
                      isActive={i === 0}
                      onEdit={() => setEditingCase(c)}
                    />
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>
          {displayedCompleted.length > 0 && (
            <div className="divide-y divide-gray-800/40 border-t border-gray-800">
              {[...displayedCompleted].reverse().map((entry) => (
                <div key={entry.caseName} className="flex items-center gap-3 px-4 py-2 text-gray-600">
                  <span className="flex-1 text-xs truncate">{entry.caseName}</span>
                  <span className="text-xs font-mono tabular-nums">{formatTimeMs(entry.timeMs)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      }
    />

    {showPlayback && currentCase && variant && (
      <AlgWindow
        title={currentCase.name}
        subtitle={variant.name}
        alg={variant.alg}
        caseSetup={currentCase.setup}
        onTried={() => noteTried(group, currentCase.name, variant.alg)}
        camera={{ latitude: displayConfig.cameraLatitude, longitude: displayConfig.cameraLongitude }}
        {...resolveStickeringProps(displayConfig.stickering)}
        onClose={() => setShowPlayback(false)}
      />
    )}

    {editingCase &&
      (() => {
        const editIdx = cases.findIndex((c) => c.name === editingCase.name);
        return (
          <CaseEdit
            // Remount on navigation — see TrainingPage's identical usage.
            key={editingCase.name}
            case_={editingCase}
            group={group}
            groupDisplayConfig={displayConfig}
            onSave={(updated) => {
              caseList(group, activeSubgroupId).update(updated);
              setEditingCase(null);
              setCases(loadCases());
            }}
            onClose={() => setEditingCase(null)}
            onAutoSave={(updated) => {
              caseList(group, activeSubgroupId).update(updated);
              setCases(loadCases());
            }}
            position={editIdx >= 0 ? { index: editIdx, total: cases.length } : undefined}
            onPrev={editIdx > 0 ? () => setEditingCase(cases[editIdx - 1]) : undefined}
            onNext={editIdx >= 0 && editIdx < cases.length - 1 ? () => setEditingCase(cases[editIdx + 1]) : undefined}
          />
        );
      })()}
    </>
  );
}

function SortableQueueItem({
  id,
  case_,
  group,
  groupDisplayConfig,
  isActive,
  onEdit,
}: {
  id: string;
  case_: AlgorithmCase;
  group: AlgGroup;
  groupDisplayConfig: DisplayConfig;
  isActive: boolean;
  onEdit?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <CaseListItem
        case_={case_}
        group={group}
        groupDisplayConfig={groupDisplayConfig}
        statsSource="attack"
        isActive={isActive}
        onEdit={onEdit}
        watch={false}
        left={
          <button
            {...attributes}
            {...listeners}
            aria-label={`Reorder ${case_.name}`}
            className="pl-4 py-2.5 text-gray-700 hover:text-gray-500 cursor-grab active:cursor-grabbing touch-none"
          >
            <GripVertical size={14} />
          </button>
        }
      />
    </div>
  );
}
