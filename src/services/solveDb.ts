/**
 * Solves in IndexedDB (ADR 8): one record per solve, in the compact shape
 * solveStore writes (`StoredSolveRecord`), with `order` — the position in the
 * list, oldest first (ids are random, and old solves have no real date to
 * sort by). solveStore keeps them all in memory; this is only the disk.
 */

const DB_NAME = "nact";
const DB_VERSION = 3; // 2: the meta store; 3: gyro tracks
const STORE = "solves";
/** One record, "moved": written with the copy from localStorage (see SolveMeta). */
const META = "meta";
/** Gyro tracks (GLOSSARY): a solve's id → its encoded orientations (cubecore encodeOrientations); read only for a replay. */
const TRACKS = "gyro";
const MOVED = "moved";

/** The move from localStorage, as IndexedDB knows it (its presence: the copy is complete). */
export interface SolveMeta {
  at: string;
  /** The ids of localStorage's copy already taken in — any others there are new (an older build's tab). */
  taken: string[];
}

export interface SolveRow<T = unknown> {
  id: string;
  order: number;
  solve: T;
}

/** What solveStore needs of the disk — IndexedDB in the app, the same in tests (fake-indexeddb). */
export interface SolveDisk {
  /** Every row, in `order`. */
  loadAll(): Promise<SolveRow[]>;
  /** With `meta`: written in the same transaction. */
  put(rows: readonly SolveRow[], meta?: SolveMeta): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
  /** Everything gone, then `rows` (and `meta`, if given) — in one transaction. */
  replaceAll(rows: readonly SolveRow[], meta?: SolveMeta): Promise<void>;
  /** null: no record of a move here (a first start, the database wiped, or one from before records). */
  loadMeta(): Promise<SolveMeta | null>;
  /** Both stores emptied, in one transaction. */
  reset(): Promise<void>;
  /** A solve's gyro track (bytes), or null. */
  getTrack(id: string): Promise<Uint8Array | null>;
  putTrack(id: string, bytes: Uint8Array): Promise<void>;
  /** Every gyro track (for a backup). */
  allTracks(): Promise<Map<string, Uint8Array>>;
  clearTracks(): Promise<void>;
  /**
   * Every gyro track whose solve is neither on disk nor among `alsoKeep` (this tab's solves in memory, maybe not
   * written yet) deleted — in one transaction, so a solve another tab writes meanwhile keeps its. Not covered: a solve
   * another tab holds whose own write failed and waits for a retry (its track goes; the solve stays).
   */
  pruneTracks(alsoKeep: ReadonlySet<string>): Promise<void>;
  /** A restore of a deleted database is owed (its last try failed). */
  readonly restoreOwed: boolean;
  /** Connected, and any restore owed done (rejects if it isn't). */
  ensure(): Promise<void>;
  /**
   * What to write when the database is found deleted while in use (its next use creates it again):
   * written first, in one transaction, before that use (and again by later ones until it succeeds).
   */
  restoreWith: (() => { rows: SolveRow[]; meta: SolveMeta }) | null;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });

function open(factory: IDBFactory, onClosed: () => void): Promise<{ db: IDBDatabase; created: boolean }> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    let created = false;
    req.onupgradeneeded = (e) => {
      created = e.oldVersion === 0;
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
      if (!req.result.objectStoreNames.contains(META)) req.result.createObjectStore(META);
      if (!req.result.objectStoreNames.contains(TRACKS)) req.result.createObjectStore(TRACKS);
    };
    req.onsuccess = () => {
      // A newer build upgrading the database: let it. The next use opens it again (this version — that fails if it was upgraded).
      req.result.onversionchange = () => {
        req.result.close();
        onClosed();
      };
      req.result.onclose = onClosed;
      resolve({ db: req.result, created });
    };
    req.onerror = () => reject(req.error);
    // Blocked (an older tab still has it open): wait — it closes on versionchange; solveStore's timeout bounds the wait.
  });
}

