/**
 * Persistent storage for speed solve data, no backend. Solves live in
 * IndexedDB (ADR 8) — all of them in memory from the start (initSolveStore,
 * before the first render), so reading stays synchronous; each change is
 * written in the background, one record at a time. Until they've been moved
 * there (or when IndexedDB can't be used) they stay in localStorage as
 * before. Sessions stay in localStorage.
 * No React hooks.
 */

import { type Puzzle, puzzleOf } from "../logic/puzzle";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { MoveRecord } from "../types/session";
import type { StageBoundary } from "../logic/stageDetection/types";
import { collapseIdenticalMoves } from "../logic/moveReduction";
import { openSolveDisk, type SolveDisk, type SolveRow } from "./solveDb";

/**
 * Solves in the compact shape below. Builds before it kept them under `nact_solves` as a list of
 * move objects and would crash on the compact shape (an open old tab, a cached old build, a
 * backup restored into one) — so it has a key of its own; `nact_solves` is merged in on read
 * (by id) and removed. An old build then sees no solves, and anything it saves is merged in
 * next time.
 */
const SOLVES_KEY = "nact_solves_v2";
const OLD_SOLVES_KEY = "nact_solves";

/**
 * When a solve ended, if that's a real date: solves saved by builds that took
 * endedAt from the page clock (performance.now(), ms since the tab opened —
 * shown as January 1970) have none; null for those.
 */
export function solveEndedAt(record: { endedAt: number }): number | null {
  return record.endedAt >= 1e12 ? record.endedAt : null;
}
const SESSIONS_KEY = "nact_sessions";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function isQuotaExceededError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === "QuotaExceededError" || err.code === 22);
}

// ─── Solves: compact on-disk shape ───
//
// A SolveRecord as used by the rest of the app carries three fields that
// are pure, cheap-to-recompute functions of the others: every persisted
// move's `phase` is always "active" (moves are only appended once the
// timed solve itself starts — scrambling-phase moves never reach a saved
// record), `timestamp` is exactly `timerStartedAt + relativeMs`, and
// `reducedMoves`/`scrambleMoves` are exactly `collapseIdenticalMoves(...)`/
// a split of `scramble`. Storing all four anyway roughly doubled every
// solve's on-disk footprint for no benefit — across enough solves that's
// most of what pushes nact_solves toward localStorage's quota (see the
// QuotaExceededError reports, and writeSolvesWithQuotaFallback below).
// Persisted records drop them; getSolves() reconstructs the full
// SolveRecord shape on read, so every OTHER file keeps working unchanged.
//
// The move log itself is most of what's left: stored as one string of moves
// ("R U R' U'") and the whole ms between them (`moveMs`; the first since the
// timer started) — about a fifth of a list of {move, relativeMs} objects.
// Times are rounded as absolute values before taking differences, so a long
// solve doesn't drift (each move within 0.5 ms).
//
// Stage boundaries are short too: [stage, moveIndex, detail?] — the time a
// stage ended is its move's (0 before the first move), so it's stored only
// when it isn't ([stage, moveIndex, detail | null, timestampMs]).
type StoredBoundary = [string, number] | [string, number, string] | [string, number, string | null, number];
type StageList = "cfop" | "roux" | "lbl";
const STAGE_LISTS: StageList[] = ["cfop", "roux", "lbl"];
type StoredSolveRecord = Omit<SolveRecord, "moves" | "reducedMoves" | "scrambleMoves" | StageList> & {
  moves: string;
  moveMs: number[];
} & Record<StageList, StoredBoundary[]>;
/** Stored by older builds: a list of moves (the full MoveRecord, or {move, relativeMs}). */
type OlderStoredMoves = { move: string; relativeMs: number }[];

/** When the move at `moveIndex` was made, as stored (whole ms); 0 before the first move; null past the last. */
const moveTime = (at: number[], moveIndex: number) => (moveIndex < 0 ? 0 : moveIndex < at.length ? at[moveIndex] : null);

function compactBoundary(b: StageBoundary, at: number[]): StoredBoundary {
  const t = moveTime(at, b.moveIndex);
  if (t !== null && Math.abs(b.timestampMs - t) <= 0.5) return b.detail === undefined ? [b.stage, b.moveIndex] : [b.stage, b.moveIndex, b.detail];
  return [b.stage, b.moveIndex, b.detail ?? null, b.timestampMs];
}

function hydrateBoundary(b: StoredBoundary | StageBoundary, at: number[]): StageBoundary {
  if (!Array.isArray(b)) return b;
  const [stage, moveIndex, detail, timestampMs] = b;
  return { stage, moveIndex, timestampMs: timestampMs ?? moveTime(at, moveIndex) ?? 0, ...(detail != null ? { detail } : {}) };
}

