import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import "../testSetup";
import { IDBFactory } from "fake-indexeddb";
import { openSolveDisk, type SolveDisk } from "./solveDb";
import {
  getSolves,
  saveSolve,
  patchSolve,
  deleteSolve,
  clearSolveHistory,
  initSolveStore,
  whenSolvesSaved,
  solvesBackupEntry,
  importSolvesToIndexedDb,
  saveGyroTrack,
  loadGyroTrack,
  gyroTracksBackupEntry,
  importGyroTracks,
  pruneGyroTracks,
  onSolveWriteError,
  solveStorageMode,
  resetSolveStoreForTests,
} from "./solveStore";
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
    moves: [
      { move: "R", relativeMs: 100, timestamp: 100, phase: "active" },
      { move: "U", relativeMs: 250, timestamp: 250, phase: "active" },
    ],
    reducedMoves: ["R", "U"],
    moveCount: 2,
    tps: 2,
    cfop: [],
    roux: [],
    lbl: [],
    isDNF: false,
    ...overrides,
  };
}

let factory: IDBFactory;
const disk = () => openSolveDisk(factory);

/** A fresh page load on the same browser: module state gone, storage kept. */
async function reload(open: () => Promise<SolveDisk> = disk) {
  resetSolveStoreForTests();
  await initSolveStore({ openDisk: open });
}

beforeEach(() => {
  localStorage.clear();
  factory = new IDBFactory();
  resetSolveStoreForTests();
});
// Other test files share this module: leave it on localStorage, as they expect.
afterEach(async () => {
  await whenSolvesSaved();
  resetSolveStoreForTests();
});

