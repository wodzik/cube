/**
 * A case drill on the cube itself: plan the moves that set the cube to the
 * case (from wherever it is), follow them, and stop the attempt when the step
 * is done on the cube — whichever algorithm did it (logic/caseSetup).
 *
 * The session runs as in the Steps trainers: setup (the moves shown) → ready
 * (the case is on the cube) → active → done. The page keeps recording and
 * going to the next case (its useCaseDrill sees the attempt completed).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { type State, formatAlg, statesEqual } from "@wodzik/cubecore/core";
import { type CaseSetup, type SetupList, doneAfter, isPocketList, planCaseSetup, pocketSetupSolver } from "../logic/caseSetup";
import { sequenceProgress } from "../logic/cubecoreSequence";
import { heldMoves } from "../logic/frameView";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { useSession } from "../state/sessionContext";
import type { AlgorithmCase } from "../types/algorithm";
import type { SessionConfig } from "../types/session";
import type { Frame } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "./useSmartCube";

const ON_CUBE_CONFIG: SessionConfig = {
  mode: "solve",
  startMethod: ["cube-move"],
  stopMethod: ["stage-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

const solverOf = (list: SetupList) => (isPocketList(list) ? pocketSetupSolver : cubecoreSolver());

/** Off the shown moves for this long: new ones, from where the cube is. */
const REPLAN_MS = 700;
/** Tries to plan while the cube keeps moving. */
const TRIES = 50;

export interface CaseSetupOptions {
  /** Drill on the cube; false: this hook does nothing. */
  active: boolean;
  /** The session's config while not active. */
  offConfig: SessionConfig;
  /** Changes whenever a case must be set up (another case, or the same again). */
  armKey: string;
  /** The case to set up now; null when there's none. */
  arm: () => { list: SetupList; case_: AlgorithmCase; frame: Frame } | null;
  /** The cube's state was corrected with the case already on it: the same case is set up again, seen or not (the state was wrong) — no telling. */
  onCorrected: () => void;
  view: { reset: () => void; setState: (state: State) => void; addMove: (move: string) => void };
}

export interface CaseSetupHandle {
  /** The case set up (or being set up); null while it's planned. */
  setup: CaseSetup | null;
  error: string | null;
  /** The cube's moves: hand every one to this while active. */
  onMove: (move: string, timestamp: number) => void;
}

