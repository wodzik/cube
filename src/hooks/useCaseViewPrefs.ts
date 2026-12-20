/**
 * Back-stickers / flat-view preferences for the big training cube views.
 *
 * Remembered PER PAGE (each page passes its `scope`: "solve", "practice",
 * "attack", "academy", "trainer") — toggling on one page never changes
 * another; each view stays the way it was left. Within a page there are
 * still two buckets:
 *   - "f2l"   — F2L contexts, where seeing the hidden faces matters most.
 *               Defaults ON.
 *   - "other" — everything else (OLL/PLL drills, cross/roux trainers, full
 *               solves). Defaults OFF — occasionally useful, so the toggles
 *               are still there.
 *
 * The hint-sticker distance stays a single global value — it's an
 * aesthetic preference, not a per-drill one.
 */

import { useCallback, useEffect, useState } from "react";

type Pref = "backStickers" | "flatView";
type Bucket = "f2l" | "other";
export const CASE_VIEW_SCOPES = ["solve", "practice", "attack", "academy", "trainer"] as const;
export type CaseViewScope = (typeof CASE_VIEW_SCOPES)[number];

const KEY_STEMS: Record<Pref, string> = {
  backStickers: "nact_view_back_stickers",
  flatView: "nact_view_flat_view",
};

function key(pref: Pref, scope: CaseViewScope, bucket: Bucket): string {
  return `${KEY_STEMS[pref]}_${scope}_${bucket}`;
}

// Earlier revisions stored one app-wide value per bucket (and before that,
// trainer-only keys) — carry an existing choice over as the per-page seed.
const SHARED_KEYS: Record<Pref, Record<Bucket, string>> = {
  backStickers: { f2l: "nact_view_back_stickers_f2l", other: "nact_view_back_stickers_other" },
  flatView: { f2l: "nact_view_flat_view_f2l", other: "nact_view_flat_view_other" },
};
const LEGACY_F2L_KEYS: Record<Pref, string> = {
  backStickers: "nact_trainer_back_stickers",
  flatView: "nact_trainer_flat_view",
};

// How far the hint stickers float from the cube, in Cube3D elevation units
// (main stickers sit at 0.503; the library's "auto" default is 1.45). One
// global value — the preferred distance is an aesthetic choice, not a
// per-drill one.
const ELEVATION_KEY = "nact_view_hint_elevation";
export const DEFAULT_HINT_ELEVATION = 1.45;
export const MIN_HINT_ELEVATION = 0.6;
export const MAX_HINT_ELEVATION = 3;

function loadElevation(): number {
  const stored = Number(localStorage.getItem(ELEVATION_KEY));
  return Number.isFinite(stored) && stored >= MIN_HINT_ELEVATION && stored <= MAX_HINT_ELEVATION
    ? stored
    : DEFAULT_HINT_ELEVATION;
}

/**
 * Back view — a second camera showing the three hidden faces (cubing.js
 * `backView`): two cubes side by side, or a small inset in the corner.
 * Remembered per page like the toggles above; default off. Back stickers and
 * the back view are alternatives — turning one on turns the other off.
 */
export type BackView = "none" | "top-right" | "side-by-side";
const BACK_VIEWS: readonly BackView[] = ["none", "top-right", "side-by-side"];
const BACK_MODES = ["none", "stickers", "side-by-side", "top-right"] as const;
const backViewKey = (scope: CaseViewScope, bucket: Bucket): string => `nact_view_back_view_${scope}_${bucket}`;

function loadBackView(scope: CaseViewScope, bucket: Bucket): BackView {
  const stored = localStorage.getItem(backViewKey(scope, bucket));
  return BACK_VIEWS.includes(stored as BackView) ? (stored as BackView) : "none";
}

function load(pref: Pref, scope: CaseViewScope, bucket: Bucket): boolean {
  const stored = localStorage.getItem(key(pref, scope, bucket));
  if (stored !== null) return stored === "true";
  const shared = localStorage.getItem(SHARED_KEYS[pref][bucket]);
  if (shared !== null) return shared === "true";
  if (bucket === "f2l") {
    const legacy = localStorage.getItem(LEGACY_F2L_KEYS[pref]);
    if (legacy !== null) return legacy === "true";
    return true;
  }
  return false;
}

export interface CaseViewPrefs {
  backStickers: boolean;
  flatView: boolean;
  /** Distance of the floating hint stickers from the cube (Cube3D elevation units). */
  hintElevation: number;
  backView: BackView;
  /** One button: off → back stickers → back view → back view (corner) → off. */
  cycleBackMode: () => void;
  toggleFlatView: () => void;
  setHintElevation: (value: number) => void;
}

export function useCaseViewPrefs(isF2l: boolean, scope: CaseViewScope): CaseViewPrefs {
  const bucket: Bucket = isF2l ? "f2l" : "other";
  const [backStickers, setBackStickers] = useState(() => load("backStickers", scope, bucket));
  const [flatView, setFlatView] = useState(() => load("flatView", scope, bucket));
  const [hintElevation, setHintElevationState] = useState(loadElevation);
  const [backView, setBackView] = useState(() => loadBackView(scope, bucket));

  // Re-read when the page switches context (e.g. Practice going OLL -> F2L).
  useEffect(() => {
    setBackStickers(load("backStickers", scope, bucket));
    setFlatView(load("flatView", scope, bucket));
    setBackView(loadBackView(scope, bucket));
  }, [scope, bucket]);

  const saveBackView = useCallback(
    (next: BackView) => {
      localStorage.setItem(backViewKey(scope, bucket), next);
      setBackView(next);
    },
    [scope, bucket],
  );
  const saveBackStickers = useCallback(
    (next: boolean) => {
      localStorage.setItem(key("backStickers", scope, bucket), String(next));
      setBackStickers(next);
    },
    [scope, bucket],
  );

  // Back stickers and the back view are alternatives, cycled by one button.
  const cycleBackMode = useCallback(() => {
    const current = backView !== "none" ? backView : backStickers ? "stickers" : "none";
    const next = BACK_MODES[(BACK_MODES.indexOf(current) + 1) % BACK_MODES.length];
    saveBackStickers(next === "stickers");
    saveBackView(next === "stickers" ? "none" : next);
  }, [backStickers, backView, saveBackStickers, saveBackView]);

  const toggleFlatView = useCallback(() => {
    setFlatView((v) => {
      const next = !v;
      localStorage.setItem(key("flatView", scope, bucket), String(next));
      return next;
    });
  }, [scope, bucket]);

  const setHintElevation = useCallback((value: number) => {
    localStorage.setItem(ELEVATION_KEY, String(value));
    setHintElevationState(value);
  }, []);

  // Stored values from before these became exclusive: the back view wins.
  const shownBackStickers = backStickers && backView === "none";
  return { backStickers: shownBackStickers, flatView, hintElevation, backView, cycleBackMode, toggleFlatView, setHintElevation };
}

/** Every storage key this hook can write — for the backup's declarations (services/storageKeys) to be checked against. */
export function caseViewPrefKeys(): string[] {
  const keys = [ELEVATION_KEY];
  for (const scope of CASE_VIEW_SCOPES)
    for (const bucket of ["f2l", "other"] as const) keys.push(key("backStickers", scope, bucket), key("flatView", scope, bucket), backViewKey(scope, bucket));
  return keys;
}
