/**
 * VersusPage — two to four smart cubes, one scramble, who solves it first.
 *
 * Layout: the score card on top (names editable, how many players, Next
 * round / Reset score), then one column per player (four: two rows of two) — each with its scramble, a big timer
 * and status, and its cube live in 3D (with that cube's own look); the
 * cube's chip (name, battery, Mark as solved, disconnect) under it, or
 * Connect over the cube.
 *
 * A round: one random-state scramble; each cube gets the way from where it
 * is to that same scrambled state (the same text when both start solved),
 * followed on cubecore's <cube-scramble>. Both scrambled → 3-2-1 → both
 * timers start together; each stops the moment its cube is solved. The
 * first gets WINNER on their side and the point; the other still sees their
 * time. Nothing is saved — the score lives while the page is open.
 *
 * "Cases" instead of "Solve": no scramble — after the 3-2-1 one step case
 * appears on every player's screen (Steps' Recognize: a cross of a chosen
 * optimal length, one F2L slot with the others solved, an OLL, a PLL — from
 * the pool picked here). Each player's turns are played onto the case, the
 * physical cube's own state doesn't matter; the first whose step is done
 * wins. The time includes recognising the case.
 *
 * On a 2x2 (puzzle mode) the same, with 2x2 scrambles and, as Cases, a case
 * of CLL, EG-1, EG-2, LEG-1, TCLL, LS or Ortega PBL (logic/versusPocketCases); a cube of the
 * other puzzle can't join.
 *
 * Player 1 uses the app's connected cube (connect it here or anywhere);
 * players 2–4 connect their cubes for this page only. How many cubes can be
 * connected at once is up to the computer's Bluetooth (usually 5–7).
 */

import { PageBar } from "../components/PageBar";
import { Tabs } from "../components/Tabs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bluetooth, BluetoothConnected, CheckCheck, RefreshCw, RotateCcw, Trophy } from "lucide-react";
import "@wodzik/cubecore/element";
import type { CubePlayer, CubeScramble } from "@wodzik/cubecore/element";
import { type Move, type State, applyMoves, formatAlg, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, pocketWay } from "@wodzik/cubecore/solve";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { SimulatedCube, SmartCubeSession as SmartCubeSessionClass, type SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import { SKINS } from "@wodzik/cubecore/skin";
import { timerRuns } from "../services/timing";
import { openCubeSession, trackKnownCube, useSmartCube } from "../hooks/useSmartCube";
import { type SkinName, lookForCube, resolveSkin, useCubeLook } from "../hooks/useCubeLook";
import { useTurnArrows } from "../hooks/useTurnArrows";
import { listCubes, onCubesChange } from "../services/cubeRegistry";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { takeScramble } from "../services/scrambleQueue";
import { BOTTOM_COLOURS, SLOTS } from "../logic/trainerCatalog";
import { frameQuaternion } from "../logic/frameView";
import { CROSS_LEVELS, type VersusCase, type VersusPool, generateVersusCase, poolKinds, sanitizePool } from "../logic/versusCases";
import { VERSUS_POCKET_SETS, type PocketPool, type PocketSetId, generatePocketCase, sanitizePocketPool } from "../logic/versusPocketCases";
import { type Puzzle, cubeSizeOf, puzzleSolved, samePosition } from "../logic/puzzle";
import { PocketHold } from "../components/PocketHold";
import { usePuzzle } from "../hooks/usePuzzle";

const NAMES_KEY = "nact_versus_names";
const COUNT_KEY = "nact_versus_players";
const MODE_KEY = "nact_versus_mode";
const POOL_KEY = "nact_versus_cases";
// The game and the case pool on a 2x2 are its own (the players and their names are the same people).
const MODE_KEY_2X2 = "nact_versus_mode_2x2";
const POOL_KEY_2X2 = "nact_versus_cases_2x2";
const COUNTDOWN_MS = 3000;
const MAX_PLAYERS = 4;
// Players 1–4 (sky / orange / emerald / fuchsia) — CSS variables: darker shades in the light theme, for contrast.
const COLOURS = ["var(--player-1)", "var(--player-2)", "var(--player-3)", "var(--player-4)"] as const;
/** A player colour at `pct`% over transparent (a tint behind their text). */
const tint = (colour: string, pct: number) => `color-mix(in srgb, ${colour} ${pct}%, transparent)`;

type Phase = "idle" | "loading" | "scrambling" | "countdown" | "running" | "done";
/** Solve: a full scramble, solve the cube. Cases: a step case on the screen (Recognize). */
type Mode = "solve" | "cases";

interface Result {
  timeMs: number;
}

const fmt = (ms: number) => (ms / 1000).toFixed(2);

function readNames(): string[] {
  const names = Array.from({ length: MAX_PLAYERS }, (_, i) => `Player ${i + 1}`);
  try {
    const n = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "null") as string[] | null;
    if (Array.isArray(n)) n.slice(0, MAX_PLAYERS).forEach((v, i) => typeof v === "string" && v && (names[i] = v));
  } catch {
    // default
  }
  return names;
}