function compactSolve(record: SolveRecord): StoredSolveRecord {
  const { reducedMoves: _reducedMoves, scrambleMoves: _scrambleMoves, moves, cfop, roux, lbl, ...rest } = record;
  const at = moves.map((m) => Math.round(m.relativeMs));
  return {
    ...rest,
    moves: moves.map((m) => m.move).join(" "),
    moveMs: at.map((t, i) => t - (i === 0 ? 0 : at[i - 1])),
    // A list a record never had (older builds — healed on open) stays missing.
    cfop: cfop?.map((b) => compactBoundary(b, at)),
    roux: roux?.map((b) => compactBoundary(b, at)),
    lbl: lbl?.map((b) => compactBoundary(b, at)),
  } as StoredSolveRecord;
}

function storedMoves(stored: { moves: string | OlderStoredMoves; moveMs?: number[] }): OlderStoredMoves {
  if (Array.isArray(stored.moves)) return stored.moves.map(({ move, relativeMs }) => ({ move, relativeMs }));
  const names = stored.moves ? stored.moves.split(" ") : [];
  const gaps = stored.moveMs ?? [];
  let t = 0;
  return names.map((move, i) => ({ move, relativeMs: (t += gaps[i] ?? 0) }));
}

function hydrateSolve(stored: StoredSolveRecord): SolveRecord {
  const { moveMs: _moveMs, cfop, roux, lbl, ...rest } = stored;
  const listed = storedMoves(stored);
  const at = listed.map((m) => Math.round(m.relativeMs));
  const moves: MoveRecord[] = listed.map(({ move, relativeMs }) => ({
    move,
    relativeMs,
    timestamp: stored.timerStartedAt + relativeMs,
    phase: "active",
  }));
  return {
    ...rest,
    moves,
    cfop: cfop?.map((b) => hydrateBoundary(b, at)),
    roux: roux?.map((b) => hydrateBoundary(b, at)),
    lbl: lbl?.map((b) => hydrateBoundary(b, at)),
    reducedMoves: collapseIdenticalMoves(moves.map((m) => m.move)),
    scrambleMoves: stored.scramble.trim().split(/\s+/).filter(Boolean),
  };
}

/** True if a raw parsed record is in an older, bigger shape (a list of moves, redundant fields) — see getSolves()'s self-heal. */
function isLegacyShape(raw: unknown): boolean {
  const r = raw as { reducedMoves?: unknown; scrambleMoves?: unknown; moves?: unknown } & Partial<Record<StageList, unknown[]>>;
  if (r.reducedMoves !== undefined || r.scrambleMoves !== undefined || Array.isArray(r.moves)) return true;
  return STAGE_LISTS.some((k) => r[k]?.some((b) => !Array.isArray(b)) ?? false);
}

/**
 * Even after dropping the redundant fields above, the raw per-move log
 * (SolveRecord.moves) still dominates a heavily-used session's storage, so
 * the solves array can still outgrow localStorage's quota eventually.
 * Rather than let that throw out of saveSolve mid-solve (crashing the app
 * right after the user finishes a cube — see the QuotaExceededError
 * reports), evict the oldest solves in increasing chunks and retry until
 * the write fits.
 *
 * If it still doesn't fit down to just the brand-new solve alone, the real
 * problem is the ORIGIN's total localStorage usage (every session's other
 * keys — algorithm groups, etc.), not this one array — nothing left to cut
 * here will fix that. Giving up by re-throwing would crash the app on
 * every future solve, which is strictly worse than silently not persisting
 * one, so this logs loudly and returns instead of throwing once eviction
 * is exhausted.
 */
/** How many of the oldest solves a write had to drop to fit (0: none); null: nothing could be saved. */
type Dropped = number | null;

/**
 * Every solve is written under SOLVES_KEY, from a list that came from getSolves() — so it holds
 * the old key's solves too, and the old key goes first, making room (the compact shape is about a
 * third of the old one, so what fit before fits now). It's put back only if nothing was written;
 * a write that fits only by dropping the oldest solves (storage full anyway) drops them, as any does.
 */
function writeSolvesWithQuotaFallback(solves: SolveRecord[]): Dropped {
  const oldRaw = localStorage.getItem(OLD_SOLVES_KEY);
  if (oldRaw === null) return writeCompact(solves);
  localStorage.removeItem(OLD_SOLVES_KEY);
  let dropped: Dropped = null;
  try {
    dropped = writeCompact(solves);
    return dropped;
  } finally {
    if (dropped === null) localStorage.setItem(OLD_SOLVES_KEY, oldRaw);
  }
}