export function useCaseSetup(options: CaseSetupOptions): CaseSetupHandle {
  const { state, submitCubeMove, setTarget, confirmManualSetup, signalStop, configure, reset } = useSession();
  const cube = useSmartCubeConnection();
  const cubeRef = useRef(cube);
  cubeRef.current = cube;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const [setup, setSetup] = useState<CaseSetup | null>(null);
  const setupRef = useRef(setup);
  const [error, setError] = useState<string | null>(null);
  /** The latest plan; an older one still being made is dropped. */
  const planRef = useRef(0);
  const shownRef = useRef<State | null>(null);
  const { active, armKey } = options;
  /** Bumped to set the case up afresh (the cube's state changed before there was a setup). */
  const [again, setAgain] = useState(0);

  const keep = (s: CaseSetup | null) => {
    setupRef.current = s;
    setSetup(s);
  };

  const now = () => cubeRef.current?.session?.state ?? null;

  /** The moves to `to` from where the cube is. `unless`: not when they aren't fewer than this many. */
  const followTo = useCallback(async (to: CaseSetup, plan: number, unless = Infinity) => {
    for (let i = 0; i < TRIES; i++) {
      const from = now();
      if (!from) return;
      const path = await solverOf(to.list).solveBetween(from, to.caseState);
      if (planRef.current !== plan) return;
      if (unless !== Infinity && phaseRef.current !== "setup") return; // found the way meanwhile
      const current = now();
      if (!current || !path) break;
      if (!statesEqual(current, from)) continue; // turned meanwhile
      if (path.length >= unless) return;
      keep(to);
      reset();
      setTarget(formatAlg(heldMoves(path, to.frame)), to.frame.face);
      shownRef.current = current;
      optionsRef.current.view.reset();
      optionsRef.current.view.setState(current);
      if (!path.length) confirmManualSetup(); // it's there already
      return;
    }
    if (planRef.current === plan && unless === Infinity) setError("Couldn't work out the moves — hold the cube still and press Reset");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const followRef = useRef(followTo);
  followRef.current = followTo;

  // The session's mode follows (declared before the arming: that one starts from the right mode).
  const configuredRef = useRef(false);
  useEffect(() => {
    if (configuredRef.current === active) return;
    configuredRef.current = active;
    configure(active ? ON_CUBE_CONFIG : optionsRef.current.offConfig);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Set up a case.
  useEffect(() => {
    const plan = ++planRef.current;
    keep(null);
    setError(null);
    if (!active) return;
    const { arm, view } = optionsRef.current;
    const c = arm();
    if (c || phaseRef.current !== "done") reset(); // nothing more to do: the last result stays
    const from = now();
    if (from) {
      view.reset();
      view.setState(from);
    }
    if (!c || !from) return;
    void (async () => {
      try {
        const planned = await planCaseSetup(c.list, c.case_, c.frame, from, solverOf(c.list));
        if (planRef.current !== plan) return;
        if (planned) await followRef.current(planned, plan);
        else setError("Can't set this case up — if the cube shown isn't yours, solve it and press Cube options → Mark as solved");
      } catch (err) {
        if (planRef.current === plan) setError(err instanceof Error ? err.message : "Couldn't set the case up");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, armKey, again]);
  useEffect(
    () => () => {
      planRef.current++;
    },
    [],
  );

  // The start moved back (a move from before the target was set, replayed): the view with it.
  const targetStart = state.target?.start;
  useEffect(() => {
    if (!active || !targetStart || !shownRef.current || statesEqual(targetStart, shownRef.current)) return;
    shownRef.current = targetStart;
    optionsRef.current.view.setState(targetStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetStart]);

  // "Mark as solved" (or a state the cube reports): the same case, from there.
  const resyncs = cube?.resyncs ?? 0;
  const firstResync = useRef(resyncs);
  useEffect(() => {
    if (resyncs === firstResync.current) return;
    firstResync.current = resyncs;
    if (!active || phaseRef.current === "done") return;
    if (!setupRef.current) return setAgain((n) => n + 1); // still being planned, or it couldn't be
    if (phaseRef.current !== "setup") optionsRef.current.onCorrected();
    void followRef.current(setupRef.current, ++planRef.current).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resyncs]);

  // Off the shown moves and stopped: new ones from here, when that's shorter than going back.
  const moveCount = state.moveLog.length;
  useEffect(() => {
    if (!active || state.phase !== "setup" || !moveCount || !state.target || !setupRef.current) return;
    const p = sequenceProgress(state.targetNotation, state.target, state.moveLog.map((m) => m.move));
    if (!p?.undo.length) return;
    const to = setupRef.current;
    const back = p.undo.length + p.total - p.done;
    let plan: number | null = null;
    const timer = setTimeout(() => {
      plan = ++planRef.current;
      void followRef.current(to, plan, back).catch(() => undefined);
    }, REPLAN_MS);
    return () => {
      clearTimeout(timer);
      if (plan !== null && planRef.current === plan) planRef.current++; // turned meanwhile: `back` no longer holds
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state.phase, moveCount]);

  // Done on the cube?
  useEffect(() => {
    const s = setupRef.current;
    if (!active || !s || state.phase !== "active") return;
    const n = doneAfter(s, state.moveLog.map((m) => m.move));
    if (n !== null) signalStop("stage-solved", state.moveLog[n - 1].timestamp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state.phase, moveCount]);

  const onMove = useCallback(
    (move: string, timestamp: number) => {
      submitCubeMove(move, timestamp);
      optionsRef.current.view.addMove(move);
    },
    [submitCubeMove],
  );

  return { setup, error, onMove };
}
