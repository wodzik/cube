/**
 * TrainersPage — the skill trainers (cross, XCross, pairs, F2L slots, Roux
 * blocks / CMLL / EOLR / LSE, ZZ EOLine / EOCross / blocks) on cubecore.
 *
 * Thin controller over the shared session reducer + TrainerPanel, like
 * SolvePage:
 *
 * 1. A case comes from cubecore's solver worker with a KNOWN exact optimal
 *    length (stageScramble), or at random for the level-less drills (F2L
 *    slots, CMLL). The scramble goes FROM THE CUBE'S CURRENT STATE — the
 *    app-wide SmartCubeSession's, so it's right whatever happened on other
 *    pages — to the case: no need to solve the cube between attempts.
 *    "Case" mode skips the scramble: the case is on the screen and the
 *    moves you make are played onto it.
 * 2. The attempt starts with the first move after the scramble and stops
 *    the moment the practised step is done (the solver's distance hits 0;
 *    F2L / CMLL checked locally) — not when the whole cube is.
 * 3. Verdict: moves vs the optimum, which moves didn't bring you closer
 *    (distance after each), every optimal solution; hint / solution on
 *    demand from wherever you are; retry any past case.
 *
 * Colours: the colour you build on goes down (white for CFOP / ZZ, yellow
 * for Roux by default); the cube is shown and the solutions lettered as
 * you hold it. Scrambles stay physical moves (white up, green front).
 */

import { blocksHomeFrame, edgeViewMask, lseEdges } from "../logic/edgeView";
import { CaseHold, type HeldAs, uprightHold } from "../logic/caseHold";
import { calibrateAs, isCalibrated, onCalibrated } from "../services/gyroOrientation";
import { useGyro } from "../hooks/useGyro";
import { useEdgeView } from "../hooks/useEdgeView";
import { timerStateOf, timerTime } from "../logic/timerState";
import { activeCubeId, cubeLabel } from "../services/cubeRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Lightbulb, Repeat2, RotateCcw, Trash2, TrendingUp, RefreshCw } from "lucide-react";
import {
  type Frame,
  type Move,
  type State,
  FRAMES,
  applyMoves,
  buildMask,
  decodeState,
  encodeState,
  formatAlg,
  parseAlg,
  solvedState,
  statesEqual,
  isSolved,
  unreframe,
  invert,
  toFaceTurns,
  view as viewOf,
} from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { CMLL_CASES, cmllCaseState, recognizeCmll } from "@wodzik/cubecore/roux";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { SessionProvider, useSession } from "../state/sessionContext";
import type { TrainerCaseRequest, TrainerRequest } from "../services/trainerNav";
import { selectCurrentProgress, selectMoveCount, selectSolveTimeMs, selectTracking } from "../state/sessionSelectors";
import { collapseIdenticalMoves, collapseToStm } from "../logic/moveReduction";
import {
  BOTTOM_COLOURS,
  DEFAULT_BOTTOM,
  type Family,
  POCKET_TRAINERS,
  SLOTS,
  TRAINERS,
  type TrainerDef,
  doneLocally,
  f2lKeep,
  familiesOf,
  frameForBottom,
  llCase,
  trainerById,
} from "../logic/trainerCatalog";
import { type Quaternion, frameQuaternion, heldAlg } from "../logic/frameView";
import { type F2LSolutions, f2lSolutions, type HintLine, type PairsToSolve, hintLine, keepTables, pairsOf, isDone, nextTurn } from "../logic/pairSolutions";
import { pairSolver } from "../services/pairSolver";
import { PairSolutions } from "../components/PairSolutions";
import { LADDER_THRESHOLD, LADDER_WINDOW, type TrainerCase, drawCase, earnsLevelUp, judgeAttempt, solutionsFrom as solutionsOf } from "../logic/trainerSession";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { getTrainerAttempts, saveTrainerAttempt, deleteTrainerAttempt } from "../services/trainerStore";
import { formatTimeMs } from "../logic/statistics";
import { useSmartCube } from "../hooks/useSmartCube";
import { usePuzzle } from "../hooks/usePuzzle";
import { useIsPhone } from "../hooks/usePhoneSolve";
import { readTurningHand } from "../hooks/useTurningHand";
import { VERDICT_BADGE, stepVerdict } from "../logic/stepVerdict";
import { StepResult, StepSession } from "../components/StepResult";
import { TimerDisplay } from "../components/TimerDisplay";
import type { Puzzle } from "../logic/puzzle";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { TrainerPanel } from "../components/TrainerPanel";
import { BottomColourRow } from "../components/BottomColourRow";
import { ActionRow, PageOptions, SwitchRow } from "../components/OptionRows";
import { PageBar } from "../components/PageBar";
import { PillCaption, Pills, Tabs, pillClass } from "../components/Tabs";
import { SolveControls } from "../components/SolveControls";
import { TrainerSummary } from "../components/TrainerSummary";
import { AlgCaseVisualisation } from "../components/AlgCaseVisualisation";
import type { CrossMoveAnalysis } from "../components/TrainerSummary";
import type { SessionConfig } from "../types/session";
import type { TrainerAttempt, TrainerType } from "../types/trainer";
import type { Face } from "@wodzik/cubecore/core";

const STORAGE_KEY = "nact_trainers";
/** The 2x2 has its own trainers, so its own choice of one. */
const STORAGE_KEY_2X2 = "nact_trainers_2x2";
const storageKeyOf = (puzzle: Puzzle) => (puzzle === "2x2" ? STORAGE_KEY_2X2 : STORAGE_KEY);
/** A gyroscope reading at least this old is from before the turn being reported. */
const BEFORE_TURN_MS = 350;
const LADDER_STORAGE_KEY = "nact_trainer_ladder";
const OPTIMAL_SOLUTIONS_SHOWN = 8;

