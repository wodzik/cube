import { describe, it, expect, beforeEach } from "bun:test";
import "../testSetup";
import { getSolves, saveSolve, storageFullness, storageLimitChars, deleteSolve, patchSolve, getSolvesForSession, ensureDefaultSession, getSessions } from "./solveStore";
import type { SolveRecord } from "../types/solve";

function makeSolve(overrides: Partial<SolveRecord> = {}): SolveRecord {
  return {
    id: crypto.randomUUID(),
    sessionId: "s1",
    method: "CFOP",
    startMethod: "cube-move",
    stopMethod: "cube-solved",
    timerStartedAt: 0,
    firstMoveAt: 10,
    timeToFirstMoveMs: 10,
    endedAt: 1000,
    timeMs: 1000,
    scramble: "R U R' U'",
    scrambleMoves: ["R", "U", "R'", "U'"],
    moves: [],
    reducedMoves: [],
    moveCount: 0,
    tps: 0,
    cfop: [],
    roux: [],
    lbl: [],
    isDNF: false,
    ...overrides,
  };
}

describe("solveStore", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saving reports 0 dropped when it fits; storageFullness is the share of ~5M characters used", () => {
    expect(saveSolve(makeSolve())).toBe(0);
    localStorage.setItem("big", "x".repeat(1_000_000));
    const chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    expect(storageFullness(chrome)).toBeGreaterThan(0.2);
    expect(storageFullness(chrome)).toBeLessThan(0.21);
  });

  it("WebKit (Safari, any iOS browser) is taken to hold half as much", () => {
    expect(storageLimitChars("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1")).toBe(2_500_000);
    expect(storageLimitChars("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15")).toBe(2_500_000);
    expect(storageLimitChars("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe(5_000_000);
    expect(storageLimitChars("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).toBe(5_000_000);
  });

  it("saves and retrieves solves", () => {
    const solve = makeSolve();
    saveSolve(solve);
    expect(getSolves()).toHaveLength(1);
    expect(getSolves()[0].id).toBe(solve.id);
  });

  it("filters solves by session", () => {
    saveSolve(makeSolve({ sessionId: "a" }));
    saveSolve(makeSolve({ sessionId: "b" }));
    expect(getSolvesForSession("a")).toHaveLength(1);
    expect(getSolvesForSession("b")).toHaveLength(1);
  });

  it("patchSolve merges fields into an existing solve — the self-heal path for legacy records missing newer boundary lists", () => {
    const solve = makeSolve();
    saveSolve(solve);
    // Simulate a record written before `lbl` existed.
    const stored = JSON.parse(localStorage.getItem("nact_solves_v2")!);
    delete stored[0].lbl;
    localStorage.setItem("nact_solves_v2", JSON.stringify(stored));

    patchSolve(solve.id, { lbl: [{ stage: "cross", moveIndex: 3, timestampMs: 100 }] });
    const healed = getSolves()[0];
    expect(healed.lbl).toHaveLength(1);
    expect(healed.timeMs).toBe(solve.timeMs); // untouched fields preserved
  });

  it("saveSolve evicts oldest solves and retries instead of throwing when localStorage quota is exceeded", () => {
    for (let i = 0; i < 5; i++) saveSolve(makeSolve({ id: `old-${i}` }));
    expect(getSolves()).toHaveLength(5);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const originalWarn = console.warn;
    console.warn = () => {};
    // Simulate real browser quota behavior: any write of the full 6-record
    // array is rejected, forcing saveSolve's fallback to drop old records
    // and retry with a smaller array until one fits.
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves_v2" && JSON.parse(value).length > 3) {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
      realSetItem(key, value);
    };

    try {
      const newSolve = makeSolve({ id: "new" });
      expect(saveSolve(newSolve)).toBeGreaterThanOrEqual(3); // reported: the UI says how many went
    } finally {
      localStorage.setItem = realSetItem;
      console.warn = originalWarn;
    }

    const solves = getSolves();
    expect(solves.length).toBeLessThanOrEqual(3);
    expect(solves[solves.length - 1]?.id).toBe("new"); // the just-completed solve is never the one dropped
  });

  it("persists solves in a compact on-disk shape and reconstructs the full SolveRecord on read", () => {
    const solve = makeSolve({
      timerStartedAt: 5000,
      scramble: "R U R' U' F2",
      scrambleMoves: ["R", "U", "R'", "U'", "F2"],
      moves: [
        { move: "R", timestamp: 5100, relativeMs: 100, phase: "active" },
        { move: "R", timestamp: 5250, relativeMs: 250, phase: "active" }, // collapses with the previous R -> R2
        { move: "U'", timestamp: 5400, relativeMs: 400, phase: "active" },
      ],
      reducedMoves: ["R2", "U'"],
    });
    saveSolve(solve);

    // What's ACTUALLY on disk drops the redundant fields entirely, and the moves are one
    // string plus the ms between them (the first: since the timer started).
    const raw = JSON.parse(localStorage.getItem("nact_solves_v2")!);
    expect(raw[0].reducedMoves).toBeUndefined();
    expect(raw[0].scrambleMoves).toBeUndefined();
    expect(raw[0].moves).toBe("R R U'");
    expect(raw[0].moveMs).toEqual([100, 150, 150]);

    // getSolves() reconstructs everything exactly.
    const [reloaded] = getSolves();
    expect(reloaded.scrambleMoves).toEqual(["R", "U", "R'", "U'", "F2"]);
    expect(reloaded.reducedMoves).toEqual(["R2", "U'"]);
    expect(reloaded.moves).toEqual([
      { move: "R", relativeMs: 100, timestamp: 5100, phase: "active" },
      { move: "R", relativeMs: 250, timestamp: 5250, phase: "active" },
      { move: "U'", relativeMs: 400, timestamp: 5400, phase: "active" },
    ]);
  });

  it("self-heals solves saved by an older build (full shape on disk) into the compact shape, on the very next read", () => {
    const legacy = {
      ...makeSolve({
        timerStartedAt: 0,
        moves: [{ move: "R", timestamp: 100, relativeMs: 100, phase: "active" }],
      }),
    };
    localStorage.setItem("nact_solves", JSON.stringify([legacy]));

    const [hydrated] = getSolves();
    expect(hydrated.reducedMoves).toEqual(["R"]);
    expect(hydrated.moves).toEqual([{ move: "R", relativeMs: 100, timestamp: 100, phase: "active" }]);

    // The self-heal write-back already shrank what's on disk — no need to wait for a future save/delete/patch.
    const raw = JSON.parse(localStorage.getItem("nact_solves_v2")!);
    expect(raw[0].reducedMoves).toBeUndefined();
    expect(raw[0].scrambleMoves).toBeUndefined();
    expect(raw[0].moves).toBe("R");
    expect(raw[0].moveMs).toEqual([100]);
  });

  it("self-heals solves stored as a list of {move, relativeMs} (the previous compact shape) too", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve({ timerStartedAt: 1000 });
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, moves: [{ move: "R", relativeMs: 100 }, { move: "U2", relativeMs: 340 }] }]));
    const [hydrated] = getSolves();
    expect(hydrated.moves).toEqual([
      { move: "R", relativeMs: 100, timestamp: 1100, phase: "active" },
      { move: "U2", relativeMs: 340, timestamp: 1340, phase: "active" },
    ]);
    const raw = JSON.parse(localStorage.getItem("nact_solves_v2")!);
    expect(raw[0].moves).toBe("R U2");
    expect(raw[0].moveMs).toEqual([100, 240]);
  });

  it("move times keep to the ms, without drifting over a long solve", () => {
    const moves = Array.from({ length: 300 }, (_, i) => ({ move: "R", relativeMs: i * 333.4, timestamp: 0, phase: "active" as const }));
    saveSolve(makeSolve({ moves }));
    const [reloaded] = getSolves();
    reloaded.moves.forEach((m, i) => expect(Math.abs(m.relativeMs - i * 333.4)).toBeLessThanOrEqual(0.5));
  });

  it("stage boundaries are stored as [stage, moveIndex, detail?] — their time is their move's, kept only when it isn't", () => {
    const moves = ["R", "U", "F"].map((move, i) => ({ move, relativeMs: 100 + i * 200.3, timestamp: 0, phase: "active" as const }));
    const cfop = [
      { stage: "cross", moveIndex: -1, timestampMs: 0, detail: "D" },
      { stage: "f2l-1", moveIndex: 1, timestampMs: 300.3, detail: "FR" },
      { stage: "oll", moveIndex: 2, timestampMs: 500.6 },
      { stage: "pll", moveIndex: 2, timestampMs: 999 }, // not its move's time: kept
    ];
    saveSolve(makeSolve({ moves, cfop }));
    const raw = JSON.parse(localStorage.getItem("nact_solves_v2")!);
    expect(raw[0].cfop).toEqual([["cross", -1, "D"], ["f2l-1", 1, "FR"], ["oll", 2], ["pll", 2, null, 999]]);
    expect(getSolves()[0].cfop).toEqual([
      { stage: "cross", moveIndex: -1, timestampMs: 0, detail: "D" },
      { stage: "f2l-1", moveIndex: 1, timestampMs: 300, detail: "FR" },
      { stage: "oll", moveIndex: 2, timestampMs: 501 },
      { stage: "pll", moveIndex: 2, timestampMs: 999 },
    ]);
  });

  it("stage boundaries stored as objects (older builds) self-heal into the short form", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve({ timerStartedAt: 0 });
    localStorage.setItem("nact_solves_v2", JSON.stringify([{ ...rest, moves: "R", moveMs: [100], lbl: [{ stage: "cross", moveIndex: 0, timestampMs: 100 }] }]));
    expect(getSolves()[0].lbl).toEqual([{ stage: "cross", moveIndex: 0, timestampMs: 100 }]);
    expect(JSON.parse(localStorage.getItem("nact_solves_v2")!)[0].lbl).toEqual([["cross", 0]]);
  });

  it("a stage list a record never had (older builds) stays missing — it's healed on open", () => {
    const { reducedMoves: _r, scrambleMoves: _s, lbl: _l, ...rest } = makeSolve();
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, moves: [] }]));
    expect(getSolves()[0].lbl).toBeUndefined();
    expect("lbl" in JSON.parse(localStorage.getItem("nact_solves_v2")!)[0]).toBe(false);
  });

  it("a solve with no moves round-trips", () => {
    saveSolve(makeSolve({ moves: [] }));
    expect(getSolves()[0].moves).toEqual([]);
  });

  it("moving to the new key never loses solves when both keys don't fit side by side: the old key stays until its solves are all written", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve();
    const legacy = Array.from({ length: 10 }, (_, i) => ({ ...rest, id: `old${i}`, moves: [] }));
    localStorage.setItem("nact_solves", JSON.stringify(legacy));
    const realSetItem = localStorage.setItem.bind(localStorage);
    // Room for about one and a half copies of the history: v2 fits next to the old key only cut down.
    const limit = localStorage.getItem("nact_solves")!.length * 1.5;
    localStorage.setItem = (key: string, value: string) => {
      let others = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        if (k !== key) others += localStorage.getItem(k)!.length;
      }
      if (others + value.length > limit) throw new DOMException("quota exceeded", "QuotaExceededError");
      realSetItem(key, value);
    };
    try {
      expect(getSolves().map((s) => s.id)).toEqual(legacy.map((s) => s.id));
    } finally {
      localStorage.setItem = realSetItem;
    }
    expect(getSolves().length).toBe(10);
  });

  it("a solve deleted while an old build's solves are still under the old key stays deleted", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve();
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, id: "a", moves: [] }, { ...rest, id: "b", moves: [] }]));
    deleteSolve("a");
    expect(getSolves().map((s) => s.id)).toEqual(["b"]);
  });

  it("a write that fails outright puts the old key back", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve();
    const raw = JSON.stringify([{ ...rest, id: "a", moves: [] }]);
    localStorage.setItem("nact_solves", raw);
    const realSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves_v2") throw new DOMException("denied", "SecurityError");
      realSetItem(key, value);
    };
    try {
      expect(() => getSolves()).toThrow();
    } finally {
      localStorage.setItem = realSetItem;
    }
    expect(localStorage.getItem("nact_solves")).toBe(raw);
  });

  it("solves from the old key (an old build's tab) merge in date order", () => {
    saveSolve(makeSolve({ id: "new", endedAt: 3000 }));
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve();
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, id: "older", endedAt: 1000, moves: [] }, { ...rest, id: "newest", endedAt: 5000, moves: [] }]));
    expect(getSolves().map((s) => s.id)).toEqual(["older", "new", "newest"]);
  });

  it("saveSolve gives up quietly (never throws) when even the newest solve alone can't fit — origin quota is exhausted, not just this array", () => {
    const realSetItem = localStorage.setItem.bind(localStorage);
    const originalError = console.error;
    let loggedError = false;
    console.error = () => {
      loggedError = true;
    };
    // Every write to nact_solves fails, no matter how small — simulates the
    // total-origin-quota-exhausted case (other keys, not this array, are
    // what's actually full).
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves_v2") throw new DOMException("quota exceeded", "QuotaExceededError");
      realSetItem(key, value);
    };

    try {
      expect(saveSolve(makeSolve({ id: "only" }))).toBeNull(); // not saved: reported, never thrown
    } finally {
      localStorage.setItem = realSetItem;
      console.error = originalError;
    }
    expect(loggedError).toBe(true);
  });

  it("deletes a solve by id", () => {
    const solve = makeSolve();
    saveSolve(solve);
    deleteSolve(solve.id);
    expect(getSolves()).toHaveLength(0);
  });

  it("ensureDefaultSession creates one session and reuses it", () => {
    const id1 = ensureDefaultSession();
    const id2 = ensureDefaultSession();
    expect(id1).toBe(id2);
    expect(getSessions()).toHaveLength(1);
  });

  it("getSessions backfills inputMethod/startingStage/solveMethod on sessions written by an older build", () => {
    // Simulates a session saved before StoredSession grew these fields —
    // written directly to bypass saveSession's current (already-typed) shape.
    localStorage.setItem(
      "nact_sessions",
      JSON.stringify([{ id: "legacy-1", name: "Main", inspectionMode: "wca" }])
    );

    const sessions = getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].inputMethod).toBe("cube");
    expect(sessions[0].startingStage).toBe("scratch"); // must default to scratch, not stay undefined — see normalizeSession's doc comment
    expect(sessions[0].solveMethod).toBe("CFOP"); // same reasoning — must default, not stay undefined
    expect(sessions[0].customInspectionSeconds).toBe(15); // and the custom-inspection default

    // Self-healed: a second read (or a raw localStorage export) sees the
    // backfilled fields too, not just the in-memory return value.
    const raw = JSON.parse(localStorage.getItem("nact_sessions")!);
    expect(raw[0].startingStage).toBe("scratch");
    expect(raw[0].solveMethod).toBe("CFOP");
  });
});

describe("solves kept by older builds (nact_solves)", () => {
  beforeEach(() => localStorage.clear());

  it("are moved to nact_solves_v2 on read, and the old key goes — an old build then reads no solves instead of crashing", () => {
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve({ id: "old" });
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, moves: [{ move: "R", relativeMs: 100 }] }]));
    expect(getSolves().map((s) => s.id)).toEqual(["old"]);
    expect(localStorage.getItem("nact_solves")).toBeNull();
    expect(JSON.parse(localStorage.getItem("nact_solves_v2")!)[0].moves).toBe("R");
  });

  it("a solve an old build saved meanwhile (or an old backup restored) is merged in by id, after the rest", () => {
    saveSolve(makeSolve({ id: "a" }));
    const { reducedMoves: _r, scrambleMoves: _s, ...rest } = makeSolve({ id: "b" });
    localStorage.setItem("nact_solves", JSON.stringify([{ ...rest, id: "a", moves: [] }, { ...rest, moves: [] }]));
    expect(getSolves().map((s) => s.id)).toEqual(["a", "b"]);
    expect(localStorage.getItem("nact_solves")).toBeNull();
  });
});
