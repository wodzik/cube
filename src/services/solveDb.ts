/**
 * Solves in IndexedDB (ADR 8): one record per solve, in the compact shape
 * solveStore writes (`StoredSolveRecord`), with `order` — the position in the
 * list, oldest first (ids are random, and old solves have no real date to
 * sort by). solveStore keeps them all in memory; this is only the disk.
 */

const DB_NAME = "nact";
const DB_VERSION = 1;
const STORE = "solves";

export interface SolveRow<T = unknown> {
  id: string;
  order: number;
  solve: T;
}

/** What solveStore needs of the disk — IndexedDB in the app, the same in tests (fake-indexeddb). */
export interface SolveDisk {
  /** Every row, in `order`. */
  loadAll(): Promise<SolveRow[]>;
  put(rows: readonly SolveRow[]): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
  /** Everything gone, then `rows` — in one transaction. */
  replaceAll(rows: readonly SolveRow[]): Promise<void>;
  /** The database didn't exist before this open (a first start, or it was wiped). */
  readonly created: boolean;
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
  const first = await open(factory, closed);
  db = first.db;
  const conn = async () => (db ??= (await open(factory, closed)).db);
  const write = async (fn: (store: IDBObjectStore) => void) => {
    const tx = (await conn()).transaction(STORE, "readwrite");
    fn(tx.objectStore(STORE));
    await done(tx);
  };
  return {
    created: first.created,
    loadAll: async () => {
      const store = (await conn()).transaction(STORE, "readonly").objectStore(STORE);
      return new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as SolveRow[]).sort((a, b) => a.order - b.order));
        req.onerror = () => reject(req.error);
      });
    },
    put: (rows) => write((s) => rows.forEach((r) => s.put(r))),
    remove: (ids) => write((s) => ids.forEach((id) => s.delete(id))),
    replaceAll: (rows) =>
      write((s) => {
        s.clear();
        rows.forEach((r) => s.put(r));
      }),
  };
}