function writeCompact(solves: SolveRecord[]): Dropped {
  let current = solves.map(compactSolve);
  while (true) {
    try {
      writeJson(SOLVES_KEY, current);
      if (current.length < solves.length) {
        console.warn(
          `nact_solves exceeded storage quota — dropped ${solves.length - current.length} oldest solve(s) to free up space.`
        );
      }
      return solves.length - current.length;
    } catch (err) {
      if (!isQuotaExceededError(err)) throw err;
      if (current.length <= 1) {
        console.error(
          "nact_solves: storage quota exhausted even with only the newest solve kept — this browser's total " +
            "localStorage for this site is full (not just solve history). This solve was not saved; free up " +
            "space via Settings -> Clear all solve history / Reset all algorithm progress."
        );
        return null;
      }
      const dropCount = Math.max(1, Math.floor(current.length * 0.1));
      current = current.slice(dropCount);
    }
  }
}

// ─── Solves ───

let healFailed = false;

/** Both localStorage keys' solves, merged; `heal`: something on disk is in an older shape. */
function readLocal(): { solves: SolveRecord[]; heal: boolean } {
  const raw = readJson<StoredSolveRecord[]>(SOLVES_KEY, []);
  const hydrated = raw.map(hydrateSolve);
  const old = localStorage.getItem(OLD_SOLVES_KEY) !== null ? readJson<StoredSolveRecord[]>(OLD_SOLVES_KEY, []) : null;
  if (old) {
    // Solves under the old key (an old build, an old backup restored): the ones not here yet, after these.
    const have = new Set(hydrated.map((r) => r.id));
    const extra = old.map(hydrateSolve).filter((r) => !have.has(r.id));
    hydrated.push(...extra);
    // The list is oldest first: in date order, when every solve has a date (sort is stable).
    if (extra.length && hydrated.every((r) => r.endedAt > 0)) hydrated.sort((a, b) => a.endedAt - b.endedAt);
  }
  return { solves: hydrated, heal: !!old || raw.some(isLegacyShape) };
}

function getLocalSolves(): SolveRecord[] {
  const { solves: hydrated, heal } = readLocal();
  // Tried once a page load: storage too full for even one solve doesn't get rewritten on every read.
  if (heal && !healFailed) {
    // Self-heal once: a record saved by an older build still carries the
    // bigger shape on disk — shrink everything to the compact form
    // immediately (via the same writer used for every other mutation)
    // instead of waiting for each solve to be individually re-saved.
    healFailed = writeSolvesWithQuotaFallback(hydrated) === null;
  }
  return hydrated;
}

// ─── Solves in IndexedDB (ADR 8) ───

/**
 * Set (to when) once the solves have been copied to IndexedDB: from then on IndexedDB is the
 * only copy that changes, and IndexedDB failing means "unavailable", not localStorage. Whether
 * the copy is complete, and which of localStorage's solves it took, IndexedDB itself records
 * (SolveMeta) — this only decides what to do when IndexedDB can't be used.
 */
const MOVED_KEY = "nact_solves_in_idb";
/** Longer than this to start (open, move, load) counts as failing (WebKit can hang in IndexedDB). */
const START_TIMEOUT_MS = 5000;
/** A failed write is tried again after these (then every last one). */
const RETRY_MS = [2000, 5000, 15000, 30000, 60000];

const isMoved = () => localStorage.getItem(MOVED_KEY) !== null;

/** Kept if it fits: a full localStorage mustn't stop the solves from starting (IndexedDB has the record that counts). */
function markMoved(at: string): void {
  try {
    if (!isMoved()) localStorage.setItem(MOVED_KEY, at);
  } catch (err) {
    console.warn("act: couldn't note in localStorage that the solves moved", err);
  }
}

/**
 * "local": solves in localStorage (not moved yet — or IndexedDB unusable before the move).
 * "idb": in IndexedDB, all in memory. "unavailable": moved, but IndexedDB can't be opened now —
 * the app must not run on the stale localStorage copy (what it saved there would be lost).
 */
export type SolveStorageMode = "local" | "idb" | "unavailable";

let mode: SolveStorageMode = "local";
let disk: SolveDisk | null = null;
/** Every solve, oldest first (idb mode). */
let cache: SolveRecord[] = [];
/** Each solve's position on disk (SolveRow.order). */
let orders = new Map<string, number>();
let lastOrder = -1;
/** Changed in memory, not on disk yet (written by the next flush; kept for a retry when it fails). */
let toPut = new Set<string>();
let toRemove = new Set<string>();
/** While an import or a clear replaces every solve: the ids saved meanwhile (kept), and changes made meanwhile (applied to the new list's solves). */
let changedDuringReplace: Set<string> | null = null;
let patchedDuringReplace: Map<string, Partial<Omit<SolveRecord, "id">>> | null = null;
let pending: Promise<void> = Promise.resolve();
let channel: BroadcastChannel | null = null;
const writeErrorListeners = new Set<(err: unknown) => void>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retries = 0;
let offPageEvents: (() => void) | null = null;
/** The move's record, as IndexedDB has it (for writing it again if the database is deleted). */
let movedAt = "";
let takenIds: string[] = [];
/** Another tab's change couldn't be read: read again when IndexedDB answers. */
let reloadOwed = false;