const TRAINER_CONFIG: SessionConfig = {
  mode: "solve",
  startMethod: ["cube-move"],
  stopMethod: ["stage-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

// ─── settings (persisted) ───

interface Settings {
  type: TrainerType;
  lastByFamily: Record<Family, TrainerType>;
  variants: Partial<Record<TrainerType, string>>;
  levels: Partial<Record<TrainerType, number>>;
  slots: F2LSlot[];
  bottom: Record<Family, Face>;
  virtual: boolean;
  /** The cube put out of sight while the step is turned (it's back for the next case). */
  hideCube: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  type: "cross",
  lastByFamily: { cross: "cross", f2l: "f2l", ll: "oll", roux: "fb", zz: "eoline", "2x2": "2x2-layer" },
  variants: {},
  levels: {},
  slots: ["FR"],
  bottom: { ...DEFAULT_BOTTOM },
  virtual: false,
  hideCube: false,
};

/** The puzzle's trainers, and the one a visit starts on. */
const trainersOf = (puzzle: Puzzle): readonly TrainerDef[] => (puzzle === "2x2" ? POCKET_TRAINERS : TRAINERS);
const firstType = (puzzle: Puzzle): TrainerType => (puzzle === "2x2" ? "2x2-layer" : "cross");

function readSettings(puzzle: Puzzle): Settings {
  const defaults = { ...DEFAULT_SETTINGS, type: firstType(puzzle) };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKeyOf(puzzle)) ?? "null") as Partial<Settings> | null;
    const s = { ...defaults, ...raw, bottom: { ...DEFAULT_BOTTOM, ...raw?.bottom }, lastByFamily: { ...DEFAULT_SETTINGS.lastByFamily, ...raw?.lastByFamily } };
    if (!trainersOf(puzzle).some((t) => t.id === s.type)) s.type = firstType(puzzle);
    if (!s.slots.length) s.slots = ["FR"];
    return s;
  } catch {
    return defaults;
  }
}

const variantOf = (def: TrainerDef, s: Settings) => {
  const v = s.variants[def.id];
  return def.variants && v && def.variants.options.some(([o]) => o === v) ? v : (def.variants?.default ?? "");
};
const levelOf = (def: TrainerDef, s: Settings) => {
  if (!def.levels) return null;
  const l = s.levels[def.id] ?? def.levels.default;
  return Math.min(def.levels.max, Math.max(def.levels.min, l));
};
const slotLabel = (slots: readonly string[]) => slots.join("+");

/** "Insert the FR pair", "…the FR+FL pairs". */
function goalText(def: TrainerDef, variant: string, slots: readonly string[], bottom?: Face): string {
  // A 2x2 step: "Make the white layer!", "Make a layer!".
  if (def.pocket) return def.goal.replace("{v}", variant === "any" ? "a" : `the ${(BOTTOM_COLOURS.find(([f]) => f === bottom)?.[1] ?? "").toLowerCase()}`);
  const v = def.id === "f2l" ? `${slotLabel(slots)} ${slots.length > 1 ? "pairs" : "pair"}` : variant;
  return def.goal.replace("{v}", v);
}

// ─── the attempt in play ───

/** The case being trained (logic/trainerSession). */
type Attempt = TrainerCase;

interface Summary {
  attempt: TrainerAttempt;
  analysis: CrossMoveAnalysis[];
  optimalSolutions: string[];
  /** F2L: the case, for its ways through (worked out when asked for). */
  pairs?: PairsToSolve;
}

export default function TrainersPage({ request }: { request?: TrainerRequest | null }) {
  return (
    <SessionProvider config={TRAINER_CONFIG}>
      <TrainersInner request={request ?? null} />
    </SessionProvider>
  );
}

const choiceOf = (s: Settings, d: TrainerDef): Pick<Settings, "type" | "lastByFamily"> => ({ type: d.id, lastByFamily: { ...s.lastByFamily, [d.family]: d.id } });

