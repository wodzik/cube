/**
 * Persistent storage for speed solve data, no backend. Solves live in
 * IndexedDB (ADR 8) — all of them in memory from the start (initSolveStore,
 * before the first render), so reading stays synchronous; each change is
 * written in the background, one record at a time. Until they've been moved
 * there (or when IndexedDB can't be used) they stay in localStorage as
 * before. Sessions stay in localStorage.
 * No React hooks.
 */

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

/** Set once the solves have been copied to IndexedDB (and checked): from then on it's the only copy that changes. */
const MOVED_KEY = "nact_solves_in_idb";

let mode: "local" | "idb" = "local";
let disk: SolveDisk | null = null;
/** Every solve, oldest first (idb mode). */
let cache: SolveRecord[] = [];
/** Each solve's position on disk (SolveRow.order). */
let orders = new Map<string, number>();
let lastOrder = -1;
let pending: Promise<void> = Promise.resolve();
let channel: BroadcastChannel | null = null;

const rowOf = (solve: SolveRecord): SolveRow => {
  let order = orders.get(solve.id);
  if (order === undefined) {
    order = ++lastOrder;
    orders.set(solve.id, order);
  }
  return { id: solve.id, order, solve: compactSolve(solve) };
};

function takeRows(rows: SolveRow[]): void {
  cache = rows.map((r) => hydrateSolve(r.solve as StoredSolveRecord));
  orders = new Map(rows.map((r) => [r.id, r.order]));
  lastOrder = rows.reduce((m, r) => Math.max(m, r.order), -1);
}

function takeList(solves: SolveRecord[]): SolveRow[] {
  cache = solves;
  orders = new Map();
  lastOrder = -1;
  return solves.map(rowOf);
}

/** Write in the background, in order; other tabs hear about it once it's on disk. */
function persist(job: (d: SolveDisk) => Promise<void>): void {
  const d = disk!;
  pending = pending
    .then(() => job(d))
    .then(() => channel?.postMessage("changed"))
    .catch((err) => console.error("act: a solve change couldn't be saved to IndexedDB", err));
}

/**
 * Before the first render: the solves from IndexedDB into memory — moved there
 * from localStorage first, the first time (copied, read back and checked; the
 * localStorage keys are left as they were). If IndexedDB can't be opened or the
 * copy doesn't check out, they stay in localStorage (and the move is tried again
 * next start).
 */
export async function initSolveStore({ openDisk = () => openSolveDisk() }: { openDisk?: () => Promise<SolveDisk> } = {}): Promise<void> {
  try {
    const d = await openDisk();
    if (localStorage.getItem(MOVED_KEY) === null) {
      const rows = takeList(readLocal().solves);
      await d.replaceAll(rows);
      const back = await d.loadAll();
      if (back.length !== rows.length || back.some((r, i) => r.id !== rows[i].id)) throw new Error("the IndexedDB copy doesn't match");
      localStorage.setItem(MOVED_KEY, new Date().toISOString());
      // Ask the browser not to evict the site's data when space runs short (Chrome decides by itself, Firefox may ask).
      void navigator.storage?.persist?.().catch(() => undefined);
    }
    takeRows(await d.loadAll());
    disk = d;
    mode = "idb";
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel("nact_solves");
      // Another tab saved a change: read them all again (about a megabyte — rare).
      channel.onmessage = () => void d.loadAll().then(takeRows).catch(() => undefined);
    }
  } catch (err) {
    console.warn("act: solves stay in localStorage", err);
    mode = "local";
    disk = null;
    cache = [];
  }
}

/** Where the solves are kept now. */
export const solveStorageMode = () => mode;

/** Resolves once every change so far is on disk. */
export const whenSolvesSaved = () => pending;

/** The backup's solves entry (the raw value it stores under nact_solves_v2), when they're in IndexedDB; null: take localStorage's. */
export function solvesBackupEntry(): string | null {
  return mode === "idb" ? JSON.stringify(cache.map(compactSolve)) : null;
}

/** After a backup was imported into localStorage: its solves replace IndexedDB's. */
export async function reloadSolvesFromStorage(): Promise<void> {
  if (mode !== "idb") return;
  const rows = takeList(readLocal().solves);
  persist((d) => d.replaceAll(rows));
  await pending;
}

/** Tests: a fresh page load (module state gone, storage kept). */
export function resetSolveStoreForTests(): void {
  channel?.close();
  channel = null;
  mode = "local";
  disk = null;
  cache = [];
  orders = new Map();
  lastOrder = -1;
  pending = Promise.resolve();
  healFailed = false;
}

export function getSolves(): SolveRecord[] {
  return mode === "idb" ? cache.slice() : getLocalSolves();
}

export function getSolvesForSession(sessionId: string): SolveRecord[] {
  return getSolves().filter((s) => s.sessionId === sessionId);
}

/** Save a new solve. Returns how many of the oldest solves had to go to make room (0: none), or null if it couldn't be saved at all. */
export function saveSolve(solve: SolveRecord): Dropped {
  if (mode === "idb") {
    cache = [...cache, solve];
    const row = rowOf(solve);
    persist((d) => d.put([row]));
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
  if (mode === "idb") return patchSolves(new Map([[id, patch]]));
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
  if (mode === "idb") {
    const changed: SolveRecord[] = [];
    cache = cache.map((s) => {
      const p = patches.get(s.id);
      if (!p) return s;
      const next = { ...s, ...p };
      changed.push(next);
      return next;
    });
    const rows = changed.map(rowOf);
    if (rows.length) persist((d) => d.put(rows));
    return;
  }
  writeSolvesWithQuotaFallback(getSolves().map((s) => (patches.has(s.id) ? { ...s, ...patches.get(s.id) } : s)));
}

function removeWhere(gone: (s: SolveRecord) => boolean): void {
  const ids = cache.filter(gone).map((s) => s.id);
  if (!ids.length) return;
  cache = cache.filter((s) => !gone(s));
  for (const id of ids) orders.delete(id);
  persist((d) => d.remove(ids));
}

export function deleteSolve(id: string): void {
  if (mode === "idb") return removeWhere((s) => s.id === id);
  writeSolvesWithQuotaFallback(getSolves().filter((s) => s.id !== id));
}

export function clearSolvesForSession(sessionId: string): void {
  if (mode === "idb") return removeWhere((s) => s.sessionId === sessionId);
  writeSolvesWithQuotaFallback(getSolves().filter((s) => s.sessionId !== sessionId));
}

/** Settings → Clear all solve history: every solve and session. */
export function clearSolveHistory(): void {
  if (mode === "idb") {
    takeList([]);
    persist((d) => d.replaceAll([]));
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

/** Create a default session if none exist, return its id. */
export function ensureDefaultSession(): string {
  const sessions = getSessions();
  const existing = sessions.find((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME);
  if (existing) return existing.id;
  const session: StoredSession = {
    id: crypto.randomUUID(),
    name: "Main",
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