const rowOf = (solve: SolveRecord): SolveRow => {
  let order = orders.get(solve.id);
  if (order === undefined) {
    order = ++lastOrder;
    orders.set(solve.id, order);
  }
  return { id: solve.id, order, solve: compactSolve(solve) };
};

const markPut = (id: string) => {
  toPut.add(id);
  toRemove.delete(id);
};

/** IndexedDB's rows into memory — keeping this tab's changes that aren't on disk yet. */
function takeRows(rows: SolveRow[]): void {
  const mine = new Map(cache.filter((s) => toPut.has(s.id)).map((s) => [s.id, s]));
  const kept = rows.filter((r) => !toRemove.has(r.id));
  cache = kept.map((r) => mine.get(r.id) ?? hydrateSolve(r.solve as StoredSolveRecord));
  orders = new Map(kept.map((r) => [r.id, r.order]));
  lastOrder = rows.reduce((m, r) => Math.max(m, r.order), -1);
  for (const [id, solve] of mine) if (!orders.has(id)) cache.push(solve), rowOf(solve);
}

/** A whole new list (the move, an import, clearing) as rows, in this order; a repeated id keeps its last. */
function listRows(solves: SolveRecord[]): { list: SolveRecord[]; rows: SolveRow[] } {
  const last = new Map(solves.map((s) => [s.id, s]));
  const list = solves.filter((s) => last.get(s.id) === s);
  return { list, rows: list.map((s, order) => ({ id: s.id, order, solve: compactSolve(s) })) };
}

/** On the write queue, in order (a failed job doesn't stop the next). */
function enqueue<T>(job: (d: SolveDisk) => Promise<T>): Promise<T> {
  const d = disk!;
  const run = pending.then(() => job(d));
  pending = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Other tabs: read the solves again. */
const announce = () => channel?.postMessage("changed");

function scheduleRetry(): void {
  if (retryTimer !== null || mode !== "idb") return;
  const ms = RETRY_MS[Math.min(retries, RETRY_MS.length - 1)];
  retries++;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    flush();
  }, ms);
}

/** Write what changed since the last flush; on failure it stays marked, and is tried again (a timer, the next change, leaving the page). */
function flush(): void {
  if (mode !== "idb") return;
  void enqueue(async (d) => {
    const put = [...toPut];
    const remove = [...toRemove];
    if (!put.length && !remove.length) {
      // Nothing changed here — but a restore of a deleted database, or a reload missed, may be owed.
      if (!d.restoreOwed && !reloadOwed) return;
      try {
        await d.ensure();
        if (reloadOwed) {
          takeRows(await d.loadAll());
          reloadOwed = false;
        }
        retries = 0;
      } catch (err) {
        console.error("act: IndexedDB unusable (tried again)", err);
        if (d.restoreOwed) for (const cb of writeErrorListeners) cb(err);
        scheduleRetry();
      }
      return;
    }
    toPut = new Set();
    toRemove = new Set();
    try {
      const byId = new Map(cache.map((s) => [s.id, s]));
      const rows = put.flatMap((id) => (byId.has(id) ? [rowOf(byId.get(id)!)] : []));
      if (rows.length) await d.put(rows);
      if (remove.length) await d.remove(remove);
    } catch (err) {
      for (const id of put) if (!toRemove.has(id)) toPut.add(id);
      for (const id of remove) if (!toPut.has(id)) toRemove.add(id);
      console.error("act: solve changes couldn't be saved to IndexedDB (kept, tried again)", err);
      for (const cb of writeErrorListeners) cb(err);
      scheduleRetry();
      return;
    }
    retries = 0;
    announce();
    if (reloadOwed) {
      // Another tab's change missed earlier: read now that IndexedDB answers (a failure keeps it owed, on the timer).
      try {
        takeRows(await d.loadAll());
        reloadOwed = false;
      } catch {
        scheduleRetry();
      }
    }
  }).catch(() => undefined);
}

/**
 * Every solve becomes `list` (an import, clearing): on disk first, then in memory. Solves saved
 * while it's written are kept (changes to others meanwhile aren't). Rejects (nothing changed) if
 * it couldn't be written.
 */