/** The app's disk; rejects when IndexedDB can't be opened. */
export async function openSolveDisk(factory: IDBFactory = indexedDB): Promise<SolveDisk> {
  let db: IDBDatabase | null = null;
  const closed = () => {
    db = null;
  };
  db = (await open(factory, closed)).db;
  let restoreOwed = false;
  const conn = async () => {
    if (db && !restoreOwed) return db;
    if (!db) {
      const again = await open(factory, closed);
      db = again.db;
      if (again.created) restoreOwed = true; // deleted while the app was open
    }
    if (restoreOwed && disk.restoreWith) {
      const { rows, meta } = disk.restoreWith();
      const tx = db.transaction([STORE, META], "readwrite");
      rows.forEach((r) => tx.objectStore(STORE).put(r));
      tx.objectStore(META).put(meta, MOVED);
      await done(tx);
      restoreOwed = false;
    }
    return db;
  };
  const write = async (fn: (store: IDBObjectStore) => void, meta?: SolveMeta) => {
    const tx = (await conn()).transaction(meta ? [STORE, META] : STORE, "readwrite");
    fn(tx.objectStore(STORE));
    if (meta) tx.objectStore(META).put(meta, MOVED);
    await done(tx);
  };
  const disk: SolveDisk = {
    restoreWith: null,
    get restoreOwed() {
      return restoreOwed;
    },
    ensure: async () => void (await conn()),
    reset: async () => {
      const tx = (await conn()).transaction([STORE, META, TRACKS], "readwrite");
      tx.objectStore(STORE).clear();
      tx.objectStore(META).clear();
      tx.objectStore(TRACKS).clear();
      await done(tx);
    },
    loadMeta: async () => {
      const store = (await conn()).transaction(META, "readonly").objectStore(META);
      return new Promise((resolve, reject) => {
        const req = store.get(MOVED);
        req.onsuccess = () => resolve((req.result as SolveMeta | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    },
    loadAll: async () => {
      const store = (await conn()).transaction(STORE, "readonly").objectStore(STORE);
      return new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as SolveRow[]).sort((a, b) => a.order - b.order));
        req.onerror = () => reject(req.error);
      });
    },
    put: (rows, meta) => write((s) => rows.forEach((r) => s.put(r)), meta),
    // A solve's gyro track goes with it.
    remove: async (ids) => {
      const tx = (await conn()).transaction([STORE, TRACKS], "readwrite");
      ids.forEach((id) => {
        tx.objectStore(STORE).delete(id);
        tx.objectStore(TRACKS).delete(id);
      });
      await done(tx);
    },
    getTrack: async (id) => {
      const store = (await conn()).transaction(TRACKS, "readonly").objectStore(TRACKS);
      return new Promise((resolve, reject) => {
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result instanceof Uint8Array ? req.result : req.result instanceof ArrayBuffer ? new Uint8Array(req.result) : null);
        req.onerror = () => reject(req.error);
      });
    },
    putTrack: async (id, bytes) => {
      const tx = (await conn()).transaction(TRACKS, "readwrite");
      tx.objectStore(TRACKS).put(bytes, id);
      await done(tx);
    },
    allTracks: async () => {
      const store = (await conn()).transaction(TRACKS, "readonly").objectStore(TRACKS);
      return new Promise((resolve, reject) => {
        const out = new Map<string, Uint8Array>();
        const req = store.openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(out);
          if (c.value instanceof Uint8Array) out.set(String(c.key), c.value);
          c.continue();
        };
        req.onerror = () => reject(req.error);
      });
    },
    pruneTracks: async (alsoKeep) => {
      const tx = (await conn()).transaction([STORE, TRACKS], "readwrite");
      const idsReq = tx.objectStore(STORE).getAllKeys();
      idsReq.onsuccess = () => {
        const keep = new Set([...idsReq.result.map(String), ...alsoKeep]);
        const req = tx.objectStore(TRACKS).openKeyCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return;
          if (!keep.has(String(c.key))) tx.objectStore(TRACKS).delete(c.key);
          c.continue();
        };
      };
      await done(tx);
    },
    clearTracks: async () => {
      const tx = (await conn()).transaction(TRACKS, "readwrite");
      tx.objectStore(TRACKS).clear();
      await done(tx);
    },
    replaceAll: (rows, meta) =>
      write((s) => {
        s.clear();
        rows.forEach((r) => s.put(r));
      }, meta),
  };
  return disk;
}
