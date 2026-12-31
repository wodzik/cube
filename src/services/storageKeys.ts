/**
 * Every localStorage key act uses, declared once, and the backup built on them.
 *
 * Adding a key: declare it here (a test fails on any `nact_…` / `alg_…` /
 * `attack_sessions_…` literal in src/ that isn't). `backup: true` for the
 * user's data and settings, false for view state and bookkeeping that a fresh
 * browser can rebuild. Keys keep the `nact_` prefix (ADR 2).
 *
 * Backup file (version 2): `{ format: "act-backup", version: 2, entries }`,
 * each entry the key's raw stored string, so values that aren't JSON (the
 * theme, a mode name) survive. Older backups (a flat object of parsed JSON
 * values) still import.
 */

interface KeyDecl {
  /** The whole key, or its fixed start when `prefix` (`alg_group_` + group id). */
  key: string;
  prefix?: true;
  backup: boolean;
}

const KEYS: readonly KeyDecl[] = [
  // ─── Solves ───
  { key: "nact_solves_v2", backup: true },
  // Builds before the compact shape (merged into nact_solves_v2 on read — an old backup still imports).
  { key: "nact_solves", backup: true },
  // Solves moved to IndexedDB (ADR 8): when; from then on the two keys above are a frozen copy.
  { key: "nact_solves_in_idb", backup: false },
  // A backup entry, not a localStorage key: the gyro tracks in IndexedDB (written and read by services/backup).
  { key: "nact_gyro_tracks", backup: false },
  { key: "nact_sessions", backup: true },
  { key: "nact_next_scramble", backup: false },
  // The puzzle the app is on (3x3 / 2x2).
  { key: "nact_puzzle", backup: false },
  { key: "nact_solve_list_page_size", backup: false },
  { key: "nact_split_goals", backup: true },

  // ─── Algorithms (overlays over bundled sets, ADR 5) ───
  { key: "nact_alg_groups", backup: true },
  { key: "alg_group_", prefix: true, backup: true },
  { key: "alg_subgroup_", prefix: true, backup: true },
  { key: "nact_alg_orphans", backup: true },
  // Weak cases: when each comes back (caseReviewStore).
  { key: "nact_case_reviews", backup: true },
  // To learn: the cases on it and the detours counted towards it (toLearnStore); the note after a solve.
  { key: "nact_to_learn", backup: true },
  { key: "nact_detour_note", backup: true },
  { key: "nact_drill_order", backup: true },
  { key: "nact_case_setup", backup: true },
  { key: "nact_default_choices", backup: true },
  { key: "nact_tried_algs", backup: true },
  { key: "nact_centers_tracking_", prefix: true, backup: true },
  { key: "attack_sessions_", prefix: true, backup: true },
  { key: "nact_attack_order_", prefix: true, backup: true },
  { key: "nact_attack_history_page_size", backup: false },
  // Migration bookkeeping: an import re-runs the migration instead.
  { key: "nact_alg_storage_v2", backup: false },
  // Removed at start (algGroupRegistry): a copy older builds kept.
  { key: "nact_alg_storage_v1_backup", backup: false },
  { key: "nact_seen_data_version", backup: false },

  // ─── Trainers ───
  { key: "nact_trainers", backup: true },
  { key: "nact_trainers_2x2", backup: true },
  { key: "nact_trainer_attempts", backup: true },
  { key: "nact_trainer_ladder", backup: true },

  // ─── Recognition ───
  { key: "nact_recognition", backup: true },
  { key: "nact_recognition_results", backup: true },
  { key: "nact_recognition_2x2", backup: true },
  { key: "nact_recognition_results_2x2", backup: true },

  // ─── Blindfolded ───
  { key: "nact_bld", backup: true },
  { key: "nact_bld_mode", backup: true },
  { key: "nact_bld_times", backup: true },
  { key: "nact_bld_letters", backup: true },
  { key: "nact_bld_letter_times", backup: true },
  { key: "nact_bld_setups", backup: true },
  { key: "nact_bld_setup_times", backup: true },
  { key: "nact_bld_2x2", backup: true },
  { key: "nact_bld_times_2x2", backup: true },

  // ─── Versus ───
  { key: "nact_versus_names", backup: true },
  { key: "nact_versus_players", backup: true },
  { key: "nact_versus_mode", backup: true },
  { key: "nact_versus_cases", backup: true },
  { key: "nact_versus_mode_2x2", backup: true },
  { key: "nact_versus_cases_2x2", backup: true },

  // ─── Cubes and settings ───
  { key: "nact_cubes", backup: true },
  { key: "nact_cube_look", backup: true },
  { key: "nact_logos", backup: true },
  { key: "nact_theme", backup: true },
  { key: "nact_solve_animation", backup: true },
  { key: "nact_season", backup: true },
  { key: "nact_turn_arrows", backup: true },
  { key: "nact_turn_arrows_shape", backup: true },
  { key: "nact_gyro", backup: true },
  { key: "nact_gyro_smoothing", backup: true },
  { key: "nact_rotations", backup: true },
  { key: "nact_share_rotations", backup: true },
  { key: "nact_move_reading", backup: true },
  { key: "nact_mask_moves", backup: true },
  { key: "nact_turning_hand", backup: true },
  { key: "nact_cost_weights", backup: true },
  { key: "nact_chart_shown", backup: true },
  { key: "nact_phone_solve_show", backup: true },
  { key: "nact_phone_solve_summary", backup: true },
  { key: "nact_chart_range", backup: true },
  { key: "nact_replay_gyro", backup: true },
  { key: "nact_edge_view", backup: true },
  { key: "nact_edge_whole", backup: true },
  // Per page and bucket (`…_solve_f2l`), and the older shared forms (`…_f2l`, the bare stem).
  { key: "nact_view_back_stickers", backup: true },
  { key: "nact_view_back_stickers_", prefix: true, backup: true },
  { key: "nact_view_flat_view", backup: true },
  { key: "nact_view_flat_view_", prefix: true, backup: true },
  { key: "nact_view_back_view_", prefix: true, backup: true },
  { key: "nact_view_hint_elevation", backup: true },
  { key: "nact_trainer_back_stickers", backup: true },
  { key: "nact_trainer_flat_view", backup: true },

  // ─── View state ───
  { key: "nact_last_view_practice", backup: false },
  { key: "nact_last_view_practice_2x2", backup: false },
  { key: "nact_last_view_attack", backup: false },
  { key: "nact_last_view_attack_2x2", backup: false },
  { key: "nact_last_view_academy", backup: false },
  { key: "nact_academy_selected", backup: false },
  // Builds before the tour: the guides opened on the first visit.
  { key: "nact_academy_onboarding_seen", backup: false },
  { key: "nact_academy_tour_seen", backup: false },
  // The first solve: stages done, algorithms got (services/academyProgress).
  { key: "nact_academy_path", backup: true },
  { key: "nact_academy_path_2x2", backup: true },
  { key: "nact_academy_stage_note_read", backup: false },
  { key: "nact_solve_chart_width", backup: false },
  { key: "nact_side_chart_width", backup: false },
];