async function replaceAllSolves(solves: SolveRecord[]): Promise<void> {
  const { list, rows } = listRows(solves);
  const watch = new Set<string>();
  const patched = new Map<string, Partial<Omit<SolveRecord, "id">>>();
  changedDuringReplace = watch;
  patchedDuringReplace = patched;
  try {
    await enqueue((d) => d.replaceAll(rows));
  } finally {
    changedDuringReplace = null;
    patchedDuringReplace = null;
  }
  const meanwhile = cache.filter((s) => watch.has(s.id));
  const replaced = new Set(meanwhile.map((s) => s.id));
  const repatched = list.filter((s) => !replaced.has(s.id) && patched.has(s.id)).map((s) => s.id);
  cache = [...list.filter((s) => !replaced.has(s.id)).map((s) => (patched.has(s.id) ? { ...s, ...patched.get(s.id) } : s)), ...meanwhile];
  orders = new Map(rows.filter((r) => !replaced.has(r.id)).map((r) => [r.id, r.order]));
  lastOrder = rows.length - 1;
  toPut = new Set([...replaced, ...repatched]);
  toRemove = new Set();
  announce();
  if (toPut.size) flush();
}

class StartTimeout extends Error {}

/**
 * Before the first render: the solves from IndexedDB into memory — moved there
 * from localStorage first, the first time (copied, read back and checked; the
 * localStorage keys are left as they were). Before the move, if IndexedDB can't
 * be used (or takes too long) or the copy doesn't check out, they stay in
 * localStorage and the move is tried again next start. After it, a failure is
 * "unavailable": the app shows that instead of running on the stale copy.
 * Moved, and the database is new (it was wiped): moved again from the copy.
 */
export async function initSolveStore({
  openDisk = () => openSolveDisk(),
  timeoutMs = START_TIMEOUT_MS,
}: { openDisk?: () => Promise<SolveDisk>; timeoutMs?: number } = {}): Promise<SolveStorageMode> {
  let late = false;
  const check = () => {
    if (late) throw new StartTimeout();
  };
  const start = async (): Promise<SolveDisk> => {
    const d = await openDisk();
    check();
    const local = readLocal().solves;
    const meta = await d.loadMeta();
    check();
    if (!meta) {
      const at = new Date().toISOString();
      const ids = listRows(local).list.map((s) => s.id);
      const there = await d.loadAll();
      check();
      if (there.length) {
        // Solves without a record of the move (only a database from a build before records): they're the newer copy —
        // kept as they are (localStorage's not merged in: what's missing may have been deleted), and recorded.
        console.warn("act: solves in IndexedDB without a record of the move — kept");
        await d.put([], { at, taken: ids });
      } else {
        // The first time — or the database was wiped: from localStorage's copy.
        if (isMoved()) console.warn("act: the solves' IndexedDB database was empty — moved again from localStorage's copy");
        const { rows } = listRows(local);
        await d.replaceAll(rows, { at, taken: ids });
        const back = await d.loadAll();
        if (back.length !== rows.length || back.some((r, i) => r.id !== rows[i].id)) throw new Error("the IndexedDB copy doesn't match");
        if (late) {
          // Too slow: the app already went on with localStorage — take the copy back, so the next start moves it afresh.
          await d.reset();
          throw new StartTimeout();
        }
      }
      takenIds = ids;
      markMoved(at);
      movedAt = at;
      // Ask the browser not to evict the site's data when space runs short (Chrome decides by itself, Firefox may ask).
      void navigator.storage?.persist?.().catch(() => undefined);
    } else {
      markMoved(meta.at);
      movedAt = meta.at;
      takenIds = meta.taken;
      // In localStorage's copy but never taken: saved since the move (a tab of an older build, or during it) — taken in, once.
      const taken = new Set(meta.taken);
      const fresh = listRows(local).list.filter((s) => !taken.has(s.id));
      if (fresh.length) {
        const rows = await d.loadAll();
        const have = new Set(rows.map((r) => r.id));
        let order = rows.reduce((m, r) => Math.max(m, r.order), -1);
        const add = fresh.filter((s) => !have.has(s.id)).map((s) => ({ id: s.id, order: ++order, solve: compactSolve(s) }));
        takenIds = [...meta.taken, ...fresh.map((s) => s.id)];
        await d.put(add, { at: meta.at, taken: takenIds });
      }
    }
    const rows = await d.loadAll();
    check();
    cache = [];
    orders = new Map();
    takeRows(rows);
    // Deleted while the app runs: its next use creates it again, with everything in memory (and the record) written first.
    d.restoreWith = () => ({
      rows: cache.map(rowOf),
      meta: { at: movedAt, taken: [...new Set([...takenIds, ...cache.map((s) => s.id)])] },
    });
    return d;
  };
  try {
    disk = await new Promise<SolveDisk>((resolve, reject) => {
      const t = setTimeout(() => {
        late = true;
        reject(new Error(`IndexedDB didn't answer in ${timeoutMs} ms`));
      }, timeoutMs);
      start().then(
        (d) => (clearTimeout(t), resolve(d)),
        (e) => (clearTimeout(t), reject(e))
      );
    });
    mode = "idb";
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel("nact_solves");
      // Another tab wrote a change: read them all again (about a megabyte — rare), after this tab's own writes.
      channel.onmessage = () =>
        void enqueue((d) => d.loadAll())
          .then((rows) => {
            takeRows(rows);
            reloadOwed = false;
          })
          .catch(() => {
            reloadOwed = true; // read again by a later flush
            scheduleRetry();
          });
    }
    if (typeof window !== "undefined") {
      // Leaving the page: one more try for anything not written yet.
      const leave = () => flush();
      const hidden = () => document.visibilityState === "hidden" && leave();
      window.addEventListener("pagehide", leave);
      document.addEventListener("visibilitychange", hidden);
      offPageEvents = () => {
        window.removeEventListener("pagehide", leave);
        document.removeEventListener("visibilitychange", hidden);
      };
    }
  } catch (err) {
    // Read again: the move may have finished before it failed (then localStorage's copy is stale).
    const moved = isMoved();
    console.warn(moved ? "act: IndexedDB can't be used — solves unavailable" : "act: solves stay in localStorage", err);
    mode = moved ? "unavailable" : "local";
    disk = null;
    cache = [];
    orders = new Map();
  }
  return mode;
}