describe("solves in IndexedDB (ADR 8)", () => {
  it("first start: moves localStorage's solves to IndexedDB, same order, the old key kept as it was", async () => {
    const a = makeSolve({ endedAt: 1 });
    const b = makeSolve({ endedAt: 2 });
    saveSolve(a);
    saveSolve(b);
    const before = localStorage.getItem("nact_solves_v2");

    await initSolveStore({ openDisk: disk });

    expect(solveStorageMode()).toBe("idb");
    expect(getSolves().map((s) => s.id)).toEqual([a.id, b.id]);
    expect(localStorage.getItem("nact_solves_v2")).toBe(before);
    const rows = await (await disk()).loadAll();
    expect(rows.map((r) => r.id)).toEqual([a.id, b.id]);
  });

  it("solves under the pre-compact key (nact_solves) move too", async () => {
    const a = makeSolve();
    localStorage.setItem("nact_solves", JSON.stringify([a]));
    await initSolveStore({ openDisk: disk });
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
  });

  it("after the move: saves, patches and deletes reach IndexedDB (seen after a reload), never localStorage", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const frozen = localStorage.getItem("nact_solves_v2");

    const c = makeSolve({ timeMs: 5000 });
    const d = makeSolve();
    saveSolve(c);
    saveSolve(d);
    patchSolve(c.id, { isDNF: true });
    deleteSolve(d.id);
    await whenSolvesSaved();

    expect(localStorage.getItem("nact_solves_v2")).toBe(frozen);
    await reload();
    const got = getSolves();
    expect(got).toHaveLength(2);
    expect(got[1].id).toBe(c.id);
    expect(got[1].isDNF).toBe(true);
    expect(got[1].moves.map((m) => m.move)).toEqual(["R", "U"]);
  });

  it("later starts read IndexedDB only: a solve deleted there doesn't come back from the old key", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    deleteSolve(a.id);
    await whenSolvesSaved();

    await reload();
    expect(getSolves()).toEqual([]);
  });

  it("the order survives reloads (oldest first), whatever the ids", async () => {
    await initSolveStore({ openDisk: disk });
    const ids = Array.from({ length: 12 }, (_, i) => {
      const s = makeSolve({ id: `id-${(i * 7) % 12}-${i}` });
      saveSolve(s);
      return s.id;
    });
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual(ids);
  });

  it("IndexedDB can't be opened: stays on localStorage as before", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: () => Promise.reject(new Error("no IndexedDB")) });
    expect(solveStorageMode()).toBe("local");
    const b = makeSolve();
    saveSolve(b);
    expect(getSolves().map((s) => s.id)).toEqual([a.id, b.id]);
    expect(JSON.parse(localStorage.getItem("nact_solves_v2")!)).toHaveLength(2);
  });

  it("the copy doesn't check out (rows missing): stays on localStorage, nothing removed", async () => {
    const a = makeSolve();
    saveSolve(a);
    const leaky = async (): Promise<SolveDisk> => {
      const real = await disk();
      return { ...real, replaceAll: async () => undefined, put: async () => undefined };
    };
    await initSolveStore({ openDisk: leaky });
    expect(solveStorageMode()).toBe("local");
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
    // Tried again on the next start (nothing marked as moved).
    await reload();
    expect(solveStorageMode()).toBe("idb");
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
  });

  it("backup: the solves entry is what's in IndexedDB (not the frozen old key)", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const b = makeSolve();
    saveSolve(b);
    const entry = JSON.parse(solvesBackupEntry()!);
    expect(entry).toHaveLength(2);
    expect(entry[1].id).toBe(b.id);
    expect(typeof entry[1].moves).toBe("string"); // the compact shape, as localStorage kept it
  });

  it("importing a backup: its solves go straight to IndexedDB, replacing them (localStorage untouched)", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const frozen = localStorage.getItem("nact_solves_v2");
    const fromBackup = makeSolve();
    const older = makeSolve();
    const entry = JSON.stringify([{ ...fromBackup, moves: "R U", moveMs: [100, 150], reducedMoves: undefined, scrambleMoves: undefined }]);
    await importSolvesToIndexedDb(entry, JSON.stringify([older]));
    expect(getSolves().map((s) => s.id)).toEqual([fromBackup.id, older.id]);
    expect(localStorage.getItem("nact_solves_v2")).toBe(frozen);
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([fromBackup.id, older.id]);
  });

  it("after the move, IndexedDB failing to open (or hanging) is \"unavailable\": nothing read from or written to the stale copy", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const frozen = localStorage.getItem("nact_solves_v2");
    await reload(() => Promise.reject(new Error("blocked")));
    expect(solveStorageMode()).toBe("unavailable");
    expect(getSolves()).toEqual([]);
    expect(saveSolve(makeSolve())).toBeNull();
    expect(localStorage.getItem("nact_solves_v2")).toBe(frozen);
    resetSolveStoreForTests();
    await initSolveStore({ openDisk: () => new Promise(() => undefined), timeoutMs: 20 });
    expect(solveStorageMode()).toBe("unavailable");
  });

  it("before the move, a hanging open falls back to localStorage", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: () => new Promise(() => undefined), timeoutMs: 20 });
    expect(solveStorageMode()).toBe("local");
    expect(getSolves()).toHaveLength(1);
  });

  it("a failed write is reported and retried with the next change", async () => {
    await initSolveStore({ openDisk: disk });
    const real = await disk();
    let fail = true;
    await reload(async () => ({ ...real, put: (rows) => (fail ? Promise.reject(new Error("quota")) : real.put(rows)) }));
    const errors: unknown[] = [];
    onSolveWriteError((e) => errors.push(e));
    const a = makeSolve();
    const b = makeSolve();
    saveSolve(a);
    await whenSolvesSaved();
    saveSolve(b);
    await whenSolvesSaved();
    expect(errors).toHaveLength(2);
    fail = false;
    const c = makeSolve();
    saveSolve(c);
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([a.id, b.id, c.id]);
  });

  it("solves an older build's tab saved to localStorage after the move are taken in next start — once", async () => {
    const a = makeSolve({ timerStartedAt: 1000 });
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    const mine = makeSolve({ timerStartedAt: 2000 });
    saveSolve(mine);
    await whenSolvesSaved();
    // The old tab: still on localStorage.
    resetSolveStoreForTests();
    const late = makeSolve({ timerStartedAt: 3000 });
    saveSolve(late);
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([a.id, mine.id, late.id]);
    deleteSolve(late.id);
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([a.id, mine.id]);
  });

  it("IndexedDB wiped after the move: moved again from localStorage's copy, not an empty history", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    factory = new IDBFactory();
    await reload();
    expect(solveStorageMode()).toBe("idb");
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
  });

  it("starting takes too long after the open (a hanging transaction): localStorage, not marked as moved", async () => {
    saveSolve(makeSolve());
    const real = await disk();
    await initSolveStore({ openDisk: async () => ({ ...real, replaceAll: () => new Promise(() => undefined) }), timeoutMs: 20 });
    expect(solveStorageMode()).toBe("local");
    expect(localStorage.getItem("nact_solves_in_idb")).toBeNull();
  });

  it("a solve saved while an import is written is kept", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const fromBackup = makeSolve();
    const importing = importSolvesToIndexedDb(JSON.stringify([{ ...fromBackup, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]), undefined);
    const during = makeSolve();
    saveSolve(during);
    await importing;
    expect(getSolves().map((s) => s.id)).toEqual([fromBackup.id, during.id]);
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([fromBackup.id, during.id]);
  });

  it("an import's undo puts the solves back as they were", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    const undo = await importSolvesToIndexedDb(JSON.stringify([]), undefined);
    expect(getSolves()).toEqual([]);
    await undo();
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
  });

  it("another tab's change is read without telling the tabs again (no ping-pong)", async () => {
    await initSolveStore({ openDisk: disk });
    const other = new BroadcastChannel("nact_solves");
    const heard: unknown[] = [];
    other.onmessage = (e) => heard.push(e.data);
    const wait = () => new Promise((r) => setTimeout(r, 30));
    saveSolve(makeSolve());
    await whenSolvesSaved();
    await wait();
    expect(heard).toHaveLength(1);
    other.postMessage("changed");
    await wait();
    await whenSolvesSaved();
    await wait();
    expect(heard).toHaveLength(1);
    other.close();
  });

  it("a copy cut short (the database there, no record of a complete move): moved again", async () => {
    const a = makeSolve();
    saveSolve(a);
    localStorage.setItem("nact_solves_in_idb", "2026-12-22T00:00:00.000Z");
    const d = await disk();
    await d.put([]); // the database exists, empty
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([a.id]);
  });

  it("localStorage full: the move still starts IndexedDB (and counts as done next time)", async () => {
    const a = makeSolve();
    saveSolve(a);
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k: string, v: string) => {
      if (k === "nact_solves_in_idb") throw new Error("QuotaExceededError");
      setItem(k, v);
    };
    try {
      await initSolveStore({ openDisk: disk });
      expect(solveStorageMode()).toBe("idb");
      const b = makeSolve();
      saveSolve(b);
      await whenSolvesSaved();
      await reload();
      expect(getSolves().map((s) => s.id)).toEqual([a.id, b.id]); // not moved again over b
    } finally {
      localStorage.setItem = setItem;
    }
  });

  it("an old solve changed while the history is cleared doesn't come back", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    const clearing = clearSolveHistory();
    patchSolve(a.id, { timeMs: 5 });
    await clearing;
    await whenSolvesSaved();
    expect(getSolves()).toEqual([]);
    await reload();
    expect(getSolves()).toEqual([]);
  });

  it("an import's undo keeps a solve saved while it was written", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    const importing = importSolvesToIndexedDb(JSON.stringify([]), undefined);
    const during = makeSolve();
    saveSolve(during);
    const undo = await importing;
    await undo();
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id).sort()).toEqual([a.id, during.id].sort());
  });

  it("a database from before move records (solves, no meta store): its solves kept as they are (deleted ones not brought back)", async () => {
    const a = makeSolve();
    saveSolve(a);
    localStorage.setItem("nact_solves_in_idb", "2026-12-22T00:00:00.000Z");
    const onlyInIdb = makeSolve();
    await new Promise<void>((resolve, reject) => {
      const req = factory.open("nact", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("solves", { keyPath: "id" });
      req.onsuccess = () => {
        const tx = req.result.transaction("solves", "readwrite");
        tx.objectStore("solves").put({ id: onlyInIdb.id, order: 0, solve: { ...onlyInIdb, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined } });
        tx.oncomplete = () => (req.result.close(), resolve());
        tx.onerror = () => reject(tx.error);
      };
    });
    await reload();
    expect(solveStorageMode()).toBe("idb");
    expect(getSolves().map((s) => s.id)).toEqual([onlyInIdb.id]);
    await reload();
    expect(getSolves().map((s) => s.id)).toEqual([onlyInIdb.id]);
  });

  it("a move that finishes after the start gave up: taken back, so the next start moves afresh", async () => {
    saveSolve(makeSolve());
    const real = await disk();
    const slow = { ...real, replaceAll: (rows: Parameters<SolveDisk["replaceAll"]>[0], meta?: Parameters<SolveDisk["replaceAll"]>[1]) => new Promise<void>((r) => setTimeout(r, 40)).then(() => real.replaceAll(rows, meta)) };
    await initSolveStore({ openDisk: async () => slow, timeoutMs: 10 });
    expect(solveStorageMode()).toBe("local");
    await new Promise((r) => setTimeout(r, 120));
    expect(localStorage.getItem("nact_solves_in_idb")).toBeNull();
    expect(await real.loadAll()).toEqual([]);
    expect(await real.loadMeta()).toBeNull();
  });

  it("a change to an imported solve made while the import is written is kept", async () => {
    await initSolveStore({ openDisk: disk });
    const x = makeSolve();
    saveSolve(x);
    await whenSolvesSaved();
    const importing = importSolvesToIndexedDb(JSON.stringify([{ ...x, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]), undefined);
    patchSolve(x.id, { timeMs: 4242 });
    await importing;
    expect(getSolves()[0].timeMs).toBe(4242);
    await whenSolvesSaved();
    await reload();
    expect(getSolves()[0].timeMs).toBe(4242);
  });

  it("the database deleted while the app runs: everything in memory written again", async () => {
    const a = makeSolve();
    saveSolve(a);
    await initSolveStore({ openDisk: disk });
    const b = makeSolve();
    saveSolve(b);
    await whenSolvesSaved();
    await new Promise<void>((r) => {
      const req = factory.deleteDatabase("nact");
      req.onsuccess = () => r();
    });
    const c = makeSolve();
    saveSolve(c);
    await whenSolvesSaved();
    await new Promise((r) => setTimeout(r, 20));
    await whenSolvesSaved();
    await reload();
    expect(getSolves().map((s) => s.id).sort()).toEqual([a.id, b.id, c.id].sort());
  });

  it("the database deleted, then the history cleared: the clear wins (the restore comes first)", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    saveSolve(makeSolve());
    await whenSolvesSaved();
    await new Promise<void>((r) => {
      const req = factory.deleteDatabase("nact");
      req.onsuccess = () => r();
    });
    await clearSolveHistory();
    await whenSolvesSaved();
    expect(getSolves()).toEqual([]);
    await reload();
    expect(getSolves()).toEqual([]);
  });

  it("gyro tracks: kept per solve, gone with it (deleted, or the history cleared), in and out of a backup", async () => {
    await initSolveStore({ openDisk: disk });
    const a = makeSolve();
    const b = makeSolve();
    saveSolve(a);
    saveSolve(b);
    saveGyroTrack(a.id, new Uint8Array([1, 2, 3]));
    saveGyroTrack(b.id, new Uint8Array([4, 5]));
    await whenSolvesSaved();
    await reload();
    expect([...((await loadGyroTrack(a.id)) ?? [])]).toEqual([1, 2, 3]);
    const entry = await gyroTracksBackupEntry();
    deleteSolve(b.id);
    await whenSolvesSaved();
    expect(await loadGyroTrack(b.id)).toBeNull();
    await clearSolveHistory();
    expect(await loadGyroTrack(a.id)).toBeNull();
    saveSolve(b); // its solve back (an import brings solves first)
    await importGyroTracks(entry!);
    expect([...((await loadGyroTrack(b.id)) ?? [])]).toEqual([4, 5]);
  });

  it("gyro tracks after an import: the replaced solves' go; a backup's for solves not here aren't kept", async () => {
    await initSolveStore({ openDisk: disk });
    const old = makeSolve();
    saveSolve(old);
    saveGyroTrack(old.id, new Uint8Array([9]));
    await whenSolvesSaved();
    const fresh = makeSolve();
    await importSolvesToIndexedDb(JSON.stringify([{ ...fresh, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]), undefined);
    await importGyroTracks(JSON.stringify({ [fresh.id]: btoa("\u0001"), nobody: btoa("\u0002") }));
    await pruneGyroTracks();
    expect(await loadGyroTrack(old.id)).toBeNull();
    expect([...((await loadGyroTrack(fresh.id)) ?? [])]).toEqual([1]);
    expect(await loadGyroTrack("nobody")).toBeNull();
  });

  it("gyro tracks with solves in localStorage: none kept", async () => {
    const a = makeSolve();
    saveSolve(a);
    saveGyroTrack(a.id, new Uint8Array([1]));
    expect(await loadGyroTrack(a.id)).toBeNull();
    expect(await gyroTracksBackupEntry()).toBeNull();
  });

  it("the same id twice in localStorage: moved once (the last), not stuck", async () => {
    const a = makeSolve();
    localStorage.setItem("nact_solves_v2", JSON.stringify([{ ...a, moves: "R", moveMs: [1] }, { ...a, timeMs: 7, moves: "R", moveMs: [1] }]));
    await initSolveStore({ openDisk: disk });
    expect(solveStorageMode()).toBe("idb");
    expect(getSolves().map((s) => s.timeMs)).toEqual([7]);
  });

  it("clearing fails on disk: rejects, and nothing is removed", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    const real = await disk();
    await reload(async () => ({ ...real, replaceAll: () => Promise.reject(new Error("aborted")) }));
    await expect(clearSolveHistory()).rejects.toThrow();
    expect(getSolves()).toHaveLength(1);
    expect(localStorage.getItem("nact_solves_v2")).not.toBeNull();
  });

  it("clearing the history clears IndexedDB and the old keys", async () => {
    saveSolve(makeSolve());
    await initSolveStore({ openDisk: disk });
    await clearSolveHistory();
    expect(localStorage.getItem("nact_solves_v2")).toBeNull();
    await reload();
    expect(getSolves()).toEqual([]);
  });
});