const SOLVES_KEYS = ["nact_solves_v2", "nact_solves"];

function declOf(key: string): KeyDecl | undefined {
  return KEYS.find((d) => (d.prefix ? key.startsWith(d.key) : key === d.key));
}

export function isDeclared(key: string): boolean {
  return declOf(key) !== undefined;
}

export function isBackedUp(key: string): boolean {
  return declOf(key)?.backup ?? false;
}

export interface BackupFile {
  format: "act-backup";
  version: 2;
  entries: Record<string, string>;
}

export function exportBackup(storage: Storage = localStorage): BackupFile {
  const entries: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !isBackedUp(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) entries[key] = value;
  }
  return { format: "act-backup", version: 2, entries };
}

/** The backup entry carrying the gyro tracks (from IndexedDB; `{ id: base64 }` as JSON). */
export const GYRO_TRACKS_ENTRY = "nact_gyro_tracks";

/** A version-2 backup's gyro-track entry, if it has one. */
export function gyroTracksOf(data: unknown): string | null {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  if (obj.format !== "act-backup" || !obj.entries || typeof obj.entries !== "object") return null;
  const v = (obj.entries as Record<string, unknown>)[GYRO_TRACKS_ENTRY];
  return typeof v === "string" ? v : null;
}

/** Whether a backup file carries a solve history (either key; version 2 or older). */
export function backupHasSolves(data: unknown): boolean {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return false;
  const obj = data as Record<string, unknown>;
  const entries = obj.format === "act-backup" && obj.entries && typeof obj.entries === "object" ? (obj.entries as Record<string, unknown>) : obj;
  return SOLVES_KEYS.some((key) => key in entries);
}