function readCount(): number {
  try {
    const n = Number(localStorage.getItem(COUNT_KEY));
    return n >= 2 && n <= MAX_PLAYERS ? n : 2;
  } catch {
    return 2;
  }
}

function readMode(key: string): Mode {
  try {
    return localStorage.getItem(key) === "cases" ? "cases" : "solve";
  } catch {
    return "solve";
  }
}

function readPool(): VersusPool {
  try {
    return sanitizePool(JSON.parse(localStorage.getItem(POOL_KEY) ?? "null") as Partial<VersusPool> | null);
  } catch {
    return sanitizePool(null);
  }
}

function readPocketPool(): PocketPool {
  try {
    return sanitizePocketPool(JSON.parse(localStorage.getItem(POOL_KEY_2X2) ?? "null") as Partial<PocketPool> | null);
  } catch {
    return sanitizePocketPool(null);
  }
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not kept
  }
}

const ORDINAL = ["1st", "2nd", "3rd", "4th"];

/** A cube this page connected (players 2–4); player 1 is the app's. */
interface Extra {
  session: SmartCubeSession;
  off: () => void;
}

export default function VersusPage() {
  const app = useSmartCube();
  // The page is on one puzzle (App remounts it on the other): every cube in a race is of it.
  const puzzle = usePuzzle();
  const pocket = puzzle === "2x2";
  const [count, setCountState] = useState(readCount);
  const [extras, setExtras] = useState<(Extra | null)[]>(() => Array(MAX_PLAYERS - 1).fill(null));
  const [connectError, setConnectError] = useState<string | null>(null);
  const sessions: (SmartCubeSession | null)[] = [app.session, ...extras.map((e) => e?.session ?? null)].slice(0, count);
  const players = Array.from({ length: count }, (_, i) => i);

  const [names, setNamesState] = useState<string[]>(readNames);
  const setName = (i: number, name: string) =>
    setNamesState((prev) => {
      const next = [...prev];
      next[i] = name;
      try {
        localStorage.setItem(NAMES_KEY, JSON.stringify(next));
      } catch {
        // not persisted
      }
      return next;
    });
  const [score, setScore] = useState<number[]>(() => Array(MAX_PLAYERS).fill(0));

  const modeKey = pocket ? MODE_KEY_2X2 : MODE_KEY;
  const [mode, setModeState] = useState<Mode>(() => readMode(modeKey));
  const [pool, setPoolState] = useState<VersusPool>(readPool);
  const [pocketPool, setPocketPoolState] = useState<PocketPool>(readPocketPool);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const poolRef = useRef(pool);
  poolRef.current = pool;
  const pocketPoolRef = useRef(pocketPool);
  pocketPoolRef.current = pocketPool;
  const setMode = (m: Mode) => {
    setModeState(m);
    keep(modeKey, m);
  };
  const setPocketPool = (p: PocketPool) => {
    if (!p.sets.length) return; // something always stays in the pool
    setPocketPoolState(p);
    keep(POOL_KEY_2X2, JSON.stringify(p));
  };
  const setPool = (p: VersusPool) => {
    if (!poolKinds(p).length) return; // something always stays in the pool
    setPoolState(p);
    keep(POOL_KEY, JSON.stringify(p));
  };
  const toggleIn = <T,>(xs: readonly T[], x: T, order: readonly T[]) => order.filter((o) => (o === x ? !xs.includes(x) : xs.includes(o)));
  /** The case of this round (Cases mode). */
  const [kase, setKase] = useState<VersusCase | null>(null);
  const [roundError, setRoundError] = useState<string | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [official, setOfficial] = useState<{ moves: Move[]; state: State } | null>(null);
  const [paths, setPaths] = useState<(Move[] | null)[]>(() => Array(MAX_PLAYERS).fill(null));
  const [ready, setReady] = useState<boolean[]>(() => Array(MAX_PLAYERS).fill(false));
  const [results, setResults] = useState<(Result | null)[]>(() => Array(MAX_PLAYERS).fill(null));
  const [startAt, setStartAt] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [winner, setWinner] = useState<number | null>(null);

  // ─── connecting players 2–4 ───

  const extrasRef = useRef(extras);
  extrasRef.current = extras;
  const setExtra = (slot: number, extra: Extra | null) => setExtras((prev) => prev.map((e, i) => (i === slot ? extra : e)));

  const connectExtra = async (slot: number) => {
    setConnectError(null);
    try {
      const session = await openCubeSession();
      const taken = [app.session, ...extrasRef.current.map((e) => e?.session ?? null)].findIndex((s) => s?.info.name === session.info.name);
      if (taken >= 0) {
        await session.disconnect().catch(() => undefined);
        throw new Error(`That cube is already player ${taken + 1}'s — pick another one`);
      }
      if (session.size !== cubeSizeOf(puzzle)) {
        await session.disconnect().catch(() => undefined);
        throw new Error(pocket ? "That is a 3x3 — this race is on 2x2 cubes" : "That is a 2x2 — this race is on 3x3 cubes");
      }
      const { off } = trackKnownCube(session);
      const offDisconnect = session.on("disconnect", () => setExtras((prev) => prev.map((e) => (e?.session === session ? null : e))));
      setExtra(slot, { session, off: () => (off(), offDisconnect()) });
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : "Could not connect");
    }
  };
  const disconnectExtra = async (slot: number) => {
    const e = extrasRef.current[slot];
    setExtra(slot, null);
    e?.off();
    await e?.session.disconnect().catch(() => undefined);
  };
  // Dev only: simulated cubes for players 2–4 (headless checks) — __nactVersusConnect(slot = first free), __nactVersusMove("R", slot = 0).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __nactVersusConnect?: (slot?: number) => void; __nactVersusMove?: (m: string, slot?: number) => void };
    const cubes: (SimulatedCube | null)[] = Array(MAX_PLAYERS - 1).fill(null);
    w.__nactVersusConnect = (slot) => {
      const i = slot ?? extrasRef.current.findIndex((e) => !e);
      if (i < 0) return;
      cubes[i] = new SimulatedCube({ size: cubeSizeOf(puzzle) });
      setExtra(i, { session: new SmartCubeSessionClass(cubes[i]!), off: () => undefined });
    };
    w.__nactVersusMove = (m, slot = 0) => cubes[slot]?.turn(m);
    return () => {
      delete w.__nactVersusConnect;
      delete w.__nactVersusMove;
    };
  }, [puzzle]);

  // The page's own cubes go with the page.
  useEffect(
    () => () => {
      for (const e of extrasRef.current) {
        e?.off();
        void e?.session.disconnect().catch(() => undefined);
      }
    },
    []
  );

  const setCount = (n: number) => {
    setCountState(n);
    keep(COUNT_KEY, String(n));
    // Players no longer playing let their cubes go.
    extrasRef.current.forEach((e, slot) => {
      if (e && slot + 2 > n) void disconnectExtra(slot);
    });
  };

  // ─── a round ───

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  /** The way from each cube's state to the scrambled one. */
  const planPaths = useCallback(async (target: { moves: Move[]; state: State }) => {
    const plan = async (s: SmartCubeSession | null): Promise<Move[]> => {
      if (!s || samePosition(puzzle, s.state, solvedState())) return target.moves;
      if (pocket) return pocketWay(s.state, target.state);
      return (await cubecoreSolver().solveBetween(s.state, target.state).catch(() => null)) ?? target.moves;
    };
    const all = [...sessionsRef.current, ...Array(MAX_PLAYERS).fill(null)].slice(0, MAX_PLAYERS);
    setPaths(await Promise.all(all.map(plan)));
    setReady(Array(MAX_PLAYERS).fill(false));
  }, [puzzle, pocket]);

  const roundSeq = useRef(0);
  const newRound = useCallback(async () => {
    const seq = ++roundSeq.current;
    setPhase("loading");
    setResults(Array(MAX_PLAYERS).fill(null));
    setWinner(null);
    setStartAt(null);
    setCountdown(null);
    setRoundError(null);
    try {
      if (modeRef.current === "cases") {
        const c = pocket ? generatePocketCase(pocketPoolRef.current) : await generateVersusCase(poolRef.current);
        if (seq !== roundSeq.current) return;
        setKase(c);
        setOfficial(null);
      } else {
        // A 2x2 scramble is quick enough to make here; a 3x3 one is usually ready (services/scrambleQueue).
        const ready = pocket ? null : await takeScramble();
        if (seq !== roundSeq.current) return;
        const r = ready ? { moves: parseAlg(ready.moves), state: ready.state } : pocketScramble();
        setKase(null);
        setOfficial(r);
        await planPaths(r);
        if (seq !== roundSeq.current) return;
      }
      setPhase("scrambling");
    } catch (err) {
      if (seq !== roundSeq.current) return;
      setRoundError(err instanceof Error ? err.message : "Could not prepare the round");
      setPhase("idle");
    }
  }, [planPaths, pocket]);

  // First round on arrival, and a new one whenever the mode or the case pool changes.
  const roundKey = `${mode}|${mode === "cases" ? JSON.stringify(pocket ? pocketPool : pool) : ""}`;
  useEffect(() => {
    void newRound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey]);

  // A cube connected (or marked solved) while scrambling: its way is planned again.
  const sessionKey = `${sessions.map((s) => s?.info.name ?? "").join("|")}|${app.resyncs}`;
  useEffect(() => {
    if (phaseRef.current === "scrambling" && official && modeRef.current === "solve") void planPaths(official);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  // Everyone scrambled (Cases: everyone connected) → 3-2-1 → go.
  const allReady = mode === "cases" ? sessions.every(Boolean) : ready.slice(0, count).every(Boolean);
  useEffect(() => {
    if (phase === "scrambling" && allReady) setPhase("countdown");
  }, [phase, allReady]);
  useEffect(() => {
    if (phase !== "countdown") return;
    const t0 = performance.now();
    setCountdown(3);
    const id = setInterval(() => {
      const left = COUNTDOWN_MS - (performance.now() - t0);
      if (left <= 0) {
        clearInterval(id);
        setCountdown(null);
        setStartAt(performance.now());
        setPhase("running");
      } else setCountdown(Math.ceil(left / 1000));
    }, 50);
    return () => clearInterval(id);
  }, [phase]);

  const onReady = useCallback((i: number) => setReady((r) => r.map((v, j) => (j === i ? true : v))), []);

  const resultsRef = useRef(results);
  resultsRef.current = results;
  const onSolved = useCallback(
    (i: number, time: number) => {
      if ((phaseRef.current !== "running" && phaseRef.current !== "done") || startAt === null) return;
      const prev = resultsRef.current;
      if (prev[i]) return;
      const next = [...prev];
      next[i] = { timeMs: Math.max(0, time - startAt) };
      resultsRef.current = next;
      setResults(next);
      // The first one solved wins the round.
      if (prev.every((r) => !r)) {
        setWinner(i);
        setScore((s) => s.map((v, j) => (j === i ? v + 1 : v)));
        setPhase("done");
      }
    },
    [startAt]
  );

  const racing = phase === "countdown" || phase === "running";
  useEffect(() => {
    if (!racing) return;
    const over = timerRuns();
    // The first one home ends the round, but the others may still be solving: a while longer.
    return () => void setTimeout(over, 30_000);
  }, [racing]);
  const allConnected = sessions.every(Boolean);
  const winnerResult = winner !== null ? results[winner] : null;
  /** 1-based place among those finished. */
  const placeOf = (i: number) => {
    const r = results[i];
    return r ? results.slice(0, count).filter((o) => o && o.timeMs < r.timeMs).length : -1;
  };
  const cols = count === 3 ? 3 : 2;

  return (
    <>
      <PageBar
        title="Versus"
        tabs={
          <>
            <div title={`Solve: a full scramble, solve the cube. Cases: ${pocket ? "a case of a set (CLL, EG, PBL)" : "a step case (cross, F2L, OLL, PLL)"} on the screen — recognise it and solve it.`}>
              {/* Cases: nothing scrambled to lose — a change just deals a new case. */}
              <Tabs label="Game" items={[{ id: "solve", label: "Solve" }, { id: "cases", label: "Cases" }]} value={mode} onChange={setMode} disabled={mode === "solve" && (phase === "countdown" || phase === "running")} />
            </div>
            <Tabs label="Players" items={[2, 3, 4].map((n) => ({ id: n, label: `${n} players` }))} value={count} onChange={setCount} disabled={phase === "countdown" || phase === "running"} />
          </>
        }
        right={
          <>
          <button onClick={() => void newRound()} disabled={phase === "loading" || phase === "countdown"} className="btn-secondary text-xs">
            <RefreshCw size={13} /> {phase === "done" ? "Next round" : mode === "cases" ? "New case" : "New scramble"}
          </button>
          <button onClick={() => setScore(Array(MAX_PLAYERS).fill(0))} className="btn-secondary text-xs" title="Start the score again">
            <RotateCcw size={13} /> Reset score
          </button>
          </>
        }
      />
      <main className="w-full px-4 sm:px-6 py-4 flex flex-col gap-4">
      {/* Score */}
      <div className="flex flex-col items-center gap-2">
        <div className={`panel px-3 sm:px-6 py-3 flex flex-wrap items-center justify-center ${count === 2 ? "gap-3" : "gap-1"} sm:gap-6`}>
          {count === 2 ? (
            <>
              <ScoreName name={names[0]} colour={COLOURS[0]} onChange={(n) => setName(0, n)} />
              <div className="flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-3xl sm:text-4xl font-bold" style={{ color: COLOURS[0] }}>
                  {score[0]}
                </span>
                <span className="text-gray-600 text-2xl">–</span>
                <span className="text-3xl sm:text-4xl font-bold" style={{ color: COLOURS[1] }}>
                  {score[1]}
                </span>
              </div>
              <ScoreName name={names[1]} colour={COLOURS[1]} onChange={(n) => setName(1, n)} />
            </>
          ) : (
            players.map((i) => (
              <div key={i} className="flex flex-col items-center">
                <ScoreName name={names[i]} colour={COLOURS[i]} onChange={(n) => setName(i, n)} narrow />
                <span className="text-3xl font-bold font-mono tabular-nums" style={{ color: COLOURS[i] }}>
                  {score[i]}
                </span>
              </div>
            ))
          )}
        </div>
        {mode === "cases" &&
          (pocket ? (
            <PocketPoolPicker pool={pocketPool} onChange={setPocketPool} toggleIn={toggleIn} />
          ) : (
            <CasePoolPicker pool={pool} onChange={setPool} toggleIn={toggleIn} />
          ))}
        <p className="text-xs text-gray-500 min-h-4 text-center">
          {roundError
            ? roundError
            : !allConnected
              ? mode === "cases"
                ? `Connect ${count === 2 ? "both" : `all ${count}`} cubes — after 3-2-1 the same case shows on every screen; solve it from there.`
                : `Connect ${count === 2 ? "both" : `all ${count}`} cubes — each scrambles the same scramble, then 3-2-1 and go.`
              : phase === "loading" && mode === "cases"
                ? "Generating a case…"
                : phase === "scrambling"
                  ? mode === "cases"
                    ? "Get ready…"
                    : `Scramble your cube — the round starts when ${count === 2 ? "both are" : "all are"} scrambled.`
                  : phase === "countdown"
                    ? "Get ready…"
                    : phase === "running"
                      ? (kase?.goal ?? "Solve!")
                      : phase === "done"
                        ? `${kase ? `${kase.label} · ` : ""}Results aren't saved — Next round when you're ready.`
                        : ""}
        </p>
        {connectError && <p className="text-xs text-red-400">{connectError}</p>}
      </div>

      {/* The players — side by side (2, 3), or two rows of two (4) */}
      <div className={`grid gap-y-6 ${cols === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {players.map((i) => (
          <PlayerSide
            key={i}
            divider={i % cols !== 0}
            compact={count > 2}
            colour={COLOURS[i]}
            puzzle={puzzle}
            session={sessions[i]}
            path={paths[i]}
            fallback={official?.moves ?? null}
            kase={mode === "cases" ? kase : null}
            phase={phase}
            countdown={countdown}
            startAt={startAt}
            result={results[i]}
            winnerResult={winnerResult}
            place={count > 2 ? placeOf(i) : -1}
            isWinner={winner === i}
            ready={ready[i]}
            onReady={() => onReady(i)}
            onSolved={(t) => onSolved(i, t)}
            onConnect={i === 0 ? () => void app.connect() : () => void connectExtra(i - 1)}
            onDisconnect={i === 0 ? () => void app.disconnect() : () => void disconnectExtra(i - 1)}
          />
        ))}
      </div>
      </main>
    </>
  );
}

function ScoreName({ name, colour, onChange, narrow = false }: { name: string; colour: string; onChange: (n: string) => void; narrow?: boolean }) {
  return (
    <input
      defaultValue={name}
      onBlur={(e) => onChange(e.target.value.trim() || name)}
      className={`${narrow ? "w-[4.5rem]" : "w-20"} sm:w-28 bg-transparent text-center text-sm font-semibold outline-none border-b border-transparent hover:border-white/10 focus:border-white/20`}
      style={{ color: colour }}
      title="Name"
    />
  );
}

function PlayerSide({
  divider,
  compact,
  colour,
  puzzle,
  session,
  path,
  fallback,
  kase,
  phase,
  countdown,
  startAt,
  result,
  winnerResult,
  place,
  isWinner,
  ready,
  onReady,
  onSolved,
  onConnect,
  onDisconnect,
}: {
  /** A line on its left (not the first in its row). */
  divider: boolean;
  /** Three or four players: a smaller cube. */
  compact: boolean;
  colour: string;
  /** The puzzle raced on: the size drawn, and what counts as solved. */
  puzzle: Puzzle;
  session: SmartCubeSession | null;
  path: Move[] | null;
  fallback: Move[] | null;
  /** Cases mode: the round's case (shown from the go; the player's turns played onto it). */
  kase: VersusCase | null;
  phase: Phase;
  countdown: number | null;
  startAt: number | null;
  result: Result | null;
  winnerResult: Result | null;
  /** Place among the finished (0 = first), with three or more players; -1: not shown. */
  place: number;
  isWinner: boolean;
  ready: boolean;
  onReady: () => void;
  onSolved: (time: number) => void;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const playerHost = useRef<HTMLDivElement>(null);
  const scrambleHost = useRef<HTMLDivElement>(null);
  const player = useRef<CubePlayer | null>(null);
  const skinSet = useRef(false);
  const scramble = useRef<CubeScramble | null>(null);
  const { look } = useCubeLook();
  const { arrows, shape } = useTurnArrows();
  const [cubes, setCubes] = useState(listCubes);
  useEffect(() => onCubesChange(() => setCubes(listCubes())), []);
  const [battery, setBattery] = useState<number | null>(null);

  // This cube's look: the app's, with the cube's own parts over it.
  const skin = useMemo(() => {
    if (!session) return resolveSkin(look, "default");
    const known = cubes.find((c) => c.key === (session.info.mac ? session.info.mac.toUpperCase() : session.info.name));
    const auto = ((Object.keys(SKINS) as SkinName[]).find((k) => SKINS[k] === session.suggestedSkin) ?? "default") as SkinName;
    return resolveSkin(lookForCube(look, known?.look), auto);
  }, [session, look, cubes]);

  useEffect(() => {
    const p = document.createElement("cube-player") as CubePlayer;
    // The element's own 200 px minimum would overflow a player's half of a phone screen.
    p.style.minWidth = "0";
    p.style.minHeight = "0";
    p.setAttribute("controls", "none");
    // Only a picture: no keyboard stop.
    p.tabIndex = -1;
    p.setAttribute("role", "img");
    p.setAttribute("aria-label", "Cube");
    p.setAttribute("cube-size", String(cubeSizeOf(puzzle)));
    p.style.width = "100%";
    p.style.height = "100%";
    p.skin = skin; // before it's in the page: each skin set builds the whole cube
    skinSet.current = true;
    playerHost.current?.append(p);
    player.current = p;
    const sc = document.createElement("cube-scramble") as CubeScramble;
    sc.setAttribute("controls", "none");
    sc.className = "act-sequence";
    scrambleHost.current?.append(sc);
    scramble.current = sc;
    return () => {
      p.remove();
      sc.remove();
    };
    // Mounted once; the skin's changes are the next effect's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (skinSet.current) skinSet.current = false;
    else if (player.current) player.current.skin = skin;
  }, [skin]);

  // Live: the cube in 3D follows the smart cube; the scramble is tracked on it.
  // Cases mode: the 3D cube shows the case instead (below), not the cube's own state.
  const casesMode = kase !== null;
  useEffect(() => {
    const p = player.current;
    const sc = scramble.current;
    if (!p || !sc) return;
    if (!session) {
      if (!casesMode) p.setup = solvedState();
      return;
    }
    const offPlayer = casesMode ? () => undefined : p.attach(session, { gyro: false });
    const offScramble = sc.attach(session);
    setBattery(session.battery);
    const offBattery = session.on("battery", setBattery);
    return () => {
      offPlayer();
      offScramble();
      offBattery();
    };
  }, [session, casesMode]);

  useEffect(() => {
    const sc = scramble.current;
    if (!sc) return;
    sc.scramble = casesMode ? [] : (path ?? fallback ?? []);
  }, [path, fallback, casesMode]);

  // Cases mode: solved (masked, held with the chosen colour down) until the go, then the case — the player's turns go onto it.
  const revealed = casesMode && (phase === "running" || phase === "done");
  const caseNow = useRef<State | null>(null);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    if (!kase) {
      p.mask = null;
      p.renderer?.setOrientation(null);
      caseNow.current = null;
      return;
    }
    p.mask = kase.mask;
    p.renderer?.setOrientation(frameQuaternion(kase.frame));
    p.setup = revealed ? kase.state : solvedState();
    caseNow.current = revealed ? kase.state : null;
  }, [kase, revealed]);

  // Turn arrows (the app's setting) on this player's cube.
  useEffect(() => {
    const sc = scramble.current;
    if (!sc) return;
    sc.player = player.current;
    sc.setAttribute("arrow-shape", shape);
    if (arrows && session && phase === "scrambling" && !casesMode) sc.setAttribute("arrows", "");
    else sc.removeAttribute("arrows");
  }, [arrows, shape, session, phase, casesMode]);

  // Scrambled → ready.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => {
    const sc = scramble.current;
    if (!sc) return;
    const done = () => onReadyRef.current();
    sc.addEventListener("complete", done);
    return () => sc.removeEventListener("complete", done);
  }, []);

  // Solved (Cases: the case's step done) → the time (the solving move's).
  const onSolvedRef = useRef(onSolved);
  onSolvedRef.current = onSolved;
  const kaseRef = useRef(kase);
  kaseRef.current = kase;
  const startAtRef = useRef(startAt);
  startAtRef.current = startAt;
  useEffect(() => {
    if (!session) return;
    return session.on("move", (e) => {
      const k = kaseRef.current;
      if (!k) {
        if (puzzleSolved(puzzle, e.state)) onSolvedRef.current(e.time);
        return;
      }
      // Turns before the go don't touch the case.
      if (!caseNow.current || startAtRef.current === null || e.time < startAtRef.current) return;
      caseNow.current = applyMoves(caseNow.current, [e.move]);
      player.current?.pushMove(e.move);
      if (k.done(caseNow.current)) onSolvedRef.current(e.time);
    });
  }, [session, puzzle]);

  const status = !session
    ? "Connect a cube"
    : phase === "loading"
      ? "Generating…"
      : phase === "scrambling"
        ? casesMode
          ? "Ready"
          : ready
            ? "Scrambled — waiting for the others"
            : "Scramble"
        : phase === "countdown"
          ? ""
          : result
            ? isWinner
              ? "Winner!"
              : winnerResult
                ? `${place >= 0 ? `${ORDINAL[place]} · ` : ""}+${fmt(result.timeMs - winnerResult.timeMs)}`
                : ""
            : "Solving…";

  return (
    <section className={`flex flex-col items-center gap-2 md:gap-4 px-1.5 md:px-8 min-w-0 ${divider ? "border-l border-white/[0.06]" : ""}`}>
      <div
        ref={scrambleHost}
        className={`versus-scramble ${compact ? "versus-compact" : ""} w-full max-w-xl min-h-16 md:min-h-24 text-gray-100 ${(phase === "scrambling" || phase === "loading") && !casesMode ? "" : "invisible"}`}
      />

      <div className="relative flex flex-col items-center">
        <RoundTimer running={phase === "running" || phase === "done"} startAt={startAt} result={result} countdown={countdown} colour={isWinner ? colour : "#9ca3af"} />
        <p className="text-xs md:text-sm text-gray-500 min-h-5 mt-1 text-center">{status}</p>
        {isWinner && (
          <div className="absolute -top-9 flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest" style={{ color: colour, background: tint(colour, 12) }}>
            <Trophy size={13} /> Winner
          </div>
        )}
      </div>

      <div className={`w-full aspect-square ${compact ? "max-w-32 sm:max-w-44 md:max-w-60" : "max-w-40 sm:max-w-56 md:max-w-80"}`}>
        <div ref={playerHost} className="size-full" />
      </div>
      {casesMode && <PocketHold cube={session} />}
      {!session && (
        <button onClick={onConnect} className="btn-secondary text-xs" style={{ color: colour, borderColor: tint(colour, 33) }} title="Connect this player's cube">
          <Bluetooth size={13} /> Connect cube
        </button>
      )}

      {session && (
        <div className="flex flex-wrap items-center justify-center gap-1 md:gap-2">
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold max-w-full truncate" style={{ color: colour, background: tint(colour, 8) }}>
            <BluetoothConnected size={12} /> {session.info.name}
            {battery !== null && <span className="text-gray-400 font-normal">· {battery}%</span>}
          </span>
          <button
            onClick={() => session.markSolved()}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold text-gray-500 hover:text-gray-200 hover:bg-white/[0.04]"
            title="This cube is solved — track it from solved"
          >
            <CheckCheck size={12} /> Mark as solved
          </button>
          <button onClick={onDisconnect} className="px-2 py-1 rounded-lg text-[11px] font-semibold text-gray-500 hover:text-red-400 hover:bg-red-500/10" title="Disconnect this cube">
            Disconnect
          </button>
        </div>
      )}
      {!casesMode && <p className="sr-only">{formatAlg(path ?? fallback ?? [])}</p>}
    </section>
  );
}

/** Cases mode: which cases can come up — cross lengths, F2L slots (one at a time, the others solved), OLL, PLL — and the colour down. */
function CasePoolPicker({
  pool,
  onChange,
  toggleIn,
}: {
  pool: VersusPool;
  onChange: (p: VersusPool) => void;
  toggleIn: <T>(xs: readonly T[], x: T, order: readonly T[]) => T[];
}) {
  const chip = (active: boolean) =>
    `px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums transition-colors ${active ? "text-white bg-white/10" : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"}`;
  const label = "text-[9px] text-gray-600 uppercase tracking-wider mr-1";
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 max-w-full">
      <div className="flex items-center gap-1">
        <span className={label}>On</span>
        {BOTTOM_COLOURS.map(([face, name, colour]) => (
          <button
            key={face}
            onClick={() => onChange({ ...pool, bottom: face })}
            title={`${name} down`}
            aria-pressed={pool.bottom === face}
            // The swatch drawn inside a 24px hit area.
            className={`icon-hit ${pool.bottom === face ? "" : "opacity-50 hover:opacity-100"} transition-opacity`}
          >
            <span
              className={`size-4 rounded border transition-transform ${pool.bottom === face ? "border-white/80 scale-110" : "border-white/10"}`}
              style={{ background: colour }}
            />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-0.5" title="Cross cases of these optimal lengths (any of them)">
        <span className={label}>Cross</span>
        {CROSS_LEVELS.map((n) => (
          <button key={n} onClick={() => onChange({ ...pool, cross: toggleIn(pool.cross, n, CROSS_LEVELS) })} className={chip(pool.cross.includes(n))}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-0.5" title="One of these F2L slots to insert — the other slots solved">
        <span className={label}>F2L</span>
        {SLOTS.map((s) => (
          <button key={s} onClick={() => onChange({ ...pool, f2l: toggleIn<F2LSlot>(pool.f2l, s, SLOTS) })} className={chip(pool.f2l.includes(s))}>
            {s}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-0.5">
        <button onClick={() => onChange({ ...pool, oll: !pool.oll })} className={chip(pool.oll)} title="Any OLL case">
          OLL
        </button>
        <button onClick={() => onChange({ ...pool, pll: !pool.pll })} className={chip(pool.pll)} title="Any PLL case">
          PLL
        </button>
      </div>
    </div>
  );
}

/** Cases mode on a 2x2: which algorithm sets a case can come from. */
function PocketPoolPicker({
  pool,
  onChange,
  toggleIn,
}: {
  pool: PocketPool;
  onChange: (p: PocketPool) => void;
  toggleIn: <T>(xs: readonly T[], x: T, order: readonly T[]) => T[];
}) {
  const order: readonly PocketSetId[] = VERSUS_POCKET_SETS.map((s) => s.id);
  return (
    <div className="flex flex-wrap items-center justify-center gap-0.5 max-w-full" title="A case of one of these sets (any of them), seen from any side">
      <span className="text-[9px] text-gray-600 uppercase tracking-wider mr-1">Sets</span>
      {VERSUS_POCKET_SETS.map((s) => {
        const active = pool.sets.includes(s.id);
        return (
          <button
            key={s.id}
            onClick={() => onChange({ sets: toggleIn<PocketSetId>(pool.sets, s.id, order) })}
            aria-pressed={active}
            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums transition-colors ${active ? "text-white bg-white/10" : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"}`}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

/** The big timer — ticking on its own (only this re-renders every frame). */
function RoundTimer({ running, startAt, result, countdown, colour }: { running: boolean; startAt: number | null; result: Result | null; countdown: number | null; colour: string }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running || result) return;
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, result]);
  const ms = result ? result.timeMs : startAt !== null ? Math.max(0, now - startAt) : 0;
  return (
    <div className={`text-3xl sm:text-5xl md:text-6xl font-mono tabular-nums font-bold ${result ? "" : "text-white"}`} style={result ? { color: colour } : undefined}>
      {countdown !== null ? countdown : fmt(ms)}
    </div>
  );
}
