import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import "../testSetup";
import { IDBFactory } from "fake-indexeddb";
import { openSolveDisk } from "./solveDb";
import { getSolves, saveSolve, initSolveStore, whenSolvesSaved, saveGyroTrack, loadGyroTrack, solveStorageMode, resetSolveStoreForTests } from "./solveStore";
import { GYRO_TRACKS_ENTRY } from "./storageKeys";
import { backupOfEverything, restoreBackup } from "./backup";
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
const inIndexedDb = () => initSolveStore({ openDisk: () => openSolveDisk(factory) });
const ids = () => getSolves().map((s) => s.id);

/** The backup of what's kept once these solves are saved. */
async function backupWith(...solves: SolveRecord[]) {
  for (const s of solves) saveSolve(s);
  await whenSolvesSaved();
  return backupOfEverything();
}

beforeEach(() => {
  localStorage.clear();
  factory = new IDBFactory();
  resetSolveStoreForTests();
});
// Other test files share the solve store: leave it on localStorage, as they expect.
afterEach(async () => {
  await whenSolvesSaved();
  resetSolveStoreForTests();
  localStorage.clear();
});

describe("backup of everything", () => {
  it("solves in IndexedDB: the file carries them under nact_solves_v2, their gyro tracks beside, and the settings", async () => {
    await inIndexedDb();
    const a = makeSolve();
    saveSolve(a);
    saveGyroTrack(a.id, new Uint8Array([1, 2]));
    await whenSolvesSaved();
    localStorage.setItem("nact_split_goals", '{"cross":2}');
    localStorage.setItem("nact_solves", "[]"); // the frozen copy from before the move: not what's backed up
    localStorage.setItem("nact_puzzle", "2x2"); // view state: not backed up

    const backup = await backupOfEverything();
    expect(backup.format).toBe("act-backup");
    expect(JSON.parse(backup.entries.nact_solves_v2).map((s: { id: string }) => s.id)).toEqual([a.id]);
    expect("nact_solves" in backup.entries).toBe(false);
    expect(JSON.parse(backup.entries[GYRO_TRACKS_ENTRY])).toEqual({ [a.id]: btoa("\u0001\u0002") });
    expect(backup.entries.nact_split_goals).toBe('{"cross":2}');
    expect("nact_puzzle" in backup.entries).toBe(false);
  });

  it("solves in localStorage: the file is localStorage's, with no gyro tracks", async () => {
    const a = makeSolve();
    saveSolve(a);
    const backup = await backupOfEverything();
    expect(solveStorageMode()).toBe("local");
    expect(backup.entries.nact_solves_v2).toBe(localStorage.getItem("nact_solves_v2")!);
    expect(GYRO_TRACKS_ENTRY in backup.entries).toBe(false);
  });
});