function TrainersInner({ request }: { request: TrainerRequest | null }) {
  const { state, submitCubeMove, setTarget, confirmManualSetup, signalStop } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const puzzle = usePuzzle();
  const trainers = trainersOf(puzzle);
  /** A trainer of this puzzle: a link to the other puzzle's (held from before the puzzle changed) is not followed. */
  const ownTrainer = useCallback((id: string) => trainers.find((t) => t.id === id), [trainers]);
  const storageKey = storageKeyOf(puzzle);

  const [settings, setSettingsState] = useState<Settings>(() => {
    const s = readSettings(puzzle);
    // Opened on a trainer: from the first render, or a case of the last one would be drawn first.
    const d = request && !request.caseState ? trainersOf(puzzle).find((t) => t.id === request.type) : undefined;
    return d ? { ...s, ...choiceOf(s, d) } : s;
  });
  const setSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // not persisted
      }
      return next;
    });
  }, [storageKey]);
  const def = trainers.find((t) => t.id === settings.type) ?? trainers[0];
  const family = def.family;
  const variant = variantOf(def, settings);
  const level = levelOf(def, settings);
  const bottom = settings.bottom[family];

  const [current, setCurrent] = useState<Attempt | null>(null);
  // Dev only: the case on the screen (encoded) — lets tests check which case a link opened.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __nactTrainerCase?: string | null }).__nactTrainerCase = current ? (encodeState(current.caseState) ?? null) : null;
  }, [current]);
  const currentRef = useRef(current);
  currentRef.current = current;
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<TrainerAttempt[]>(() => getTrainerAttempts());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [revealed, setRevealed] = useState<string[] | null>(null);
  const [revealedPairs, setRevealedPairs] = useState<F2LSolutions | null>(null);
  const [isRevealLoading, setIsRevealLoading] = useState(false);
  const [ladderEnabled, setLadderEnabled] = useState(() => localStorage.getItem(LADDER_STORAGE_KEY) === "true");
  const [info, setInfo] = useState<string | null>(null);
  const hintUsedRef = useRef(false);
  const viewPrefs = useCaseViewPrefs(family === "f2l", "trainer");
  const { backStickers, flatView } = viewPrefs;

  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const moveCounterRef = useRef(0);
  const generationSeqRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // ─── moves ───

  // A case on the screen with its blocks at the sides: held blocks down, as the cube in the hands is, whatever the centres of either (logic/caseHold).
  const holdRef = useRef<CaseHold | null>(null);
  const [heldAs, setHeldAs] = useState<HeldAs | null>(null);
  const turnedAtRef = useRef(0);
  const seenHoldRef = useRef<() => void>(() => undefined);

  const handleMove = useCallback(
    (reported: string, timestamp: number) => {
      moveCounterRef.current++;
      seenHoldRef.current();
      turnedAtRef.current = performance.now();
      const move = holdRef.current?.turn(reported) ?? reported;
      submitCubeMove(move, timestamp);
      // Case mode: the view shows the CASE — fiddling between attempts must not distort it.
      if (currentRef.current?.virtual && (phaseRef.current === "done" || phaseRef.current === "idle")) return;
      view.addMove(move);
    },
    [submitCubeMove, view]
  );
  const cube = useSmartCube({ onMove: handleMove });
  const sessionRef = useRef(cube.session);
  sessionRef.current = cube.session;

  // The gyroscope, before a case's first turn: how the cube is really held (turned between two cases, say). By a
  // reading from a moment ago — an M turns the cube's core, with the gyroscope in it, before its turns are reported.
  const session = cube.session;
  const { gyro } = useGyro();
  const readingsRef = useRef<{ at: number; q: Quaternion }[]>([]);
  useEffect(() => {
    readingsRef.current = [];
    if (!session) return;
    return session.on("orientation", (q) => {
      const at = performance.now();
      const kept = readingsRef.current;
      kept.push({ at, q });
      while (kept.length > 1 && kept[1].at <= at - BEFORE_TURN_MS) kept.shift();
    });
  }, [session]);
  useEffect(
    () =>
      onCalibrated(() => {
        readingsRef.current = [];
        if (holdRef.current?.unseen()) setHeldAs(holdRef.current.start);
      }),
    [],
  );
  seenHoldRef.current = () => {
    const hold = holdRef.current;
    // (Turned off: "Reset gyro" then knows no view to go by, and its readings aren't trusted.)
    if (!hold || !gyro || !session || !isCalibrated(session)) return;
    const before = performance.now() - BEFORE_TURN_MS;
    const reading = readingsRef.current.filter((r) => r.at <= before).at(-1);
    // (Not one from before the last turn: that may have been an M.)
    if (reading && reading.at > turnedAtRef.current + BEFORE_TURN_MS / 2 && hold.seen(uprightHold(reading.q, hold.frame))) setHeldAs(hold.start);
  };
  useEffect(() => {
    if (!current?.virtual || !current.def.blocksAtSides) return;
    const settled = setTimeout(() => seenHoldRef.current(), 2 * BEFORE_TURN_MS);
    return () => clearTimeout(settled);
  }, [current]);

  // ─── generating a case ───

  const setTargetRef = useRef(setTarget);
  setTargetRef.current = setTarget;
  const confirmRef = useRef(confirmManualSetup);
  confirmRef.current = confirmManualSetup;

  const startNextAttempt = useCallback(async (retry?: { caseState: State; attempt: TrainerAttempt }) => {
    const seq = ++generationSeqRef.current;
    const s = settingsRef.current;
    const d = ownTrainer(retry ? retry.attempt.type : s.type) ?? trainers[0];
    const fam = d.family;
    const v = retry ? (retry.attempt.slot ?? variantOf(d, s)) : variantOf(d, s);
    const slots = retry ? ((retry.attempt.slots as F2LSlot[] | undefined) ?? s.slots) : s.slots;
    const lvl = retry ? (retry.attempt.targetLength || null) : levelOf(d, s);
    const frame = retry && retry.attempt.frameId !== undefined ? FRAMES[retry.attempt.frameId] : frameForBottom(s.bottom[fam]);
    const virtual = s.virtual;
    setIsGenerating(true);
    setGenError(null);
    try {
      const solver = cubecoreSolver();
      for (let tries = 0; tries < 3; tries++) {
        const from = virtual ? solvedState() : (sessionRef.current?.state ?? solvedState());
        const movesAtStart = moveCounterRef.current;
        const attempt = await drawCase(
          { def: d, variant: v, slots, level: lvl, frame, virtual, retry: retry && { caseState: retry.caseState, caseName: retry.attempt.caseName } },
          from,
          solver,
        );
        if (generationSeqRef.current !== seq) return;
        // The scramble is only good from the state it was made for: the cube moved meanwhile → again.
        if (!virtual && moveCounterRef.current !== movesAtStart) continue;
        if (!virtual && sessionRef.current && !statesEqual(sessionRef.current.state, from)) continue;
        if (!virtual || !d.blocksAtSides) holdRef.current = null;
        else if (holdRef.current?.frame !== frame) holdRef.current = new CaseHold(frame);
        setHeldAs(holdRef.current?.begin(attempt.caseState) ?? null);
        setCurrent(attempt);
        setHint(null);
        setRevealed(null);
        setRevealedPairs(null);
        setNoWay(false);
        positionRef.current++;
        hintUsedRef.current = false;
        if (virtual) {
          view.setState(attempt.caseState);
          setTargetRef.current("");
          confirmRef.current();
        } else {
          setTargetRef.current(formatAlg(attempt.scramble));
        }
        return;
      }
      setGenError("Cube kept moving during generation — hold it still, then press refresh.");
    } catch (err) {
      if (generationSeqRef.current === seq) setGenError(err instanceof Error ? err.message : "Failed to generate a case");
    } finally {
      if (generationSeqRef.current === seq) setIsGenerating(false);
    }
  }, [view]);

  const regenerate = useCallback(() => {
    setSummary(null);
    void startNextAttempt();
  }, [startNextAttempt]);

  // Opened on one case (a solve's cross… — services/trainerNav): its trainer, level,
  // colour and mode, then that exact case as the first one.
  const pendingCase = useRef<{ caseState: State; attempt: TrainerAttempt } | null>(null);
  const pendingRequest = useRef<TrainerCaseRequest | null>(null);
  /** The practice choice the current case was started for. */
  const startedKey = useRef<string | null>(null);
  const [requestSeq, setRequestSeq] = useState(0);
  useEffect(() => {
    if (!request) return;
    const d = ownTrainer(request.type);
    if (!d) return;
    const s = settingsRef.current;
    const chosen = choiceOf(s, d);
    if (!request.caseState) return setSettings(chosen);
    setSettings({
      ...chosen,
      ...(request.level !== undefined ? { levels: { ...s.levels, [d.id]: request.level } } : {}),
      ...(request.variant !== undefined ? { variants: { ...s.variants, [d.id]: request.variant } } : {}),
      ...(request.slots ? { slots: request.slots as F2LSlot[] } : {}),
      bottom: { ...s.bottom, [d.family]: request.bottom },
      virtual: request.virtual,
    });
    pendingRequest.current = request;
    pendingCase.current = {
      caseState: request.caseState,
      attempt: {
        type: d.id,
        targetLength: request.level ?? 0,
        frameId: frameForBottom(request.bottom).id,
        slot: request.variant,
        slots: request.slots,
        caseName: request.caseName,
      } as TrainerAttempt,
    };
    setRequestSeq((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // First case, and a new one whenever what's practised changes (or a requested case).
  const choiceKey = `${def.id}|${variant}|${level}|${settings.slots.join()}|${bottom}|${settings.virtual}`;
  useEffect(() => {
    const pending = pendingCase.current;
    if (pending) {
      // Only once the requested settings are in force — else this render's (old) settings would
      // start it and the settings change right after would replace it with a random case.
      const s = settingsRef.current;
      const d = ownTrainer(pending.attempt.type);
      const req = pendingRequest.current;
      const applied = !!d && !!req && s.type === d.id && s.virtual === req.virtual && s.bottom[d.family] === req.bottom && (req.level === undefined || s.levels[d.id] === req.level);
      if (!applied) return;
      pendingCase.current = null;
      setSummary(null);
      setInfo(`This case from your solve${pending.attempt.caseName ? ` — ${pending.attempt.caseName}` : ""}${pending.attempt.targetLength ? ` — optimal ${pending.attempt.targetLength}` : ""}`);
      startedKey.current = choiceKey;
      void startNextAttempt(pending);
    } else if (startedKey.current !== choiceKey) {
      // A random case only when what's practised changed (not on a request's own re-render).
      startedKey.current = choiceKey;
      void startNextAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, requestSeq]);

  // The view follows the real cube from where the scramble starts (case mode: set with the case).
  const targetStart = state.target?.start;
  useEffect(() => {
    if (!currentRef.current?.virtual && targetStart) view.setState(targetStart);
  }, [targetStart, view]);

  // ─── done? ───

  const nowState = useCallback(
    (a: Attempt) => (state.phase === "active" || state.phase === "done" ? applyMoves(a.caseState, state.moveLog.map((m) => m.move).join(" ")) : a.caseState),
    [state.phase, state.moveLog]
  );

  useEffect(() => {
    const a = current;
    if (!a || state.phase !== "active" || !state.moveLog.length) return;
    const now = nowState(a);
    const last = state.moveLog[state.moveLog.length - 1].timestamp;
    const local = doneLocally(a.def, now, a.frame, a.variant, a.slots);
    if (local !== null) {
      if (local) signalStop("stage-solved", last);
      return;
    }
    const stage = a.def.stage(a.variant, a.slots);
    if (!stage) return;
    let cancelled = false;
    void cubecoreSolver()
      .stageDistance(stage, now, { frame: a.frame })
      .then((d) => {
        if (!cancelled && d === 0 && phaseRef.current === "active") signalStop("stage-solved", last);
      })
      .catch(() => undefined); // (no answer: the attempt ends by the cube's own check, or by hand)
    return () => {
      cancelled = true;
    };
  }, [current, state.phase, state.moveLog, nowState, signalStop]);

  // ─── hint / solution ───

  const solutionsFrom = useCallback((a: Attempt, from: State, limit: number) => solutionsOf(a, from, limit, cubecoreSolver()), []);

  // Which position a question was asked about: an answer that comes after a turn, or another case, is dropped.
  const positionRef = useRef(0);
  const [noWay, setNoWay] = useState(false);
  const hintLineRef = useRef<HintLine | null>(null);

  const requestHint = async () => {
    if (!current || isHintLoading) return;
    setIsHintLoading(true);
    const position = positionRef.current;
    try {
      const pairs = pairsOf(current, nowState(current), readTurningHand());
      // On the way the last hint came from: its next turn. Else a way from here.
      let first = pairs && hintLineRef.current ? nextTurn(hintLineRef.current, pairs) : null;
      if (pairs && !first) {
        const line = await hintLine(pairs, pairSolver());
        if (positionRef.current !== position) return;
        hintLineRef.current = line;
        first = line && nextTurn(line, pairs);
      } else if (!pairs) first = (await solutionsFrom(current, nowState(current), 1))[0]?.split(" ")[0] ?? null;
      if (positionRef.current !== position) return;
      setNoWay(!first && !(pairs && isDone(pairs)));
      if (first) {
        setHint(first);
        hintUsedRef.current = true;
      }
    } finally {
      setIsHintLoading(false);
    }
  };

  const revealRef = useRef(0);
  const requestReveal = async () => {
    if (!current || isRevealLoading) return;
    setIsRevealLoading(true);
    const reveal = ++revealRef.current;
    setRevealedPairs(null);
    setRevealed(null);
    setNoWay(false);
    const position = positionRef.current;
    try {
      const pairs = pairsOf(current, nowState(current), readTurningHand());
      if (pairs) {
        const found = await f2lSolutions(pairs, pairSolver(), (sofar) => {
          if (positionRef.current !== position) return false;
          if (sofar.together.length || sofar.fewest || sofar.pairByPair?.steps.length) {
            setRevealedPairs(sofar);
            hintUsedRef.current = true;
          }
          // The fewest moves of any face may still come: a wait of seconds, the first time.
          if (sofar.together.length && revealRef.current === reveal) setIsRevealLoading(false);
          return true;
        });
        if (positionRef.current === position) setNoWay(!found.together.length && !found.fewest && !found.pairByPair && !isDone(pairs));
        return;
      }
      const sols = await solutionsFrom(current, nowState(current), OPTIMAL_SOLUTIONS_SHOWN);
      if (positionRef.current !== position) return;
      setNoWay(sols.length === 0);
      if (sols.length) {
        setRevealed(sols);
        hintUsedRef.current = true;
      }
    } finally {
      // A newer press has its own.
      if (revealRef.current === reveal) setIsRevealLoading(false);
    }
  };

  /** The last case's ways through, when its Solutions are opened. */
  const lastPairs = summary?.pairs;
  // (The hand as it is when they're opened: it may have been changed since the case.)
  const findPairs = useCallback(() => f2lSolutions({ ...lastPairs!, hand: readTurningHand() }, pairSolver()), [lastPairs]);

  // A hint is for the state it was asked in — the next move makes it stale.
  const solveMoveCount = state.moveLog.length;
  useEffect(() => {
    setHint(null);
    setNoWay(false);
    positionRef.current++;
  }, [solveMoveCount]);

  // ─── the verdict ───

  const solveTimeMs = selectSolveTimeMs(state);

  // When the case was there to recognise: shown (Recognize) or scrambled (the last scramble move).
  const readyAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (state.phase !== "ready") return;
    readyAtRef.current = currentRef.current?.virtual ? performance.now() : (state.moveLog.at(-1)?.timestamp ?? performance.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);
  const recognitionMs = state.phase === "active" || state.phase === "done" ? (state.moveLog[0] && readyAtRef.current !== null ? Math.max(0, state.moveLog[0].timestamp - readyAtRef.current) : null) : null;
  const ladderRef = useRef(ladderEnabled);
  ladderRef.current = ladderEnabled;
  const notifiedRef = useRef(false);
  useEffect(() => {
    if (state.phase !== "done") {
      notifiedRef.current = false;
      return;
    }
    const a = current;
    if (notifiedRef.current || !a || solveTimeMs === null) return;
    notifiedRef.current = true;

    const facts = {
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      timeMs: solveTimeMs,
      moves: state.moveLog,
      hintUsed: hintUsedRef.current,
      recognitionMs: state.moveLog[0] && readyAtRef.current !== null ? Math.max(0, state.moveLog[0].timestamp - readyAtRef.current) : undefined,
      cube: activeCubeId(),
    };

    void (async () => {
      const pairs = pairsOf(a, a.caseState, readTurningHand());
      if (pairs) await keepTables(pairs, cubecoreSolver()).catch(() => undefined);
      const { attempt, analysis, optimalSolutions } = await judgeAttempt(a, facts, cubecoreSolver(), OPTIMAL_SOLUTIONS_SHOWN);
      saveTrainerAttempt(attempt);
      setAttempts(getTrainerAttempts());
      setSummary({ attempt, analysis, optimalSolutions, pairs: pairs ?? undefined });

      // Ladder: level up after LADDER_WINDOW attempts at this level ≥ LADDER_THRESHOLD optimal.
      const s = settingsRef.current;
      const d = a.def;
      if (ladderRef.current && d.levels && a.level !== null && d.id === s.type && a.level === levelOf(d, s) && earnsLevelUp(getTrainerAttempts(), d.id, a.level, d.levels.max, d.pocket ? a.variant : undefined)) {
        setInfo(`Level up! ≥${LADDER_THRESHOLD * 100}% optimal over ${LADDER_WINDOW} attempts — optimal ${a.level + 1}`);
        setSettings({ levels: { ...s.levels, [d.id]: a.level + 1 } });
        return; // the level change starts the next case
      }
      void startNextAttempt();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, solveTimeMs]);

  // The verdict (and a notice) stays until the next scramble — or, in case mode, the next attempt — begins.
  useEffect(() => {
    if (!summary && !info) return;
    // (Case mode passes through "setup" on its way to the next case, the last attempt's moves still in the log: only a turn counts there.)
    const started = (current?.virtual ? state.phase === "active" : state.phase === "setup") && state.moveLog.length > 0;
    if (started) {
      setSummary(null);
      setInfo(null);
    }
  }, [summary, info, state.phase, state.moveLog.length, current]);

  // ─── choices ───

  const changeType = (t: TrainerType) => setSettings({ type: t, lastByFamily: { ...settings.lastByFamily, [trainerById(t)!.family]: t } });
  const changeFamily = (f: Family) => f !== family && changeType(settings.lastByFamily[f]);
  const changeVariant = (v: string) => setSettings({ variants: { ...settings.variants, [def.id]: v } });
  const changeLevel = (n: number) => setSettings({ levels: { ...settings.levels, [def.id]: n } });
  const changeBottom = (f: Face) => setSettings({ bottom: { ...settings.bottom, [family]: f } });
  const toggleSlot = (s: F2LSlot) => {
    const next = settings.slots.includes(s) ? settings.slots.filter((x) => x !== s) : SLOTS.filter((x) => settings.slots.includes(x) || x === s);
    if (next.length) setSettings({ slots: next });
  };
  const toggleLadder = () => {
    setLadderEnabled(!ladderEnabled);
    localStorage.setItem(LADDER_STORAGE_KEY, String(!ladderEnabled));
  };
  // "Mark as solved" (by the cube button) or a state the cube reports: a scramble to the case is planned again.
  const resyncs = cube.resyncs;
  const firstResyncRef = useRef(resyncs);
  useEffect(() => {
    if (resyncs === firstResyncRef.current || currentRef.current?.virtual) return;
    if (phaseRef.current === "setup" || phaseRef.current === "ready" || phaseRef.current === "idle") {
      const a = currentRef.current;
      setSummary(null);
      // The same case, from where the cube is now.
      if (a) void startNextAttempt({ caseState: a.caseState, attempt: { type: a.def.id, slot: a.variant, slots: a.slots, targetLength: a.level ?? 0, frameId: a.frame.id } as TrainerAttempt });
      else void startNextAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resyncs]);
  const retryAttempt = (a: TrainerAttempt) => {
    const caseState = a.caseState ? decodeState(a.caseState) : null;
    if (!caseState) return;
    setSummary(null);
    setInfo(`Retrying the same ${trainerById(a.type)?.label ?? a.type} case${a.optimalLength ? ` (optimal ${a.optimalLength})` : ""}`);
    void startNextAttempt({ caseState, attempt: a });
  };

  // ─── stats ───

  const scopeAttempts = useMemo(() => {
    const set = [...settings.slots].sort().join(",");
    return attempts.filter(
      (a) =>
        a.type === def.id &&
        // Scramble and Recognize apart: their times don't compare.
        !!a.virtual === settings.virtual &&
        (!def.levels
          ? def.id !== "f2l" || ([...(a.slots ?? [])].sort().join(",") === set && (a.slot ?? "solved") === variant)
          : a.targetLength === level) &&
        // A 2x2 step in any colour is nearer than in one: apart too.
        (!def.pocket || (a.slot ?? "") === variant)
    );
  }, [attempts, def.id, def.levels, def.pocket, level, settings.slots, settings.virtual, variant]);
  const recognitions = scopeAttempts.flatMap((a) => (a.recognitionMs !== undefined ? [a.recognitionMs] : []));
  const avgRecognition = recognitions.length ? recognitions.reduce((x, y) => x + y, 0) / recognitions.length : null;
  const recognitionStat =
    avgRecognition !== null ? (
      <div>
        <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Avg recognition</p>
        <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{(avgRecognition / 1000).toFixed(2)} s</p>
      </div>
    ) : null;
  const optimalRate = scopeAttempts.length ? Math.round((scopeAttempts.filter((a) => a.overhead <= 0).length / scopeAttempts.length) * 100) : null;
  const avgOverhead = scopeAttempts.length ? scopeAttempts.reduce((sum, a) => sum + a.overhead, 0) / scopeAttempts.length : null;
  const avgMoves = scopeAttempts.length ? scopeAttempts.reduce((sum, a) => sum + a.moveCount, 0) / scopeAttempts.length : null;
  const bestMoves = scopeAttempts.length ? Math.min(...scopeAttempts.map((a) => a.moveCount)) : null;
  const recentAttempts = useMemo(() => [...scopeAttempts].reverse().slice(0, 30), [scopeAttempts]);

  // ─── view ───

  const shown = current ?? null;
  const shownDef = shown?.def ?? def;
  const frame = shown?.frame ?? frameForBottom(bottom);
  const edgeView = useEdgeView(shownDef.edges?.view, shownDef.edges?.kind);
  // The cube as the case has it now — once the case is on it (on the screen, or scrambled to): until then it is being scrambled, held as scrambles are.
  const caseOn = !!shown && (shown.virtual || state.phase === "ready" || state.phase === "active" || state.phase === "done");
  const cubeState = useMemo(() => (shown && caseOn ? nowState(shown) : null), [shown, caseOn, nowState]);
  // With the blocks at the sides the picture waits for them: an M reaches us as two face turns, and between the two
  // (or after a stray turn) the blocks aren't built — the cube is then shown as it last was with them.
  const settledRef = useRef<{ of: Attempt; state: State } | null>(null);
  const shownState = useMemo(() => {
    if (!shown || !cubeState || !shownDef.blocksAtSides) return cubeState;
    if (lseEdges(cubeState, frame)) settledRef.current = { of: shown, state: cubeState };
    return settledRef.current?.of === shown ? settledRef.current.state : cubeState;
  }, [shown, cubeState, shownDef, frame]);
  const heldFrame = useMemo(() => (shownDef.blocksAtSides && shownState ? blocksHomeFrame(shownState, frame) : frame), [shownDef, shownState, frame]);
  const mask = useMemo(() => {
    const base = buildMask(shownDef.mask(shown?.variant ?? variant, shown?.slots ?? settings.slots), frame);
    const edges = shownDef.edges;
    return edges && edgeView ? edgeViewMask(base, shownState ?? shown?.caseState ?? solvedState(), frame, edges.kind, edgeView.view, edges.sides, edgeView.whole) : base;
  }, [shownDef, shown, variant, settings.slots, frame, edgeView?.view, edgeView?.whole, shownState]);
  // Roux's blocks are built looking at the cube from below; its last six edges are solved looking at the top.
  const isRouxView = shownDef.family === "roux" && !shownDef.blocksAtSides;
  const families = familiesOf(puzzle);

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");
  const moveCount = selectMoveCount(state);
  const progress = selectCurrentProgress(state);
  const targetTokens = state.targetNotation.trim().split(/\s+/).filter(Boolean);
  const timerState = timerStateOf(state.phase);
  const hintText =
    state.phase === "setup"
      ? summary
        ? "Next scramble is ready — perform it when you are"
        : "Perform the scramble shown above"
      : state.phase === "ready"
        ? shown?.virtual
          ? "Recognise the case — your first move starts the clock"
          : "Make a move to start"
        : state.phase === "active"
          ? shown
            ? `${goalText(shown.def, shown.variant, shown.slots, shown.bottom)}${recognitionMs !== null ? ` · recognised in ${(recognitionMs / 1000).toFixed(2)} s` : ""}`
            : null
          : state.phase === "done"
            ? shown?.level
              ? `${moveCount} moves · optimal ${shown.level}`
              : `${moveCount} moves`
            : null;
  // (A step done stays in the solving view, its time on the timer, until its verdict is worked out.)
  // A phone (ADR 14): the cube is what's read — the case in Recognize, the turns once solving — with a small timer under it.
  const isPhone = useIsPhone();
  /** The step just done, in a strip above the cube until the next turn (the full verdict has no room on a phone). */
  const phoneResult = isPhone && summary && state.phase !== "active" ? summary : null;
  /** Hidden while turning (the option), unless shown for this attempt by a tap. */
  const [cubeShownFor, setCubeShownFor] = useState<TrainerCase | null>(null);
  const cubeHidden = settings.hideCube && state.phase === "active" && cubeShownFor !== current;
  const scopeTimes = useMemo(() => scopeAttempts.map((a) => a.timeMs), [scopeAttempts]);
  const phoneView = { phase: settings.virtual ? "case" : state.phase === "ready" || state.phase === "active" || (state.phase === "done" && !summary) ? "solving" : "mixing", show: "both" } as const;
  const loadingText = isGenerating
    ? "Generating a case… (the first one of a kind builds its tables)"
    : // (A phone has the mode's name in the bar and the cube right under it: the line would only push the cube down.)
      (genError ?? (shown?.virtual && !isPhone ? "Recognize — no scramble: the case is on the screen; recognise it and solve it from there" : undefined));
  const canHint = shown && (["cmll", "oll", "pll", "f2l"].includes(shown.def.id) || shown.def.stage(shown.variant, shown.slots) !== null || !!shown.def.pocket);

  return (
    <>
    <TrainerPanel
      phone={phoneView}
      header={
        <PageBar
          title="Steps"
          tabs={families.length > 1 ? <Tabs label="Part of the solve" items={families} value={family} onChange={changeFamily} /> : undefined}
          right={
            <>
              <div title="Scramble: the case scrambled on your cube. Recognize: the case on the screen — recognise it and solve it from there (the time to your first turn is measured).">
                <Tabs
                  label="How the case comes"
                  items={[
                    { id: "scramble", label: "Scramble" },
                    { id: "recognize", label: "Recognize" },
                  ]}
                  value={settings.virtual ? "recognize" : "scramble"}
                  onChange={(v) => setSettings({ virtual: v === "recognize" })}
                />
              </div>
              <PageOptions>
                <BottomColourRow label={def.pocket ? "Colour" : family === "roux" ? "Block's bottom colour" : "Colour down"} value={bottom} onChange={changeBottom} />
                <SwitchRow label="Hide the cube while turning" hint="From your first turn to the step done — the case is planned, then turned unseen; a tap shows it" on={settings.hideCube} onToggle={() => setSettings({ hideCube: !settings.hideCube })} />
                {def.blocksAtSides && settings.virtual && (
                  <ActionRow
                    icon={<RotateCcw size={14} />}
                    label="My cube is held straight again"
                    title="Hold it blocks down, its centres at home, then press: the next case starts from there, and the gyroscope with it"
                    onClick={() => {
                      holdRef.current = null;
                      if (session && isCalibrated(session)) calibrateAs(session, frameQuaternion(frame));
                      regenerate();
                    }}
                  />
                )}
                {def.levels && (
                  <SwitchRow
                    label="Ladder"
                    hint={`One move longer once ${LADDER_THRESHOLD * 100}% of your last ${LADDER_WINDOW} attempts at this length were optimal; it never goes down`}
                    on={ladderEnabled}
                    onToggle={toggleLadder}
                  />
                )}
              </PageOptions>
            </>
          }
        >
          <Pills
            label="Trainer"
            items={trainers.filter((t) => t.family === family).map((t) => ({
              id: t.id,
              label: t.label,
              icon: (
                <span className="w-5 h-5 rounded-md overflow-hidden shrink-0 bg-gray-950/40">
                  <TrainerIcon def={t} />
                </span>
              ),
            }))}
            value={def.id}
            onChange={changeType}
          />
          {def.id === "f2l" && (
            <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Slots">
              <PillCaption>Slots</PillCaption>
              {SLOTS.map((s) => (
                <button key={s} onClick={() => toggleSlot(s)} aria-pressed={settings.slots.includes(s)} title="Toggle this slot — selected slots get scrambled together" className={pillClass(settings.slots.includes(s))}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {def.variants && (
            <Pills caption label={def.variants.label} items={def.variants.options.map(([v, label]) => ({ id: v, label: <span className="capitalize">{label}</span> }))} value={variant} onChange={changeVariant} />
          )}
          {def.levels && (
            <Pills
              caption
              label="Optimal length"
              items={Array.from({ length: def.levels.max - def.levels.min + 1 }, (_, i) => i + def.levels!.min).map((n) => ({ id: n, label: <span className="tabular-nums">{n}</span> }))}
              value={level ?? def.levels.min}
              onChange={changeLevel}
            />
          )}
        </PageBar>
      }
      moves={targetTokens}
      progress={progress}
      tracking={selectTracking(state)}
      showRefresh
      onRefresh={regenerate}
      loading={isGenerating}
      loadingText={loadingText}
      reserveScramble={!settings.virtual}
      loadingSpinner={isGenerating}
      sequenceTop={
        phoneResult ? (
          <div className="mb-1.5">
            <StepResult
              key={phoneResult.attempt.id}
              attempt={phoneResult.attempt}
              analysis={phoneResult.analysis}
              optimalSolutions={phoneResult.optimalSolutions}
              onRetry={phoneResult.attempt.caseState ? () => retryAttempt(phoneResult.attempt) : undefined}
            />
            {info && <p className="mt-1 px-1 text-[10px] font-bold text-emerald-400 uppercase tracking-widest">{info}</p>}
          </div>
        ) : isPhone && (state.phase === "active" || state.phase === "done") ? (
          // The clock where the step's result will be: from the first turn, in its place.
          <div className="step-timer mb-1.5 pl-1 pr-11 flex">
            <TimerDisplay time={time} state={timerState} className="!min-w-0 !text-left text-3xl font-bold leading-none" />
          </div>
        ) : info || (summary && state.phase === "setup") ? (
          <div className="mb-1.5 px-1 flex items-center gap-3">
            {summary && state.phase === "setup" && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Next scramble</p>}
            {info && <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">{info}</p>}
          </div>
        ) : undefined
      }
      time={time}
      timerState={timerState}
      hintText={hintText}
      controls={
        <SolveControls
          mode="solve"
          isActive={state.phase === "active"}
          onDiscard={regenerate}
          onSaveAsDNF={regenerate}
          onResetCube={
            shown?.virtual
              ? () => {
                  view.setState(shown.caseState);
                  state.moveLog.forEach((m) => view.addMove(m.move));
                }
              : undefined
          }
          stopByCube
        />
      }
      centerBottom={
        (state.phase === "ready" || state.phase === "active") && canHint ? (
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-2">
              <button onClick={() => void requestHint()} disabled={isHintLoading} className="btn-secondary text-xs" title="Reveal the first move of an optimal solution from the current state (marks the attempt as hinted)">
                <Lightbulb size={13} /> {isHintLoading ? "Thinking…" : "Hint"}
              </button>
              <button onClick={() => void requestReveal()} disabled={isRevealLoading} className="btn-secondary text-xs" title="Reveal the optimal solution(s) from the current state (marks the attempt as hinted)">
                <Eye size={13} /> {isRevealLoading ? "Solving…" : "Solution"}
              </button>
              {hint && (
                <span className="text-sm font-mono font-bold text-amber-300">
                  Try: <span className="text-base">{hint}</span>
                </span>
              )}
            </div>
            {noWay && <p className="text-xs text-gray-400">No way found from here.{def.id === "f2l" ? " Try again with the cross solved." : def.id === "cmll" ? " Try again with both blocks solved." : def.id === "oll" || def.id === "pll" ? " Try again with the F2L solved." : ""}</p>}
            {revealedPairs && (
              <div className="w-full flex justify-center max-h-64 overflow-y-auto">
                <PairSolutions solutions={revealedPairs} />
              </div>
            )}
            {revealed && (
              <div className="flex flex-col items-center gap-1 max-h-32 overflow-y-auto">
                {revealed.map((sol) => (
                  <span key={sol} className="text-sm font-mono font-semibold text-amber-200 bg-white/[0.04] rounded-lg px-2.5 py-1">
                    {sol}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : undefined
      }
      caseOnScreen={shown?.virtual ?? settings.virtual}
      cubeRef={cubeRef}
      visualization="3D"
      cubeMask={mask}
      cubeHeldAs={heldAs}
      cubeOrientation={shownDef.pocket ? null : heldFrame}
      edgeView={edgeView}
      hintFacelets={backStickers ? "floating" : "none"}
      hintFaceletsElevation={viewPrefs.hintElevation}
      backView={viewPrefs.backView}
      flatCubeRef={flatCubeRef}
      showFlatView={flatView && !cubeHidden}
      viewPrefs={viewPrefs}
      cubeOverlay={
        isGenerating ? (
          <div className="flex flex-col items-center gap-2 px-6 text-center">
            <RefreshCw size={20} className="text-gray-500 animate-spin" />
            <span className="text-sm font-medium text-gray-400">{loadingText}</span>
          </div>
        ) : cubeHidden ? (
          <button onClick={() => setCubeShownFor(current)} className="size-full flex flex-col items-center justify-center gap-1 rounded-2xl bg-gray-950 text-sm text-gray-400" title="Show the cube for this attempt">
            <EyeOff size={22} />
            Cube hidden — tap to show
          </button>
        ) : undefined
      }
      cameraLatitude={isRouxView ? -25 : shownDef.pocket ? 30 : undefined}
      cameraLongitude={isRouxView ? -35 : shownDef.pocket ? 35 : undefined}
      timesMs={scopeTimes}
      statsLabel={
        def.id === "cmll"
          ? `CMLL · ${variant}`
          : def.id === "f2l"
            ? `F2L · ${slotLabel(settings.slots)}${variant === "free" ? " · other slots free" : ""}`
            : def.levels
              ? `${def.label}${def.pocket ? (variant === "any" ? " any colour" : "") : variant ? ` ${variant}` : ""} · optimal ${level}`
              : `${def.label} · ${variant}`
      }
      showAo12={false}
      layout="side"
      centerFooter={isPhone ? <StepSession timesMs={scopeTimes} extra={def.levels ? (optimalRate !== null ? ["optimal", `${optimalRate}%`] : null) : avgMoves !== null ? ["moves", avgMoves.toFixed(1)] : null} /> : undefined}
      statsAside={
        // (A phone has the step's result above the cube and the session's figures in a line under it — the optimal rate or the moves among them.)
        isPhone ? undefined : summary ? (
          <TrainerSummary
            key={summary.attempt.id}
            attempt={summary.attempt}
            analysis={summary.analysis}
            optimalSolutions={summary.optimalSolutions}
            findPairs={summary.pairs && findPairs}
            onRetry={summary.attempt.caseState ? () => retryAttempt(summary.attempt) : undefined}
          />
        ) : !def.levels && avgMoves !== null ? (
          <div className="panel p-5 h-full flex flex-col justify-center gap-4">
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Avg moves</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{avgMoves.toFixed(1)}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Fewest moves</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{bestMoves}</p>
            </div>
            {recognitionStat}
            <p className="text-[11px] text-gray-600">
              {scopeAttempts.length} {scopeAttempts.length === 1 ? "attempt" : "attempts"}
            </p>
          </div>
        ) : def.levels && optimalRate !== null ? (
          <div className="panel p-5 h-full flex flex-col justify-center gap-4">
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Optimal rate</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">{optimalRate}%</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Avg overhead</p>
              <p className="text-3xl font-mono tabular-nums font-bold text-white mt-1">+{(avgOverhead ?? 0).toFixed(2)}</p>
            </div>
            {recognitionStat}
            <p className="text-[11px] text-gray-600">
              {scopeAttempts.length} {scopeAttempts.length === 1 ? "attempt" : "attempts"} at optimal {level}
            </p>
          </div>
        ) : undefined
      }
      bottom={
        recentAttempts.length > 0 ? (
          <div className="flex flex-col">
            <div className="px-4 sm:px-6 pt-3 pb-1">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Recent attempts</span>
            </div>
            <div className="divide-y divide-gray-800/40">
              {recentAttempts.map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-4 sm:px-6 py-1.5 hover:bg-white/[0.03] transition-colors">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 w-24 sm:w-40 shrink-0 truncate">
                    {trainerById(a.type)?.label ?? a.type}
                    {trainerById(a.type)?.pocket
                      ? a.slot === "any"
                        ? " any colour"
                        : a.slot
                          ? ` ${(BOTTOM_COLOURS.find(([f]) => f === a.face)?.[1] ?? "").toLowerCase()}`
                          : ""
                      : a.slots
                        ? ` ${slotLabel(a.slots)}`
                        : a.slot
                          ? ` ${a.slot}`
                          : ""}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-white w-20 shrink-0">{formatTimeMs(a.timeMs)}</span>
                  <span className="text-xs font-mono tabular-nums text-gray-400 w-16 shrink-0">{a.optimalLength ? `${a.moveCount}/${a.optimalLength}` : `${a.moveCount} mv`}</span>
                  {a.optimalLength > 0 && (
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${VERDICT_BADGE[stepVerdict(a.overhead, a.optimalLength, a.type)]}`}>
                      {a.overhead <= 0 ? "optimal" : `+${a.overhead}`}
                    </span>
                  )}
                  {a.hintUsed && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 bg-sky-500/15 text-sky-300">hint</span>}
                  {a.caseName && <span className="text-[10px] font-semibold text-gray-300 shrink-0">{a.caseName}</span>}
                  {a.recognitionMs !== undefined && (
                    <span className="text-[10px] font-mono tabular-nums text-gray-500 shrink-0" title="Time to the first turn — recognition">
                      rec {(a.recognitionMs / 1000).toFixed(2)}
                    </span>
                  )}
                  {a.virtual && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 bg-white/[0.05] text-gray-400">case</span>}
                  <span className="text-xs text-gray-600 flex-1 truncate font-mono">{a.scramble}</span>
                  {cubeLabel(a.cube) && <span className="text-[10px] text-gray-500 shrink-0 max-w-32 truncate" title="Cube">{cubeLabel(a.cube)}</span>}
                  <span className="text-[10px] text-gray-700 shrink-0">{new Date(a.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  {a.caseState && (
                    <button onClick={() => retryAttempt(a)} className="shrink-0 p-1.5 text-gray-600 hover:text-gray-200 transition-colors" title="Practise this exact case again (a scramble to it from wherever the cube is)">
                      <Repeat2 size={13} />
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (confirmDeleteId === a.id) {
                        deleteTrainerAttempt(a.id);
                        setAttempts(getTrainerAttempts());
                        setConfirmDeleteId(null);
                      } else setConfirmDeleteId(a.id);
                    }}
                    className={`shrink-0 p-1.5 transition-colors ${confirmDeleteId === a.id ? "text-red-400" : "text-gray-600 hover:text-red-500"}`}
                    title={confirmDeleteId === a.id ? "Click again to delete" : "Delete attempt"}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : undefined
      }
    />
    </>
  );
}

/** A type tab's picture: the step's pieces in colour, seen from below (the cross / blocks are on the bottom). */
function TrainerIcon({ def }: { def: TrainerDef }) {
  const mask = useMemo(() => buildMask(def.mask(def.variants?.default ?? "", ["FR"])), [def]);
  const roux = def.family === "roux";
  return <AlgCaseVisualisation alg="" visualization="3D" cubeMask={mask} cameraLatitude={-25} cameraLongitude={roux ? -35 : 30} className="size-full" />;
}