/** Where the solves are kept now. */
export const solveStorageMode = () => mode;

/** Resolves once every change so far has been tried on disk (never rejects). */
export const whenSolvesSaved = () => pending;

/** Called each time a background write fails (the change is kept and tried again); returns the undo. */
export function onSolveWriteError(cb: (err: unknown) => void): () => void {
  writeErrorListeners.add(cb);
  return () => void writeErrorListeners.delete(cb);
}

/** The backup's solves entry (the raw value it stores under nact_solves_v2), when they're in IndexedDB; null: take localStorage's. */
export function solvesBackupEntry(): string | null {
  return mode === "idb" ? JSON.stringify(cache.map(compactSolve)) : null;
}

/** The solves of a backup's raw entries (nact_solves_v2's value, or an old backup's nact_solves). */
function solvesOfEntries(v2: string | undefined, old: string | undefined): SolveRecord[] {
  const parse = (raw: string | undefined) => {
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error("not a solve list");
    return (list as StoredSolveRecord[]).map(hydrateSolve);
  };
  const solves = parse(v2);
  const have = new Set(solves.map((r) => r.id));
  return [...solves, ...parse(old).filter((r) => !have.has(r.id))];
}

/**
 * A backup's solves (raw entries) replace IndexedDB's — written there directly, so a history
 * bigger than localStorage still imports. Rejects (nothing changed) if they can't be read or
 * written. Resolves to the undo: the solves as they were.
 */
export async function importSolvesToIndexedDb(v2: string | undefined, old: string | undefined): Promise<() => Promise<void>> {
  if (mode !== "idb") throw new Error("solves aren't in IndexedDB");
  const incoming = solvesOfEntries(v2, old);
  const before = cache.slice();
  await replaceAllSolves(incoming);
  // Undo: the solves as they were, and any saved since (neither imported nor there before).
  const known = new Set([...before, ...incoming].map((s) => s.id));
  return () => replaceAllSolves([...before, ...cache.filter((s) => !known.has(s.id))]);
}

// ─── Gyro tracks (GLOSSARY): a solve's recorded orientations, for its replay ───

/** Keep a solve's gyro track (encoded; cubecore encodeOrientations). Solves in localStorage: not kept. */
export function saveGyroTrack(id: string, bytes: Uint8Array): void {
  if (mode !== "idb") return;
  void enqueue((d) => d.putTrack(id, bytes)).catch((err) => console.error("act: a gyro track couldn't be saved", err));
}

/** A solve's gyro track, or null (none, or solves not in IndexedDB). */
export async function loadGyroTrack(id: string): Promise<Uint8Array | null> {
  if (mode !== "idb") return null;
  return enqueue((d) => d.getTrack(id)).catch(() => null);
}

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The backup's gyro-track entry: `{ id: base64 }` as JSON, for solves still here; null: none. */
export async function gyroTracksBackupEntry(): Promise<string | null> {
  if (mode !== "idb") return null;
  const tracks = await enqueue((d) => d.allTracks());
  const ids = new Set(cache.map((s) => s.id));
  const out: Record<string, string> = {};
  for (const [id, bytes] of tracks) if (ids.has(id)) out[id] = toBase64(bytes);
  return Object.keys(out).length ? JSON.stringify(out) : null;
}

/** A backup's gyro-track entry back into IndexedDB (for solves here; alongside the tracks already there). */
export async function importGyroTracks(entry: string): Promise<void> {
  if (mode !== "idb") return;
  const parsed: unknown = JSON.parse(entry);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not gyro tracks");
  const ids = new Set(cache.map((s) => s.id));
  const tracks = Object.entries(parsed as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && ids.has(e[0]));
  for (const [id, b64] of tracks) await enqueue((d) => d.putTrack(id, fromBase64(b64)));
}