describe("restoring a backup", () => {
  it("on another browser: the backup's solves come with their gyro tracks", async () => {
    await inIndexedDb();
    const kept = makeSolve();
    saveGyroTrack(kept.id, new Uint8Array([7]));
    const backup = JSON.parse(JSON.stringify(await backupWith(kept)));

    // A browser that has none of it.
    await whenSolvesSaved();
    localStorage.clear();
    factory = new IDBFactory();
    resetSolveStoreForTests();
    await inIndexedDb();
    expect(await loadGyroTrack(kept.id)).toBeNull();

    await restoreBackup(backup);
    expect(ids()).toEqual([kept.id]);
    expect([...((await loadGyroTrack(kept.id)) ?? [])]).toEqual([7]);
  });

  it("round trip in IndexedDB: the backup's solves, tracks and settings replace what's here; the replaced solves' tracks go", async () => {
    await inIndexedDb();
    const kept = makeSolve();
    saveGyroTrack(kept.id, new Uint8Array([7]));
    localStorage.setItem("nact_split_goals", '{"cross":2}');
    const backup = JSON.parse(JSON.stringify(await backupWith(kept)));

    // Later, on the same browser: other solves, another setting.
    const later = makeSolve();
    saveSolve(later);
    saveGyroTrack(later.id, new Uint8Array([9]));
    await whenSolvesSaved();
    localStorage.setItem("nact_split_goals", '{"cross":5}');

    await restoreBackup(backup);
    expect(ids()).toEqual([kept.id]);
    expect([...((await loadGyroTrack(kept.id)) ?? [])]).toEqual([7]);
    expect(await loadGyroTrack(later.id)).toBeNull();
    expect(localStorage.getItem("nact_split_goals")).toBe('{"cross":2}');
    // The solves went to IndexedDB, not into localStorage.
    expect(localStorage.getItem("nact_solves_v2")).toBeNull();
  });

  it("the rest doesn't fit: the solves go back as they were, with their tracks, and it rejects", async () => {
    await inIndexedDb();
    const mine = makeSolve();
    saveSolve(mine);
    saveGyroTrack(mine.id, new Uint8Array([3]));
    await whenSolvesSaved();
    const theirs = makeSolve();
    const backup = {
      format: "act-backup",
      version: 2,
      entries: {
        nact_solves_v2: JSON.stringify([{ ...theirs, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]),
        nact_split_goals: "{}",
      },
    };
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_split_goals") throw new DOMException("quota exceeded", "QuotaExceededError");
      setItem(key, value);
    };
    try {
      await expect(restoreBackup(backup)).rejects.toThrow("quota exceeded");
    } finally {
      localStorage.setItem = setItem;
    }
    expect(ids()).toEqual([mine.id]);
    expect([...((await loadGyroTrack(mine.id)) ?? [])]).toEqual([3]);
  });

  it("a backup without solves: the solves here and their tracks stay", async () => {
    await inIndexedDb();
    const mine = makeSolve();
    saveSolve(mine);
    saveGyroTrack(mine.id, new Uint8Array([3]));
    await whenSolvesSaved();
    await restoreBackup({ format: "act-backup", version: 2, entries: { nact_split_goals: '{"cross":1}' } });
    expect(ids()).toEqual([mine.id]);
    expect([...((await loadGyroTrack(mine.id)) ?? [])]).toEqual([3]);
    expect(localStorage.getItem("nact_split_goals")).toBe('{"cross":1}');
  });

  it("gyro tracks that can't be read: the rest is restored all the same", async () => {
    await inIndexedDb();
    const theirs = makeSolve();
    const backup = {
      format: "act-backup",
      version: 2,
      entries: {
        nact_solves_v2: JSON.stringify([{ ...theirs, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]),
        [GYRO_TRACKS_ENTRY]: "not json",
      },
    };
    const error = console.error;
    console.error = () => {};
    try {
      await restoreBackup(backup);
    } finally {
      console.error = error;
    }
    expect(ids()).toEqual([theirs.id]);
  });

  it("not a backup: rejects, nothing changed", async () => {
    await inIndexedDb();
    const mine = makeSolve();
    saveSolve(mine);
    await whenSolvesSaved();
    await expect(restoreBackup([1, 2])).rejects.toThrow();
    await expect(restoreBackup({ format: "act-backup", version: 3, entries: { nact_solves_v2: "[]" } })).rejects.toThrow("Unsupported");
    expect(ids()).toEqual([mine.id]);
  });

  it("solves in localStorage: the backup's solves replace them there", async () => {
    const mine = makeSolve();
    saveSolve(mine);
    const theirs = makeSolve();
    await restoreBackup({
      format: "act-backup",
      version: 2,
      entries: { nact_solves_v2: JSON.stringify([{ ...theirs, moves: "R", moveMs: [1], reducedMoves: undefined, scrambleMoves: undefined }]) },
    });
    resetSolveStoreForTests(); // a fresh page load, as the app does after an import
    expect(ids()).toEqual([theirs.id]);
  });

  for (const where of ["localStorage", "IndexedDB"] as const)
    it(`the algorithm migration runs again, on what came in (a backup from before built-in sets were read-only) — solves in ${where}`, async () => {
    if (where === "IndexedDB") await inIndexedDb();
    localStorage.setItem("nact_alg_storage_v2", "old-mark"); // this browser had migrated already
    // Progress as old builds kept it: on the flat F2L group, which the migration moves into the slot's own key.
    const old = JSON.stringify({ variants: { "f2l-front-left-0-0": { times: [{ time: 7, hadErrors: false }], learningStatus: "learning" } } });
    await restoreBackup({ format: "act-backup", version: 2, entries: { "alg_group_f2l-front-left": old } });
    expect(localStorage.getItem("alg_group_f2l-front-left")).toBeNull();
    expect(localStorage.getItem("nact_alg_storage_v2")).not.toBeNull();
    expect(localStorage.getItem("nact_alg_storage_v2")).not.toBe("old-mark");
  });
});