/** A backup's solves entries (raw stored strings) and the backup without them — solves in IndexedDB are imported there (ADR 8). */
export function splitSolves(data: unknown): { solves: { v2?: string; old?: string }; rest: unknown } {
  if (!backupHasSolves(data)) return { solves: {}, rest: data };
  const obj = data as Record<string, unknown>;
  const v2 = obj.format === "act-backup";
  // A version this build can't read: left whole, for importBackup to refuse.
  if (v2 && obj.version !== 2) return { solves: {}, rest: data };
  const entries = (v2 ? obj.entries : obj) as Record<string, unknown>;
  const raw = (key: string) => (key in entries ? (v2 ? (entries[key] as string) : JSON.stringify(entries[key])) : undefined);
  const without = Object.fromEntries(Object.entries(entries).filter(([key]) => !SOLVES_KEYS.includes(key)));
  return { solves: { v2: raw("nact_solves_v2"), old: raw("nact_solves") }, rest: v2 ? { ...obj, entries: without } : without };
}

/**
 * Writes a backup's backed-up keys into storage (keys not in the file are left
 * alone). Accepts a version-2 file or an older flat backup; throws on anything
 * else. Returns how many keys were written.
 */
export function importBackup(data: unknown, storage: Storage = localStorage): number {
  if (data === null || typeof data !== "object" || Array.isArray(data)) throw new Error("Not an act backup");
  const obj = data as Record<string, unknown>;

  let entries: [string, string][];
  if (obj.format === "act-backup") {
    if (obj.version !== 2 || obj.entries === null || typeof obj.entries !== "object") {
      throw new Error(`Unsupported act backup version: ${String(obj.version)}`);
    }
    entries = Object.entries(obj.entries as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    );
  } else {
    // Before version 2: each value was stored parsed (unparsable ones were dropped).
    entries = Object.entries(obj).map(([k, v]) => [k, JSON.stringify(v)]);
  }

  const imported = entries.filter(([key]) => isBackedUp(key));
  // A backup's solve history replaces the current one under either key (old backups: nact_solves).
  const touched = new Set(imported.map(([key]) => key));
  if (imported.some(([key]) => SOLVES_KEYS.includes(key))) for (const key of SOLVES_KEYS) touched.add(key);
  // All or nothing: if a write fails (quota), every key goes back as it was.
  const before = [...touched].map((key) => [key, storage.getItem(key)] as const);
  for (const key of SOLVES_KEYS) if (touched.has(key)) storage.removeItem(key);

  let written = 0;
  try {
    for (const [key, value] of imported) {
      storage.setItem(key, value);
      written++;
    }
  } catch (err) {
    for (const [key] of before) storage.removeItem(key); // make room first
    for (const [key, value] of before) {
      try {
        if (value !== null) storage.setItem(key, value);
      } catch (restoreErr) {
        console.error(`importBackup: couldn't put ${key} back`, restoreErr);
      }
    }
    throw err;
  }
  return written;
}