/** After an import replaced the solves: the gyro tracks of solves gone (from disk and from memory here) go too. */
export async function pruneGyroTracks(): Promise<void> {
  if (mode !== "idb") return;
  await enqueue((d) => d.pruneTracks(new Set(cache.map((s) => s.id))));
}

/** Tests: a fresh page load (module state gone, storage kept). */
export function resetSolveStoreForTests(): void {
  channel?.close();
  channel = null;
  offPageEvents?.();
  offPageEvents = null;
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = null;
  retries = 0;
  mode = "local";
  disk = null;
  cache = [];
  orders = new Map();
  lastOrder = -1;
  toPut = new Set();
  toRemove = new Set();
  changedDuringReplace = null;
  patchedDuringReplace = null;
  movedAt = "";
  takenIds = [];
  reloadOwed = false;
  pending = Promise.resolve();
  writeErrorListeners.clear();
  healFailed = false;
}

export function getSolves(): SolveRecord[] {
  return mode === "local" ? getLocalSolves() : cache.slice();
}

export function getSolvesForSession(sessionId: string): SolveRecord[] {
  return getSolves().filter((s) => s.sessionId === sessionId);
}

/** Save a new solve. Returns how many of the oldest solves had to go to make room (0: none), or null if it couldn't be saved at all. */
export function saveSolve(solve: SolveRecord): Dropped {
  if (mode === "unavailable") return null;
  if (mode === "idb") {
    cache = [...cache, solve];
    rowOf(solve);
    markPut(solve.id);
    changedDuringReplace?.add(solve.id);
    flush();
    return 0;
  }
  const solves = getSolves();
  solves.push(solve);
  return writeSolvesWithQuotaFallback(solves);
}

/**
 * About how many characters this site's localStorage holds. Chromium and Firefox: about 5
 * million. WebKit (Safari, and every browser on iOS): taken as half that, to be safe — its 5 MB
 * may count bytes of UTF-16, 2 per character.
 */
export function storageLimitChars(userAgent: string): number {
  const iOS = /iPhone|iPad|iPod/.test(userAgent);
  const safari = /AppleWebKit/.test(userAgent) && !/Chrome|Chromium|Edg|Android/.test(userAgent);
  return iOS || safari ? 2_500_000 : 5_000_000;
}

/** Roughly how full this site's localStorage is (0–1): the share of storageLimitChars taken by every key. */
export function storageFullness(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): number {
  let chars = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    chars += key.length + (localStorage.getItem(key)?.length ?? 0);
  }
  return chars / storageLimitChars(userAgent);
}

/** Merge fields into an existing stored solve — used to self-heal legacy records (e.g. backfilling boundary lists added by newer builds, see SolveAnalysis). */
export function patchSolve(id: string, patch: Partial<Omit<SolveRecord, "id">>): void {
  if (mode !== "local") return patchSolves(new Map([[id, patch]]));
  const solves = getSolves();
  const idx = solves.findIndex((s) => s.id === id);
  if (idx >= 0) {
    solves[idx] = { ...solves[idx], ...patch };
    writeSolvesWithQuotaFallback(solves);
  }
}

/** Merge fields into several stored solves at once (one write) — solves gone meanwhile are skipped. */
export function patchSolves(patches: ReadonlyMap<string, Partial<Omit<SolveRecord, "id">>>): void {
  if (patches.size === 0) return;
  if (mode === "unavailable") return;
  if (mode === "idb") {
    let changed = false;
    cache = cache.map((s) => {
      const p = patches.get(s.id);
      if (!p) return s;
      changed = true;
      markPut(s.id);
      return { ...s, ...p };
    });
    if (patchedDuringReplace) for (const [id, p] of patches) patchedDuringReplace.set(id, { ...patchedDuringReplace.get(id), ...p });
    if (changed) flush();
    return;
  }
  writeSolvesWithQuotaFallback(getSolves().map((s) => (patches.has(s.id) ? { ...s, ...patches.get(s.id) } : s)));
}

function removeWhere(gone: (s: SolveRecord) => boolean): void {
  if (mode === "unavailable") return;
  const ids = cache.filter(gone).map((s) => s.id);
  if (!ids.length) return;
  cache = cache.filter((s) => !gone(s));
  for (const id of ids) {
    orders.delete(id);
    toPut.delete(id);
    toRemove.add(id);
  }
  flush();
}

export function deleteSolve(id: string): void {
  if (mode !== "local") return removeWhere((s) => s.id === id);
  writeSolvesWithQuotaFallback(getSolves().filter((s) => s.id !== id));
}

export function clearSolvesForSession(sessionId: string): void {
  if (mode !== "local") return removeWhere((s) => s.sessionId === sessionId);
  writeSolvesWithQuotaFallback(getSolves().filter((s) => s.sessionId !== sessionId));
}

