/**
 * TrainingPage — algorithm case browser + practice.
 *
 * Thin controller: same session reducer as SolvePage (mode: "algorithm"),
 * same TrainerPanel shell. Selecting a case just calls setTarget(alg) — the
 * reducer's "setup" (waiting for first move) -> "active" (tracked, first
 * move starts the timer) -> "done" transitions are identical to how
 * SolvePage's scramble tracking works; this page has no move-matching logic
 * of its own.
 *
 * Practice rotation cycles through the CHECKED cases (case_.selected) from
 * the browser below, not through every case in the group — matches the
 * original design: the grid/list view manages the selection + editing,
 * the drill panel above just cycles through whatever is selected — or,
 * with the Weakest filter on (hooks/useWeakCases), through the weak cases of
 * today, asked from memory: the case's name and moves stay hidden.
 *
 * Unlike SolvePage's live-mirrored cube (which starts from solved and
 * mirrors every physical move), here the cube is declaratively pre-set to
 * the case's scrambled state via cubeSetupAlg = inverse(algorithm) — the
 * user hasn't physically scrambled anything, we're showing them the case.
 * With "Set up on cube" on (hooks/useCaseSetup) it's the other way round: the
 * moves that set the case up on the cube are shown, the screen mirrors the
 * cube, and the attempt ends when the step is done on it.
 */

import { edgesOfSet, setCaseMask } from "../logic/edgeView";
import { useEdgeView } from "../hooks/useEdgeView";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { isAngleSet, isLastSlotSet, isTwistedLayerSet, pocketSetSource } from "../logic/pocketSets";
import { timerStateOf, timerTime } from "../logic/timerState";
import { activeCubeId } from "../services/cubeRegistry";
import { useEffect, useMemo, useRef, useState } from "react";
import { Video, ChevronLeft, ListChecks, RotateCcw, Compass, Box, Lightbulb, CheckCircle2 } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectMoveCount, selectTracking } from "../state/sessionSelectors";
import { leftHeld, orientationToFrame, pictureRotations, pictureChange, pictureTurns, sequenceProgress } from "../logic/cubecoreSequence";
import { buildCaseSetupAlg, stripLeadingRotations, finalOrientationAfterAlg, identityOrientation } from "../logic/moveParser";
import type { Orientation } from "../types/cube";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { attemptsForSource } from "../logic/statistics";
import {
  loadAlgGroup,
} from "../services/algorithmStore";
import {
  getGroupMeta,
  groupPuzzle,
  resolveDisplayConfig,
  resolveStickeringProps,
  getSubgroupCases,
} from "../services/algGroupRegistry";
import { useSmartCube } from "../hooks/useSmartCube";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { caseList } from "../services/caseList";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { TrainerPanel } from "../components/TrainerPanel";
import { AlgorithmListView } from "../components/AlgorithmListView";
import { CaseEdit } from "../components/CaseEdit";
import { CaseAlgorithmsModal } from "../components/CaseAlgorithmsModal";
import { AlsoWrittenAs } from "../components/UsedAlgorithm";
import { useUsedAlgorithms } from "../hooks/useUsedAlgorithms";
import { algorithmMark, alsoWrittenAs, isAlgorithmSet } from "../logic/algorithmTurns";
import { writeDefaultAs } from "../services/usedAlgorithms";
import { CaseAddModal } from "../components/CaseAddModal";
import { AlgWindow } from "../components/AlgWindow";
import { noteTried } from "../services/triedAlgs";
import { tryWindowIsOpen, useTryWindowOpen } from "../services/tryWindow";
import { GroupBar } from "../components/GroupBar";
import { ActionRow, SwitchRow } from "../components/OptionRows";
import { SubgroupGrid } from "../components/SubgroupGrid";
import type { SessionConfig, SessionState } from "../types/session";
import type { AlgGroup, AlgorithmCase } from "../types/algorithm";
import { loadGroupView, saveGroupView, PRACTICE_VIEW_KEY, PRACTICE_VIEW_KEY_2X2 } from "../services/lastView";
import { usePuzzle } from "../hooks/usePuzzle";
import { setupFor } from "../logic/puzzle";
import type { DrillRequest } from "../services/drillNav";
import { useCaseSetup } from "../hooks/useCaseSetup";
import { type Followed, isPocketList, setupListOf, wayFollowed, waysOf, waysToDo } from "../logic/caseSetup";
import { BOTTOM_COLOURS, frameForBottom, trainerById } from "../logic/trainerCatalog";
import { defaultBottom, readCaseSetupPrefs, saveCaseSetupPrefs } from "../services/caseSetupPrefs";
import { type Face, IDENTITY_FRAME, buildMask } from "@wodzik/cubecore/core";
import { useToLearn, useToLearnCases } from "../hooks/useToLearn";
import { setToLearn } from "../services/toLearnStore";
import { useWeakCases } from "../hooks/useWeakCases";
import { useDrillOrder } from "../hooks/useDrillOrder";
import { WeakCasesList, WeakFinishedNotice, WeakLastAttempt } from "../components/WeakCasesPanel";
import { caseKeys, nextCase } from "../logic/drillOrder";
import { goalMs } from "../logic/caseRating";
import { attemptOnCube, attemptOnScreen } from "../logic/drillAttempt";
import { fmtMs } from "../logic/caseStats";