/** Settings → Clear all solve history: every solve and session. Rejects (nothing removed) if IndexedDB couldn't be cleared. */
export async function clearSolveHistory(): Promise<void> {
  if (mode === "unavailable") throw new Error("solves unavailable");
  if (mode === "idb") {
    await replaceAllSolves([]);
    await enqueue((d) => d.clearTracks()).catch((err) => console.error("act: gyro tracks couldn't be cleared", err));
  }
  localStorage.removeItem(SOLVES_KEY);
  localStorage.removeItem(OLD_SOLVES_KEY);
  localStorage.removeItem(SESSIONS_KEY);
}

// ─── Sessions ───

/**
 * Backfills fields that didn't exist on StoredSession before per-session
 * settings were added — sessions created by an older build of this app are
 * still sitting in localStorage without `inputMethod`/`startingStage`.
 * Without this, a legacy session's `startingStage` reads as `undefined`,
 * which fails the `=== "scratch"` check wherever it's used and silently
 * routes every attempt into the manual-setup flow (no scramble ever
 * generated) instead of its original scratch behavior.
 */
function normalizeSession(session: StoredSession): StoredSession {
  return {
    ...session,
    inputMethod: session.inputMethod ?? "cube",
    startingStage: session.startingStage ?? "scratch",
    solveMethod: session.solveMethod ?? "CFOP",
    customInspectionSeconds: session.customInspectionSeconds ?? 15,
    moveCountOnly: session.moveCountOnly ?? false,
  };
}

export function getSessions(): StoredSession[] {
  const raw = readJson<StoredSession[]>(SESSIONS_KEY, []);
  const normalized = raw.map(normalizeSession);
  // Self-heal storage once so a direct localStorage export (SettingsPage's
  // backup) and future reads don't keep tripping over the same legacy gap.
  const changed = normalized.some(
    (s, i) =>
      s.inputMethod !== raw[i].inputMethod ||
      s.startingStage !== raw[i].startingStage ||
      s.solveMethod !== raw[i].solveMethod ||
      s.customInspectionSeconds !== raw[i].customInspectionSeconds ||
      s.moveCountOnly !== raw[i].moveCountOnly
  );
  if (changed) writeJson(SESSIONS_KEY, normalized);
  return normalized;
}

export function saveSession(session: StoredSession): void {
  const sessions = getSessions();
  const idx = sessions.findIndex((s) => s.id === session.id);
  if (idx >= 0) sessions[idx] = session;
  else sessions.push(session);
  writeJson(SESSIONS_KEY, sessions);
}

export function deleteSession(id: string): void {
  writeJson(
    SESSIONS_KEY,
    getSessions().filter((s) => s.id !== id)
  );
}

/** Delete a session and every solve recorded under it — the two are always removed together, there's no orphaned-solve state to preserve. */
export function deleteSessionAndSolves(id: string): void {
  deleteSession(id);
  clearSolvesForSession(id);
}

export function updateSession(id: string, patch: Partial<Omit<StoredSession, "id">>): void {
  const sessions = getSessions();
  const idx = sessions.findIndex((s) => s.id === id);
  if (idx >= 0) {
    sessions[idx] = { ...sessions[idx], ...patch };
    writeJson(SESSIONS_KEY, sessions);
  }
}

/** Create a puzzle's default session if it has none, return its id. */
export function ensureDefaultSession(puzzle: Puzzle = "3x3"): string {
  const sessions = getSessions();
  const existing = sessions.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME && puzzleOf(s) === puzzle);
  if (existing) return existing.id;
  const session: StoredSession = {
    id: crypto.randomUUID(),
    name: puzzle === "3x3" ? "Main" : `Main ${puzzle}`,
    ...(puzzle === "3x3" ? {} : { puzzle }),
    inspectionMode: "wca",
    customInspectionSeconds: 15,
    inputMethod: "cube",
    startingStage: "scratch",
    solveMethod: "CFOP",
    moveCountOnly: false,
  };
  saveSession(session);
  return session.id;
}

/**
 * Fixed-name session that pasted/reused scrambles are routed into, so they
 * never mix into whichever session is currently active — mirrors the old
 * app's ensureCustomScrambleSession(). Found by name (not a flag) so it
 * round-trips through the plain export/import JSON backup unchanged.
 */
export const CUSTOM_SCRAMBLES_SESSION_NAME = "Custom Scrambles";

export function ensureCustomScramblesSession(): string {
  const existing = getSessions().find((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME);
  if (existing) return existing.id;
  const session: StoredSession = {
    id: crypto.randomUUID(),
    name: CUSTOM_SCRAMBLES_SESSION_NAME,
    inspectionMode: "wca",
    customInspectionSeconds: 15,
    inputMethod: "cube",
    startingStage: "scratch",
    solveMethod: "CFOP",
    moveCountOnly: false,
  };
  saveSession(session);
  return session.id;
}