const TRAINING_CONFIG: SessionConfig = {
  mode: "algorithm",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

/**
 * Per-group override for center-orientation tracking (localStorage key
 * `nact_centers_tracking_${group}`) — "true"/"false" if the user has
 * explicitly toggled it for this group, otherwise falls back to the
 * group's own category (on for Roux, off elsewhere, since only Roux's
 * M/E/S-heavy algorithms leave centers rotated).
 */
function trackingStorageKey(group: AlgGroup): string {
  return `nact_centers_tracking_${group}`;
}
function loadTrackingEnabled(group: AlgGroup, defaultOn: boolean): boolean {
  const raw = localStorage.getItem(trackingStorageKey(group));
  if (raw === "true") return true;
  if (raw === "false") return false;
  return defaultOn;
}

const NO_MOVES: SessionState["moveLog"] = [];

export default function TrainingPage({ request }: { request?: DrillRequest | null }) {
  return (
    <SessionProvider config={TRAINING_CONFIG}>
      <TrainingPageInner request={request ?? null} />
    </SessionProvider>
  );
}

function TrainingPageInner({ request }: { request: DrillRequest | null }) {
  const { state, reset } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const { maskMoves, toggleMaskMoves } = useMaskMoves();

  // Where you were when you last left this tab (validated against what exists now).
  // (The page is on one puzzle — App remounts it on the other — with its own groups and last view.)
  const puzzle = usePuzzle();
  const viewKey = puzzle === "2x2" ? PRACTICE_VIEW_KEY_2X2 : PRACTICE_VIEW_KEY;
  const [restoredView] = useState(() => loadGroupView(viewKey, { puzzle }));
  const [group, setGroup] = useState<AlgGroup>(() => restoredView?.group ?? (puzzle === "2x2" ? "2x2-ortega-oll" : "f2l"));
  const viewPrefs = useCaseViewPrefs(group.startsWith("f2l"), "practice");
  const [cases, setCases] = useState<AlgorithmCase[]>(() => loadAlgGroup(group));
  const [caseIdx, setCaseIdx] = useState(0);
  // Bumped on every auto-advance so the case-loading effect re-runs even
  // when the NEXT case is the SAME case — with a single selected case,
  // keying on variant.id alone never reloaded and the drill stalled after
  // one attempt.
  const [drillRound, setDrillRound] = useState(0);
  /** The case whose used algorithm is being looked at (its window). */
  const [openUsed, setOpenUsed] = useState<string | null>(null);
  const [editingCase, setEditingCase] = useState<AlgorithmCase | null>(null);
  /** A case's window is over the drill. */
  // (Or an algorithm's window on "Try", wherever on the page it was opened: services/tryWindow.)
  const tryWindow = useTryWindowOpen();
  const caseWindow = editingCase !== null || openUsed !== null || tryWindow;
  const [jumpToCaseName, setJumpToCaseName] = useState<string | null>(null);
  /** "Show me how" playback for the CURRENT drill case — no need to open the edit modal. */
  const [showPlayback, setShowPlayback] = useState(false);
  const [showCaseAdd, setShowCaseAdd] = useState(false);
  /** When the active group hasSubgroups: null = browsing the folder grid, set = drilled into one subgroup's own case list. */
  const [activeSubgroupId, setActiveSubgroupId] = useState<string | null>(() => restoredView?.subgroup ?? null);
  const groupMeta = getGroupMeta(group);
  const usedAlgorithms = useUsedAlgorithms(group, activeSubgroupId, cases);
  const activeSubgroup = groupMeta?.hasSubgroups ? groupMeta.subgroups?.find((s) => s.id === activeSubgroupId) : undefined;
  const isSubgroupHome = Boolean(groupMeta?.hasSubgroups) && !activeSubgroup;

  // Center-orientation tracking (M/E/S-heavy Roux algorithms rotate U/F/D/B
  // as a group even when correctly performed). Computed PURELY from
  // completed algorithms' own known text (moveParser's
  // finalOrientationAfterAlg — pure math, no kpuzzle, no live hardware-move
  // accumulation: an earlier version inferred orientation from accumulated
  // hardware moves, which is fragile since this page never verifies actual
  // cube state, and was reverted after it broke move recognition).
  //
  // Feeds ONLY the SESSION'S target — passed as setTarget's
  // initialOrientation, so the NEXT algorithm's own letters are resolved
  // against the hardware frame the previous algorithm left behind. Without
  // this, a solver who doesn't regrip between back-to-back algorithms gets
  // misrecognized: e.g. "M M' M'" nets to one M' (leaves the frame
  // x-shifted), and the following algorithm's own "U" would otherwise be
  // checked against a fresh identity frame that no longer matches physical
  // reality. Deliberately does NOT feed the DISPLAY (the case setup shown
  // is always canonical — see the case-loading effect below) — an earlier
  // version also rotated the setup to match, but that broke the mask
  // overlay's alignment and showed a different picture than the case card.
  const [trackingEnabled, setTrackingEnabled] = useState(() => loadTrackingEnabled(group, groupMeta?.category === "Roux"));
  const trackingEnabledRef = useRef(trackingEnabled);
  trackingEnabledRef.current = trackingEnabled;
  const [accumulatedOrientation, setAccumulatedOrientation] = useState<Orientation>(identityOrientation);
  const accumulatedOrientationRef = useRef(accumulatedOrientation);
  accumulatedOrientationRef.current = accumulatedOrientation;

  // How an attempt under way has left the cube held: given up in the middle (Reset, another case), the next one starts from there.
  const leftHeldRef = useRef<Orientation | null>(null);
  const holdOn = (orientation: Orientation) => {
    leftHeldRef.current = null;
    accumulatedOrientationRef.current = orientation;
    setAccumulatedOrientation(orientation);
  };
  const heldStraight = () => holdOn(identityOrientation());

  const toggleTracking = () => {
    const next = !trackingEnabled;
    setTrackingEnabled(next);
    localStorage.setItem(trackingStorageKey(group), String(next));
    heldStraight();
    rearm(); // redisplay the current case immediately under the new setting
  };

  /** Declare the physical cube's orientation canonical again (Resync). */
  const resyncOrientation = () => {
    heldStraight();
    rearm(); // force the current case's setup to redisplay without the (now-cleared) rotation
  };

  /**
   * Abandon the current attempt and restart the SAME case from scratch —
   * bumping drillRound re-runs the case-loading effect below exactly as it
   * does on auto-advance (reset() the session, re-arm setTarget, view.reset()
   * + re-apply the setup algorithm), just without moving to the next case.
   * Clearing the drill first covers the edge case of resetting right as a
   * just-completed attempt's moves are still in its "done"-phase capture
   * window — those belong to the abandoned attempt, not the fresh one.
   */
  const resetAttempt = () => {
    drill.clear();
    rearm();
  };

  /** The same case again — or the next one, when this one was just finished for today and is about to leave. */
  const rearm = () => {
    if (finishedCase !== null) advance();
    else setDrillRound((r) => r + 1);
  };

  const reload = () => {
    // A group of folders with none open has no list of its own.
    setCases(activeSubgroupId || !groupMeta?.hasSubgroups ? caseList(group, activeSubgroupId).cases() : []);
  };

  // Switching to a DIFFERENT group leaves any open folder (a restored folder on
  // first load is kept: the reset lives here, not in the effect below).
  const selectGroup = (next: AlgGroup) => {
    if (next === group) return;
    setGroup(next);
    setActiveSubgroupId(null);
    setVariantOverride(null);
    setFocusCase(null);
    weak.stop();
  };

  useEffect(() => {
    saveGroupView(viewKey, group, activeSubgroupId);
  }, [viewKey, group, activeSubgroupId]);

  useEffect(() => {
    const meta = getGroupMeta(group);
    const openFolder = meta?.hasSubgroups ? meta.subgroups?.find((s) => s.id === activeSubgroupId) : undefined;
    setCases(openFolder ? getSubgroupCases(group, openFolder.id) : meta?.hasSubgroups ? [] : loadAlgGroup(group));
    setCaseIdx(0);
    const tracked = loadTrackingEnabled(group, meta?.category === "Roux");
    // (Followed on from group to group: choosing another one turns no cube.)
    if (!tracked || !trackingEnabledRef.current) heldStraight();
    setTrackingEnabled(tracked);
    // A manual navigation — moves buffered toward the auto-advanced case
    // don't belong to the group the user just switched to.
    drill.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const openSubgroup = (subgroupId: string) => {
    setFocusCase(null);
    weak.stop();
    setActiveSubgroupId(subgroupId);
    setCases(getSubgroupCases(group, subgroupId));
    setCaseIdx(0);
    drill.clear();
  };

  const backToFolders = () => {
    setFocusCase(null);
    weak.stop();
    setActiveSubgroupId(null);
    setCases([]);
    setCaseIdx(0);
    drill.clear();
  };

  // Hidden built-in cases stay out of the list and the drill (the list can show them, to bring one back).
  const [showHidden, setShowHidden] = useState(false);
  const hiddenCount = useMemo(() => cases.filter((c) => c.hidden).length, [cases]);
  const listedCases = useMemo(() => cases.filter((c) => (showHidden ? c.hidden : !c.hidden)), [cases, showHidden]);
  // The last hidden case shown again: back to the list.
  useEffect(() => {
    if (showHidden && hiddenCount === 0) setShowHidden(false);
  }, [showHidden, hiddenCount]);
  // Focus mode (opened on one case from a solve / the stats): drill just that case — your own selection
  // stays as it is, and is back as soon as you leave focus.
  const [focusCase, setFocusCase] = useState<string | null>(null);
  // The Weakest filter: the weak cases of today instead of your selection (which stays as it is, too).
  // The To learn filter: the same drill through the cases gathered from your detours (one filter at a time).
  const weakest = useWeakCases(group, activeSubgroupId, cases);
  const learn = useToLearn(group, activeSubgroupId, cases);
  const learnOn = learn.names !== null;
  const toLearnCases = useToLearnCases(group, activeSubgroupId);
  const weak = learnOn ? learn : weakest;
  const weakOn = weak.names !== null && !focusCase;
  const [orders, setOrder] = useDrillOrder();
  const orderKind = weakOn ? "weak" : "selection";
  const order = orders[orderKind];
  /** A weak case finished but still listed: it leaves as the drill moves on. */
  const finishedCase = weakOn && weak.last?.finished && weak.names?.includes(weak.last.caseName) ? weak.last.caseName : null;
  /** Random order: the cases still to come this round. */
  const roundRef = useRef<string[]>([]);
  const selectedCases = useMemo(() => {
    if (focusCase) return cases.filter((c) => c.name === focusCase);
    if (weak.names) return weak.names.flatMap((name) => cases.find((c) => c.name === name && !c.hidden) ?? []);
    return cases.filter((c) => c.selected && !c.hidden);
  }, [cases, focusCase, weak.names]);
  // Built-in sets are fixed: no new cases there (your own groups / subgroups take them).
  const builtInList = caseList(group, activeSubgroupId).isBuiltIn();

  // Clamp when the selected set shrinks (e.g. a case gets deselected mid-practice).
  useEffect(() => {
    if (selectedCases.length > 0 && caseIdx >= selectedCases.length) setCaseIdx(0);
  }, [selectedCases.length, caseIdx]);

  // "Practice this now" from the browser below: select the case if it isn't
  // already, then jump the drill to it as soon as it shows up in
  // selectedCases (which may be on the next render, once `reload()` from the
  // selection change propagates through).
  const knownRef = useRef<string | null>(null);
  /** The drilled cases (caseKeys), a just finished one taken out. */
  const leaveFinished = (): string[] => {
    if (finishedCase !== null) weak.leave(finishedCase);
    return caseKeys(selectedCases).filter((n) => n !== finishedCase);
  };
  const advance = () => {
    const keys = caseKeys(selectedCases);
    const current = keys[caseIdx] ?? null;
    const next = nextCase(order, keys, current, roundRef.current);
    roundRef.current = next.round;
    setCaseIdx(Math.max(0, leaveFinished().indexOf(next.name ?? "")));
    if (weakOn) {
      setShowPlayback(false); // it would show the next case's moves
      // Moves made since weren't aimed at a case not seen yet (an AUF to finish the last one).
      if (next.name !== current) drill.clear();
    }
    // Re-arm even when the next case is the same one (single-case drills).
    setDrillRound((r) => r + 1);
  };
  const practiceNow = (caseName: string) => {
    const target = cases.find((c) => c.name === caseName);
    if (!target) return;
    setFocusCase(null); // back to your selection
    if (weakOn) {
      if (caseName === finishedCase) return advance(); // it's done: on to the next
      const left = leaveFinished();
      const idx = left.indexOf(caseName);
      if (idx < 0) return;
      knownRef.current = caseName; // picked by name: nothing to recognise
      drill.clear();
      setCaseIdx(idx);
      setDrillRound((r) => r + 1);
      return;
    }
    if (!target.selected) {
      caseList(group, activeSubgroupId).setSelected(caseName, true);
      reload();
    }
    drill.clear(); // manual jump — drop moves aimed at the auto-advanced case
    setJumpToCaseName(caseName);
  };

  useEffect(() => {
    if (!jumpToCaseName) return;
    const idx = selectedCases.findIndex((c) => c.name === jumpToCaseName);
    if (idx >= 0) {
      setCaseIdx(idx);
      setJumpToCaseName(null);
    }
  }, [jumpToCaseName, selectedCases]);

  // Opened on one case from elsewhere (a solve's case, the case stats — services/drillNav):
  // switch to its group / folder, drill just that case (focus mode, selection untouched),
  // and drill the requested algorithm of it instead of the default one.
  const [variantOverride, setVariantOverride] = useState<{ caseName: string; variantId: string } | null>(null);
  /** A set whose weakest cases were asked for: started once its cases are in (below). */
  const [weakestAsked, setWeakestAsked] = useState<string | null>(null);
  useEffect(() => {
    if (!request) return;
    const meta = getGroupMeta(request.group);
    // (A request left from the other puzzle — the page remounts on a switch — is not this one's.)
    if (!meta || groupPuzzle(meta) !== puzzle) return;
    const folder = meta.hasSubgroups && !request.weakest ? (request.subgroup ?? null) : null;
    if (meta.hasSubgroups && !meta.subgroups?.some((sg) => sg.id === folder)) return;
    setFocusCase(request.weakest ? null : request.caseName); // just this case — your selection untouched
    weak.stop();
    setGroup(request.group);
    setActiveSubgroupId(folder);
    setCases(folder ? getSubgroupCases(request.group, folder) : loadAlgGroup(request.group));
    if (request.weakest) return setWeakestAsked(request.group);
    setVariantOverride(request.variantId ? { caseName: request.caseName, variantId: request.variantId } : null);
    drill.clear();
    setJumpToCaseName(request.caseName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const currentCase = selectedCases[caseIdx] ?? null;
  const overridden =
    currentCase && variantOverride?.caseName === currentCase.name ? currentCase.algList.find((v) => v.id === variantOverride.variantId) : undefined;
  const variant = currentCase ? (overridden ?? getDefaultVariant(currentCase)) : undefined;
  const displayConfig = resolveDisplayConfig(groupMeta, activeSubgroup?.displayConfig, currentCase?.displayConfigOverride);

  // An edge-orientation set (EO4A): its edges as the edge view chosen under the cube has them — worked out for the algorithm drilled.
  const setEdges = edgesOfSet(group);
  const orbits = resolveStickeringProps(displayConfig.stickering).stickeringMaskOrbits;
  // (A named stickering has no mask to redraw: no choice then.)
  const edgeView = useEdgeView(orbits ? setEdges?.view : undefined, setEdges?.kind);
  const orientationMask = useMemo(() => {
    return setEdges && edgeView && variant && orbits ? setCaseMask(orbitMaskToCubecore(orbits), currentCase?.setup ?? null, variant.alg, setEdges, edgeView.view, !!edgeView.whole) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setEdges, edgeView?.view, edgeView?.whole, variant?.alg, currentCase?.setup, JSON.stringify(displayConfig.stickering)]);

  /** The algorithm's own tokens, exactly as written — fed to the view one at a time as each completes (see the animation effect below), never the raw decomposed hardware sub-moves. */
  const algTokens = useMemo(() => (variant ? variant.alg.trim().split(/\s+/).filter(Boolean) : []), [variant?.id, variant?.alg]);
  /**
   * How many tokens at the START of algTokens are pure whole-cube rotations
   * (a regrip instruction, e.g. a leading "y'") — these must never reach
   * view.addMove. The case-loading effect below already excludes them from
   * the SETUP (via buildCaseSetupAlg), so setup ∘ (everything actually
   * animated) must cancel to identity; animating a leading rotation the
   * setup no longer accounts for broke exactly that cancellation (verified
   * live: Advanced F2L 3's "y' U2 (R' F R F') (R' U' R)" ended visibly
   * scrambled instead of solved). Indices are otherwise untouched — they
   * still align with liveProgress.completedIndices below, which matches
   * against the FULL (unstripped) target.
   */
  const leadingRotationCount = useMemo(() => algTokens.length - stripLeadingRotations(algTokens).length, [algTokens]);
  /** The turns drawn on the view since the case was set up (pictureTurns). */
  const turnsDrawnRef = useRef<string[]>([]);

  // The drill (hooks/useCaseDrill): arm the case — its algorithm as the
  // target, the cube shown in the case's scrambled state — whenever the case
  // (or its variant) changes or the drill goes round the same case again
  // (drillRound); record each completed attempt and advance.
  //
  // The setup is always the case's own canonical one, matching the case card,
  // never rotated by accumulated drift: that drift belongs only in the
  // target's orientation (recognising un-regripped moves); rotating the setup
  // too misaligned the mask overlay (trainerMasks.ts assumes a canonical setup).
  /** Weak cases: when the case was shown, null when it was known before (the same one again, or picked by name). */
  const shownAtRef = useRef<number | null>(null);
  const armedNameRef = useRef<string | null>(null);
  /** Cases whose moves were asked for: shown until an attempt at them is done, which then doesn't pass — a reset or another case in between doesn't take it back. */
  const [hintedCases, setHintedCases] = useState<ReadonlySet<string>>(new Set());
  const hinted = !!currentCase && hintedCases.has(currentCase.name);
  const hint = () => {
    // Done: its moves are shown anyway, and the next attempt is another one.
    if (currentCase && state.phase !== "done") setHintedCases((names) => new Set(names).add(currentCase.name));
  };
  // ─── the case set up on the cube itself ("Set up on cube") ───

  const [setupPrefs, setSetupPrefs] = useState(readCaseSetupPrefs);
  const changeSetupPrefs = (next: typeof setupPrefs) => {
    setSetupPrefs(next);
    saveCaseSetupPrefs(next);
  };
  /** The list, when its cases can be set up on a cube. */
  const setupList = useMemo(() => setupListOf(group, activeSubgroupId), [group, activeSubgroupId]);
  const { connected } = useSmartCube();
  const onCube = setupPrefs.on && !!setupList && connected;
  /** A 2x2's list: no hold to ask for, no colour down to choose (logic/caseSetup). */
  const pocketSetup = !!setupList && isPocketList(setupList);
  const setupMethod = group === "cmll" ? "Roux" : "CFOP";
  const bottomColour = useMemo(
    () => (setupList && setupPrefs.on ? (setupPrefs.bottom[setupMethod] ?? defaultBottom(setupMethod)) : "U"),
    [setupList, setupPrefs, setupMethod],
  );
  const setupFrame = pocketSetup ? IDENTITY_FRAME : frameForBottom(bottomColour);
  const setupMask = useMemo(
    () => (setupList && !pocketSetup ? buildMask(trainerById(setupList.set)!.mask("solved", setupList.slot ? [setupList.slot] : []), setupFrame) : null),
    [setupList, pocketSetup, setupFrame],
  );
  /** The last attempt on the cube; kept while the next case is set up. */
  const [cubeResult, setCubeResult] = useState<{ caseName: string; executionMs: number; recognitionMs: number; variantName: string | null; other: boolean } | null>(null);
  useEffect(() => setCubeResult(null), [group, activeSubgroupId, onCube]);
  const caseSetup = useCaseSetup({
    active: onCube,
    offConfig: TRAINING_CONFIG,
    armKey: `${group}|${activeSubgroupId}|${currentCase?.name}|${variant?.id}|${variant?.alg}|${drillRound}|${bottomColour}`,
    arm: () => {
      if (!currentCase || !setupList) return null;
      shownAtRef.current = currentCase.name === armedNameRef.current || currentCase.name === knownRef.current ? null : 0;
      if (knownRef.current !== currentCase.name) knownRef.current = null; // else kept until it's on the cube
      return { list: setupList, case_: currentCase, frame: setupFrame };
    },
    onCorrected: () => {
      shownAtRef.current = null; // recognition not measured
    },
    view,
  });
  // Seen once it's on the cube — not while it's being set up (a Reset then doesn't make it known).
  useEffect(() => {
    // (Past "ready" too: the last setup move and the first of the solve can come at once.)
    if (!onCube || !currentCase || state.phase === "setup" || state.phase === "idle") return;
    armedNameRef.current = currentCase.name;
    knownRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCube, state.phase]);
  // Held as told there, whatever the last algorithm on the screen left.
  useEffect(() => {
    if (onCube) heldStraight();
  }, [onCube]);
  const ways = useMemo(() => (onCube && caseSetup.setup && variant ? waysToDo(caseSetup.setup, variant.alg) : []), [onCube, caseSetup.setup, variant?.alg]);

  /** The case's other algorithms' ways: worked out once the moves leave the drilled one's. */
  const otherWays = useMemo(() => {
    let found: Followed[] | null = null;
    const setup = caseSetup.setup;
    return () => (found ??= setup && currentCase && variant ? waysOf(setup, currentCase.algList.filter((v) => v.id !== variant.id).map((v) => v.alg)) : []);
  }, [caseSetup.setup, currentCase?.algList, variant?.id]);

  /** An attempt on the cube: whichever of the case's algorithms it was gets the time; none of them: not recorded, nor counted for the weak cases. */
  const completeOnCube = (done: typeof state) => {
    if (!currentCase || !variant || !caseSetup.setup) return;
    const { used: usedIndex, executionMs, recognitionMs, lookedMs, hadErrors, kept } = attemptOnCube(
      { setup: caseSetup.setup, algs: currentCase.algList.map((v) => v.alg), drilled: currentCase.algList.indexOf(variant), pocket: pocketSetup, moveLog: done.moveLog, endTime: done.endTime!, readyTime: done.readyTime },
      { weakOn, shownAt: shownAtRef.current, hinted },
    );
    const used = usedIndex === null ? null : currentCase.algList[usedIndex];
    if (used) caseList(group, activeSubgroupId).recordAttempt(currentCase.name, used.id, { ...kept, source: "training", onCube: algorithmMark(group, used.alg), cube: activeCubeId(), at: Date.now() });
    // Your own way says nothing about knowing the algorithm: neither a pass nor a miss.
    if (weakOn && used) {
      weak.record(currentCase, { executionMs, recognitionMs, hadErrors, hinted }, used.id);
      if (hinted) setHintedCases((names) => new Set([...names].filter((name) => name !== currentCase.name)));
    }
    setCubeResult({ caseName: currentCase.name, executionMs, recognitionMs: lookedMs ?? 0, variantName: used?.name ?? null, other: !!used && used.id !== variant.id });
    reload();
  };

  const drill = useCaseDrill({
    view,
    armKey: `${variant?.id}|${variant?.alg}|${drillRound}|${onCube}`,
    // The view is driven by completed tokens (the effect below), not raw moves.
    mirrorMoves: false,
    arm: () => {
      if (onCube) {
        drill.clear(); // moves held before don't belong to a drill long after
        return null; // set up by useCaseSetup
      }
      if (!variant) return null;
      if (trackingEnabledRef.current && leftHeldRef.current) holdOn(leftHeldRef.current);
      leftHeldRef.current = null;
      turnsDrawnRef.current = [];
      const known = currentCase?.name === armedNameRef.current || currentCase?.name === knownRef.current;
      shownAtRef.current = known ? null : performance.now();
      armedNameRef.current = currentCase?.name ?? null;
      knownRef.current = null;
      return {
        alg: variant.alg,
        orientation: trackingEnabledRef.current ? accumulatedOrientationRef.current : undefined,
        setup: currentCase?.setup ?? setupFor(puzzle, buildCaseSetupAlg(variant.alg)),
      };
    },
    onComplete: ({ state: done }) => {
      if (onCube) return completeOnCube(done);
      if (!currentCase || !variant) return;
      const finalProgress = done.target ? sequenceProgress(done.targetNotation, done.target, done.moveLog.map((m) => m.move)) : null;
      const { executionMs, recognitionMs, hadErrors, kept } = attemptOnScreen(currentCase.algList.indexOf(variant), finalProgress?.hadErrors ?? false, done.startTime!, done.endTime!, { weakOn, shownAt: shownAtRef.current, hinted });
      caseList(group, activeSubgroupId).recordAttempt(currentCase.name, variant.id, { ...kept, source: "training", cube: activeCubeId(), at: Date.now() });
      if (weakOn) {
        weak.record(currentCase, { executionMs, recognitionMs, hadErrors, hinted });
        if (hinted) setHintedCases((names) => new Set([...names].filter((name) => name !== currentCase.name)));
      }
      reload();

      // Carry the completed algorithm's own net frame shift forward, for the
      // next case's target orientation — from variant.alg's text, never the
      // raw moveLog (wrong-move detours cancel with their corrections, so a
      // completed attempt's net effect is always variant.alg's).
      if (trackingEnabledRef.current) {
        holdOn(finalOrientationAfterAlg(variant.alg, accumulatedOrientationRef.current));
      }
    },
    // Short, not zero: the final move's animation finishes before the view
    // resets for the next case; moves made meanwhile are held, not lost.
    advanceAfterMs: 350,
    onAdvance: () => {
      advance();
    },
  });

  // The last case gone in the middle of an attempt (deselected, hidden, deleted): the attempt goes with it. A finished one stays on the timer.
  const abandoned = !currentCase && state.phase !== "done" && state.phase !== "idle";
  useEffect(() => {
    if (!abandoned) return;
    drill.clear();
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abandoned]);

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      // While a case's window is open, moves belong to IT (an algorithm's window on
      // "Try" runs its own listener/session) — feeding them into the drill
      // underneath would advance/record the background case unnoticed.
      // (tryWindowIsOpen: the window may have opened since this page last drew.)
      if (caseWindow || tryWindowIsOpen() || !currentCase) {
        if (caseWindow || tryWindowIsOpen()) missedMovesRef.current = true;
        return;
      }
      if (onCube) caseSetup.onMove(move, timestamp);
      else drill.onMove(move, timestamp);
    },
  });
  // Turned while the window was open: the case is set up again from where the cube is now.
  const missedMovesRef = useRef(false);
  useEffect(() => {
    if (caseWindow || !missedMovesRef.current) return;
    missedMovesRef.current = false;
    // (Not set up on the cube: the case from its start too — an attempt that was running under the window isn't one to time.)
    if (currentCase) resetAttempt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseWindow]);

  // On the cube the result leaves out the AUF: shown so once it's done.
  const time = onCube && state.phase === "done" && cubeResult ? timerTime(0, cubeResult.executionMs, false) : timerTime(state.startTime, state.endTime, state.phase === "active");

  const progress = selectCurrentProgress(state);
  const moveCount = selectMoveCount(state);
  const targetTokens = variant ? variant.alg.trim().split(/\s+/).filter(Boolean) : [];

  // Drive the VISUAL cube by completed LOGICAL TOKENS, never by forwarding
  // raw hardware moves directly (as the onMove handler used to). Two
  // reasons, both confirmed by direct kpuzzle verification:
  //  1. The physical smart cube reports M/E/S as their DECOMPOSED
  //     outer-face sub-moves (e.g. M' fires R' then L — see moveParser's
  //     SLICE_CONFIG) — animating those literally moves the WRONG pieces
  //     (a real R/L turn, not a slice turn) and never touches centers.
  //  2. An earlier fix animated the raw sub-moves AND separately inserted
  //     a compensating rotation once each token completed — this looked
  //     right for a single isolated token, but the recognition fix (that
  //     the SAME token's compensating rotation was already needed for)
  //     means EVERY SUBSEQUENT token's raw hardware letter is ALSO already
  //     computed relative to the shifted frame (see algToPhysicalMoves) —
  //     so applying that shifted letter on top of an ALREADY explicitly
  //     rotated view double-counts the shift, corrupting the display more
  //     with every slice/wide token (verified live: a fully, correctly
  //     recognized "2 Top 2 Bot" left the cube visibly NOT solved).
  // Feeding the algorithm's own token text directly sidesteps both: it's
  // exactly what kpuzzle's own move definitions do (verified — trivially
  // correct, no decomposition/recomposition involved), so it can't diverge
  // from the target's own true effect no matter how many tokens chain.
  // Applies UNCONDITIONALLY (not gated by the Centers toggle) — this is a
  // general animation-correctness fix, not cross-case orientation tracking.
  //
  // Deliberately NOT keyed on `progress` above: selectCurrentProgress only
  // returns non-null during "setup"/"active" (see sessionSelectors.ts) —
  // the render where the FINAL move completes the algorithm is exactly the
  // render where phase flips to "done", at which point progress is ALREADY
  // null. That render never re-fires this effect with the final token
  // included, so the last move's animation was silently dropped every
  // time — recompute progress directly from moveLog here, unaffected by
  // that phase gate (state.target/state.moveLog stay valid through "done").
  const liveProgress = useMemo(
    () => (state.target ? sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move)) : null),
    [state.targetNotation, state.target, state.moveLog]
  );
  // The picture is where the cube is: the written moves done so far, then a slip — and each taken back when it is undone.
  // (Only of the algorithm on the screen: at a change of case the attempt held is still the last one's.)
  const shownProgress = liveProgress && state.targetNotation === variant?.alg ? liveProgress : null;
  const underWay = !onCube && state.phase === "active" && shownProgress && !shownProgress.complete ? shownProgress : null;
  useEffect(() => {
    if (underWay && state.target) leftHeldRef.current = leftHeld(algTokens, underWay, { ...state.target.frame.face });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [underWay]);
  // The case is always pictured from its own start, blocks down: the cube in the hands may have its centres turned by the algorithms before (of the attempt on the screen: as it was at its start).
  const cubeHeldFrom = shownProgress && state.target ? state.target.frame : trackingEnabled ? orientationToFrame(accumulatedOrientation) : IDENTITY_FRAME;
  const cubeHeldAs = useMemo(() => ({ cube: cubeHeldFrom, picture: IDENTITY_FRAME }), [cubeHeldFrom]);
  const wantedTurns = shownProgress ? pictureTurns(shownProgress, algTokens, leadingRotationCount) : [];
  useEffect(() => {
    if (!liveProgress || onCube) return; // on the cube the view mirrors its moves
    for (const turn of pictureChange(turnsDrawnRef.current, wantedTurns)) view.addMove(turn);
    turnsDrawnRef.current = wantedTurns;
    // (And once after each new target: the picture was set up anew, whatever was wanted before.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedTurns.join(" "), state.target]);

  const timerState = timerStateOf(state.phase);

  /** Goes through the weak cases from here on (or back to your selection: null). */
  const drillWeak = (names: string[] | null) => {
    setShowHidden(false);
    setShowPlayback(false); // it would show the first case's moves
    setHintedCases(new Set());
    reset(); // with no case to arm, nothing else ends an attempt under way
    setFocusCase(null);
    setVariantOverride(null);
    drill.clear();
    armedNameRef.current = null;
    const first = nextCase(orders.weak, names ?? [], null, []);
    roundRef.current = first.round;
    setCaseIdx(Math.max(0, names?.indexOf(first.name ?? "") ?? 0));
    setDrillRound((r) => r + 1);
  };
  const toggleWeakest = (on: boolean) => {
    learn.stop();
    if (on) drillWeak(weakest.start());
    else {
      weakest.stop();
      drillWeak(null);
    }
  };
  const toggleLearn = (on: boolean) => {
    weakest.stop();
    if (on) drillWeak(learn.start());
    else {
      learn.stop();
      drillWeak(null);
    }
  };
  useEffect(() => {
    if (weakestAsked === null || weakestAsked !== group) return;
    setWeakestAsked(null);
    toggleWeakest(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weakestAsked, group]);
  // Left open past midnight: another day's cases (never in the middle of an attempt).
  const renewRef = useRef(() => {});
  renewRef.current = () => {
    if (state.phase !== "active" && !caseWindow && weak.isStale()) drillWeak(weak.start());
  };
  useEffect(() => {
    if (!weakOn) return;
    const renew = () => renewRef.current();
    const every = setInterval(renew, 60_000);
    document.addEventListener("visibilitychange", renew);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", renew);
    };
  }, [weakOn]);

  // Asked from memory: the name and the moves only once it's done, or on request.
  const asking = weakOn && !hinted && state.phase !== "done";
  const goal = currentCase ? (weak.ratings.get(currentCase.name)?.goal ?? null) : null;

  // On the cube: the moves to set it up, then the algorithm (from memory: nothing until it's done or asked for).
  const settingUp = onCube && (state.phase === "setup" || state.phase === "idle");
  const caseMoves = useMemo(
    // Not a last U turn that came along with the move that did it.
    () => (state.phase === "active" ? state.moveLog : state.phase === "done" ? state.moveLog.filter((m) => m.timestamp <= (state.endTime ?? Infinity)) : NO_MOVES),
    [state.phase, state.moveLog, state.endTime],
  );
  const way = useMemo(
    () => (onCube && !settingUp && !asking ? wayFollowed(ways, caseMoves.map((m) => m.move), otherWays) : null),
    [onCube, settingUp, asking, ways, otherWays, caseMoves],
  );
  const setupTokens = state.phase === "setup" ? state.targetNotation.trim().split(/\s+/).filter(Boolean) : [];
  const colourName = (face: Face) => BOTTOM_COLOURS.find(([f]) => f === face)![1].toLowerCase();
  const cubeResultText = cubeResult
    ? `${weakOn ? "" : `${cubeResult.caseName}: `}${fmtMs(cubeResult.executionMs)} s, recognised in ${fmtMs(cubeResult.recognitionMs)} s${cubeResult.variantName === null ? " · none of its algorithms, not counted" : cubeResult.other ? ` · with ${cubeResult.variantName}` : ""}`
    : null;
  const cubeHint =
    state.phase === "done"
      ? cubeResultText
      : state.phase === "ready"
        ? "Recognise the case and solve it"
        : state.phase === "active"
          ? null
          : pocketSetup
            ? `${cubeResultText ? `${cubeResultText} — next: do` : "Do"} the moves above without turning the cube over, then turn it so the ${isTwistedLayerSet(group) ? "layer with the twisted corner" : isLastSlotSet(group) ? "layer with one corner missing" : "finished side"} is down${isAngleSet(group) ? " and the case is as pictured" : ""}`
            : `${cubeResultText ? `${cubeResultText} — next: hold` : "Hold"} ${colourName(setupFrame.face.D)} down, ${colourName(setupFrame.face.F)} in front, and do the moves above`;

  const hintText = weakOn && !currentCase
    ? learnOn ? "Nothing left to learn here" : "That's it for today"
    : !currentCase
    ? "Select cases below to begin practicing"
    : onCube
    ? cubeHint
    : state.phase === "setup"
      ? "Make a move to start"
      : state.phase === "done"
        ? `${moveCount} moves`
        : null;

  const setupControls = (
    <>
      {setupList && !pocketSetup && setupPrefs.on && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Colour down">
          {BOTTOM_COLOURS.map(([face, name, colour]) => (
            <button
              key={face}
              onClick={() => changeSetupPrefs({ ...setupPrefs, bottom: { ...setupPrefs.bottom, [setupMethod]: face } })}
              title={`${name} down`}
              aria-label={`${name} down`}
              aria-pressed={bottomColour === face}
              className={`icon-hit ${bottomColour === face ? "" : "opacity-50 hover:opacity-100"} transition-opacity`}
            >
              <span className={`size-4 rounded border ${bottomColour === face ? "border-white/80 scale-110" : "border-white/10"}`} style={{ background: colour }} />
            </button>
          ))}
        </div>
      )}
      {setupList && (
        <button
          onClick={() => changeSetupPrefs({ ...setupPrefs, on: !setupPrefs.on })}
          aria-pressed={setupPrefs.on}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-colors ${
            setupPrefs.on ? "text-emerald-300 bg-emerald-500/10" : "text-gray-500 hover:text-gray-200 hover:bg-white/[0.04]"
          } ${setupPrefs.on && !connected ? "opacity-60" : ""}`}
          title={`Moves that set the case up on your cube before each attempt; it ends when the step is done on the cube, with any algorithm${connected ? "" : " — connect a smart cube to use it"}`}
        >
          <Box size={12} /> Set up on cube
        </button>
      )}
    </>
  );
  const orientationOptions = onCube ? undefined : (
    <>
      <SwitchRow label="Centers" hint="Follow the cube's turns as a whole (Roux M/E/S) and show the next case turned to match" on={trackingEnabled} onToggle={toggleTracking} />
      {trackingEnabled && <ActionRow icon={<RotateCcw size={14} />} label="My cube is held straight again" onClick={resyncOrientation} />}
    </>
  );
  const bar = (
    <GroupBar
      title="Algorithms"
      activeId={group}
      onSelect={selectGroup}
      managementEnabled
      right={setupControls}
      options={orientationOptions}
      subgroups={activeSubgroup ? { items: groupMeta?.subgroups ?? [], activeId: activeSubgroupId ?? "", onOpen: openSubgroup, onBack: backToFolders } : undefined}
    />
  );

  if (isSubgroupHome) {
    return (
      <>
        {bar}
        <SubgroupGrid
          groupId={group}
          groupDisplayConfig={resolveDisplayConfig(groupMeta)}
          subgroups={groupMeta?.subgroups ?? []}
          onOpen={openSubgroup}
          onChange={reload}
        />
      </>
    );
  }

  return (
    <>
      <TrainerPanel
        header={bar}
        moves={!onCube ? targetTokens : settingUp ? setupTokens : way ? way.notation.split(/\s+/) : []}
        progress={onCube && way ? sequenceProgress(way.notation, way.target, caseMoves.map((m) => m.move)) : progress}
      tracking={onCube && !settingUp ? (way ? { ...way, moves: caseMoves } : null) : selectTracking(state)}
      sequenceKind={settingUp ? "scramble" : "alg"}
        showMaskToggle={!settingUp}
        maskMoves={settingUp ? false : weakOn ? !hinted && !(onCube && state.phase === "done") : maskMoves}
        onToggleMask={weakOn ? hint : toggleMaskMoves}
        noArrows={onCube ? !settingUp : weakOn && !hinted}
        loadingText={
          !currentCase
            ? weakOn
              ? learnOn ? "Nothing left to learn here" : "No weak cases left for today"
              : "No case selected"
            : onCube
              ? (caseSetup.error ?? (settingUp ? "Working out the moves…" : asking ? "The case is on your cube" : ways.length || pocketSetup ? "Your own way — it ends when the step is done" : "This algorithm doesn't solve the case"))
              : undefined
        }
        loadingSpinner={onCube && currentCase ? settingUp && !caseSetup.error : !weakOn}
        sequenceTop={
          focusCase ? (
            <div className="mb-2 px-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Only {focusCase} — this case alone</p>
              <button
                onClick={() => {
                  setFocusCase(null);
                  setVariantOverride(null);
                  setCaseIdx(0);
                  drill.clear();
                }}
                className="text-[11px] font-semibold text-gray-400 hover:text-white transition-colors"
                title="Back to the cases you selected (your selection was left as it was)"
              >
                Back to my selection →
              </button>
            </div>
          ) : undefined
        }
        sequenceBottom={
          currentCase && variant && isAlgorithmSet(group) && !(weakOn && !hinted) ? (
            <AlsoWrittenAs
              key={`${currentCase.name}|${variant.id}`}
              className="mt-2 px-1"
              variants={alsoWrittenAs(group, currentCase, variant)}
              onPick={(v) => {
                writeDefaultAs(group, activeSubgroupId, currentCase.name, v.id);
                setVariantOverride(null);
                reload();
              }}
            />
          ) : undefined
        }
        completeText="Algorithm complete!"
        centerTop={
          currentCase ? (
            <div className="flex flex-col items-center gap-1 text-center">
              <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{asking ? "Which case?" : currentCase.name}</h2>
              {weakOn ? (
                <>
                  <p className="text-xs text-gray-500 tabular-nums">
                    {learnOn ? "From memory, without a slip: three in a row and it's off the list" : goal ? `Goal ${fmtMs(goalMs(goal, true))}` : "No goal yet: from memory, without a slip"}
                    <span className="lg:hidden"> · {selectedCases.length} left{learnOn ? "" : " today"}</span>
                  </p>
                  <WeakLastAttempt last={weak.last} />
                </>
              ) : (
                <>
                  <p className="text-xs text-gray-500">{currentCase.category}</p>
                  <p className="text-[11px] text-gray-700 tabular-nums font-mono">
                    {order === "random" ? `${selectedCases.length} cases` : `${caseIdx + 1} / ${selectedCases.length}`}
                  </p>
                </>
              )}
            </div>
          ) : weakOn ? (
            <WeakLastAttempt last={weak.last} />
          ) : null
        }
        time={time}
        timerState={timerState}
        hintText={hintText}
        controls={
          currentCase && variant ? (
            <div className="flex items-center gap-2">
              <button
                onClick={resetAttempt}
                className="btn-secondary text-xs"
                title="Restart this case from the beginning"
              >
                <RotateCcw size={13} /> Reset
              </button>
              {weakOn && !hinted ? (
                <button onClick={hint} className="btn-secondary text-xs" title="Show the case and its moves — this attempt then doesn't count as known">
                  <Lightbulb size={13} /> Show moves
                </button>
              ) : (
                <button onClick={() => setShowPlayback(true)} className="btn-secondary text-xs" title="Watch this algorithm performed move by move">
                  <Video size={13} /> Show me how
                </button>
              )}
            </div>
          ) : undefined
        }
        // (Not while the screen follows the cube's turns as a whole: its R is then no longer the cube's own.)
        caseOnScreen={!onCube && !trackingEnabled}
        cubeRef={cubeRef}
        visualization={onCube ? "3D" : displayConfig.cubeVisualization}
        cubeMask={onCube ? setupMask : orientationMask}
        edgeView={onCube ? null : edgeView}
        cubeOrientation={onCube ? setupFrame : undefined}
        // (Set up on the cube, it is held as the setup left it: nothing to turn before.)
        arrowsHeld={onCube ? undefined : shownProgress?.held}
        cubeHeldAs={onCube ? null : cubeHeldAs}
        cubeRegrip={onCube ? undefined : pictureRotations(algTokens, shownProgress)}
        {...resolveStickeringProps(displayConfig.stickering)}
        hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
        hintFaceletsElevation={viewPrefs.hintElevation}
        backView={viewPrefs.backView}
        flatCubeRef={flatCubeRef}
        showFlatView={viewPrefs.flatView}
        viewPrefs={viewPrefs}
        cubeOverlay={
          weakOn && !currentCase ? (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <CheckCircle2 size={28} className="text-emerald-400" />
              <span className="text-sm font-medium text-gray-300">{learnOn ? "Nothing left to learn here" : "That's it for today"}</span>
              {weak.hasMore && (
                <button onClick={() => drillWeak(weak.more())} className="btn-secondary text-xs">
                  Keep practising the weakest
                </button>
              )}
              <button onClick={() => (learnOn ? toggleLearn(false) : toggleWeakest(false))} className="text-[11px] font-semibold text-gray-400 hover:text-white transition-colors">
                Back to my selection →
              </button>
            </div>
          ) : !currentCase ? (
            <div className="flex flex-col items-center gap-2 px-6 text-center">
              <ListChecks size={20} className="text-gray-500" />
              <span className="text-sm font-medium text-gray-400">Select cases below to begin practicing</span>
            </div>
          ) : undefined
        }
        cameraLatitude={displayConfig.cameraLatitude}
        cameraLongitude={displayConfig.cameraLongitude}
        cubeSetupAlg=""
        timesMs={attemptsForSource(variant?.times ?? [], "training").map((t) => t.time * 1000)}
        statsLabel={currentCase ? (asking ? "Times — this case" : `Times — ${currentCase.name}`) : "Statistics"}
        leftAside={
          weakOn && selectedCases.length > 0 ? (
            <WeakCasesList
              cases={selectedCases}
              ratings={weak.ratings}
              reviews={weak.reviews}
              toLearn={learnOn}
              groupDisplayConfig={resolveDisplayConfig(groupMeta, activeSubgroup?.displayConfig)}
              onPick={practiceNow}
            />
          ) : undefined
        }
        showAo12={false}
        layout="side"
        bottom={
          <AlgorithmListView
            group={group}
            cases={listedCases}
            hiddenCount={hiddenCount}
            showingHidden={showHidden}
            onToggleHidden={() => setShowHidden((v) => !v)}
            displayConfigOverride={activeSubgroup?.displayConfig}
            onStatusChange={(caseName, variantId, status) => {
              caseList(group, activeSubgroupId).setLearningStatus(caseName, variantId, status);
              reload();
            }}
            onSelectedChange={(caseName, selected) => {
              caseList(group, activeSubgroupId).setSelected(caseName, selected);
              reload();
            }}
            onSelectAll={(selected, caseNames) => {
              caseList(group, activeSubgroupId).setSelectedBatch(selected, caseNames);
              reload();
            }}
            onEdit={(case_) => {
              if (weakOn && case_.name === currentCase?.name) hint(); // its moves are in there
              setEditingCase(case_);
            }}
            onPractice={(case_) => practiceNow(case_.name)}
            used={usedAlgorithms}
            onOpenUsed={(case_) => {
              if (weakOn && case_.name === currentCase?.name) hint(); // its moves are in there
              setOpenUsed(case_.name);
            }}
            onAddCase={builtInList ? undefined : () => setShowCaseAdd(true)}
            weakest={weakOn ? weak.names : null}
            onWeakest={toggleWeakest}
            learning={learnOn}
            toLearn={toLearnCases}
            onToLearn={toggleLearn}
            order={order}
            onOrder={(o) => {
              roundRef.current = [];
              setOrder(orderKind, o);
            }}
          />
        }
      />
      {builtInList && pocketSetSource(group) && <p className="px-4 pb-3 text-xs text-gray-500">Algorithms: {pocketSetSource(group)}</p>}

      {openUsed !== null && isAlgorithmSet(group) && (
        <CaseAlgorithmsModal
          kind={group}
          name={openUsed}
          subgroup={activeSubgroupId ?? undefined}
          onClose={() => setOpenUsed(null)}
          onDefaultChange={(changed) => {
            if (changed) setVariantOverride((o) => (o?.caseName === openUsed ? null : o)); // the new one is drilled from now on
            reload();
          }}
        />
      )}

      <WeakFinishedNotice last={weakOn ? weak.last : null} />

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

      {showCaseAdd && (
        <CaseAddModal
          groupId={group}
          existingCategories={Array.from(new Set(cases.map((c) => c.category)))}
          onSave={(newCase) => {
            const added = caseList(group, activeSubgroupId).add(newCase);
            if (!added) return;
            reload();
            setShowCaseAdd(false);
            setEditingCase(newCase);
          }}
          onClose={() => setShowCaseAdd(false)}
        />
      )}

      {editingCase &&
        (() => {
          const editIdx = listedCases.findIndex((c) => c.name === editingCase.name);
          return (
            <CaseEdit
              // Remount on navigation — CaseEdit's draft state is seeded once
              // from case_, so a prev/next jump must start a fresh draft.
              key={editingCase.name}
              case_={editingCase}
              group={group}
              groupDisplayConfig={resolveDisplayConfig(groupMeta, activeSubgroup?.displayConfig)}
              onSave={(updated) => {
                caseList(group, activeSubgroupId).update(updated);
                setEditingCase(null);
                reload();
              }}
              onClose={() => setEditingCase(null)}
              toLearn={{ on: editingCase.name in toLearnCases, set: (on) => setToLearn(group, activeSubgroupId, editingCase.name, on) }}
              onAutoSave={(updated) => {
                caseList(group, activeSubgroupId).update(updated);
                reload();
              }}
              onDelete={() => {
                caseList(group, activeSubgroupId).remove(editingCase.name);
                if (!builtInList) weakest.forget(editingCase.name); // a built-in one is only hidden
                setEditingCase(null);
                reload();
              }}
              onShow={() => {
                caseList(group, activeSubgroupId).setHidden(editingCase.name, false);
                setEditingCase(null);
                reload();
              }}
              position={editIdx >= 0 ? { index: editIdx, total: listedCases.length } : undefined}
              onPrev={editIdx > 0 ? () => setEditingCase(listedCases[editIdx - 1]) : undefined}
              onNext={editIdx >= 0 && editIdx < listedCases.length - 1 ? () => setEditingCase(listedCases[editIdx + 1]) : undefined}
            />
          );
        })()}
    </>
  );
}
