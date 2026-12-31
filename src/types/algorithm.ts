/**
 * Types for the algorithm training system.
 * Used by algorithmStore, algorithm training hooks, and all algorithm pages.
 */

import type { StickeringMaskOrbits, VisualizationMode } from "./cube";

export type LearningStatus = "not-started" | "learning" | "learned";

/**
 * A group id used to be a fixed union of the 7 built-in groups. It's now any
 * string — user-created groups get a generated id, the 7 built-ins keep
 * their original literal ids ("oll", "f2l-advanced", …) so existing
 * localStorage data (alg_group_{id} keys, stats, learning status) is
 * unaffected. See services/algGroupRegistry.ts for how groups are listed,
 * created, and displayed.
 */
export type AlgGroup = string;

/**
 * How a group/subgroup/case's stickering resolves — either a named
 * cubing.js scheme ("OLL" | "PLL" | "F2L" | "full" | …) or a piece-level
 * mask built from a composable checklist of predefined piece-groups (see
 * logic/maskPieceGroups.ts), with an optional hand-edited raw override that
 * wins outright when present.
 */
export type StickeringConfig =
  | { kind: "named"; value: string }
  | {
      kind: "mask";
      pieceGroups: string[];
      rawOverride?: StickeringMaskOrbits;
      /** Show centers at full color instead of the mask's usual dim — off by default (centers stay dim for orientation reference, see trainerMasks.ts). */
      showCenters?: boolean;
      /** Individually-hidden centers (ids from CENTER_GROUPS, e.g. "center-u") — override showCenters per-face, e.g. F2L-style masks that show most centers but keep the last layer fully blank. */
      hiddenCenters?: string[];
    };

/**
 * Per-group/subgroup/case display settings — what the case/subgroup card
 * and the (bigger) cube preview show. Visualization is intentionally split:
 * e.g. OLL/PLL show a compact 2D-last-layer grid on cards but a full 3D cube
 * on the practice/edit preview — stickering and camera stay shared since
 * there's rarely a reason for those to differ between the two.
 */
export interface DisplayConfig {
  stickering: StickeringConfig;
  cardVisualization: VisualizationMode;
  cubeVisualization: VisualizationMode;
  cameraLatitude: number;
  cameraLongitude: number;
}

/**
 * The 3 top-level folders the group-tab row is organized into, purely to
 * keep the tab row readable as the group count grows — not a general
 * user-extensible taxonomy. Undefined (on old data / not explicitly picked)
 * is treated as "Other".
 */
/** "2x2": the 2x2's sets — the only folder in 2x2 puzzle mode, and absent from the 3x3's. */
export type AlgCategory = "CFOP" | "Roux" | "Other" | "Blind" | "2x2";

/**
 * A clickable folder inside a group (e.g. ZBLL grouped by top-layer
 * pattern) — its own display config and its own case list. The folder
 * card's preview is rendered the exact same way a case card is: apply
 * `previewAlg`'s inverse as the setup alg.
 */
export interface AlgSubgroup {
  id: string;
  name: string;
  previewAlg: string;
  displayConfig?: Partial<DisplayConfig>;
  cases: AlgorithmCase[];
  /**
   * Whether THIS subgroup is offered as an Attack queue. Opt-in: undefined
   * (the default for every subgroup) means NOT available — unlike the
   * group-level flag below, which defaults to available. For a group with
   * subgroups, Attack availability lives here, per-subgroup, not on the
   * parent group — a "F2L" tab as a whole isn't a queue, one of its slots is.
   */
  availableInAttack?: boolean;
}

/** Registry entry describing one group — see services/algGroupRegistry.ts. */
export interface AlgGroupMeta {
  id: string;
  name: string;
  /** One of the 7 originally-hardcoded groups — kept around mostly so "delete" can refuse them. */
  isBuiltIn: boolean;
  displayConfig: DisplayConfig;
  /** Which of the 3 tab-row folders this group's tab appears under. Undefined = "Other". */
  category?: AlgCategory;
  /** Setup algorithm for this group's own card preview (tab icon, folder-grid view of a parent group) — same mechanism as a case/subgroup card. Blank = solved-cube icon. */
  previewAlg?: string;
  hasSubgroups: boolean;
  /** Present only when hasSubgroups. Cases for a subgroup-less group stay in the existing alg_group_{id} store. */
  subgroups?: AlgSubgroup[];
  /**
   * Whether this (subgroup-less) group is offered as an Attack queue.
   * Undefined defaults to true — large/complex sets (ZBLL, Advanced F2L)
   * default it false instead, but it's always user-toggleable per group.
   * MEANINGLESS when hasSubgroups — see AlgSubgroup.availableInAttack.
   */
  availableInAttack?: boolean;
}

/** Training and Attack are different practice contexts — their stats are kept separate, not pooled. */
export type AttemptSource = "training" | "attack";

/**
 * A single algorithm execution attempt.
 */
export interface AlgorithmAttempt {
  /** Execution time in seconds */
  time: number;
  /** Whether any errors were made during execution (even if corrected) */
  hadErrors: boolean;
  /** Which practice mode recorded this — absent on attempts recorded before this field existed, treated as "training" (the only mode that recorded attempts back then). */
  source?: AttemptSource;
  /**
   * Which smart cube (services/cubeRegistry short id) — stored only when it
   * changes from the previous attempt ("" = none); read with
   * caseMutations.attemptCube.
   */
  cube?: string;
  /** When it ended (epoch ms) — absent on attempts recorded before this field existed. */
  at?: number;
  /** From the case shown to the first turn — only where it was measured (drilling weak cases, the case not known beforehand). */
  recognitionMs?: number;
  /** The moves were shown on request (a drill that hides them). */
  hinted?: boolean;
  /** Made with "Set up on cube": the algorithm the moves were, not just the one asked for (algorithmTurns.algorithmMark). */
  onCube?: string;
}

/**
 * A single algorithm variant — one way to execute the case.
 */
export interface AlgorithmVariant {
  /** Unique ID: "{group}-{caseIndex}-{variantIndex}" */
  id: string;
  name: string;
  /** Algorithm in standard cube notation, e.g. "R U R' U'" */
  alg: string;
  /** Only the default variant is shown in the attack queue and case cards */
  isDefault: boolean;
  youtubeUrl?: string;
  /** Execution attempts (all recorded attempts with metadata) */
  times: AlgorithmAttempt[];
  /** WCA-style moving averages (null when not enough data) */
  ao5: number | null;
  ao12: number | null;
  ao100: number | null;
  bestTime: number | null;
  learningStatus: LearningStatus;
  /** Part of a built-in set: its name and algorithm are the bundled ones, read-only. */
  builtIn?: boolean;
  /** Its id before stable ids (list position) — only to migrate progress stored under it. */
  legacyId?: string;
  /** The ids it had while its bundled text was another (the same algorithm, written with a turn of the top or of the cube first): progress stored under them is its own. */
  formerIds?: string[];
}

/**
 * A single recognisable case, e.g. "OLL 33", "Aa-perm", "F2L #1".
 * Each case may have multiple variants (different algorithms for the same case).
 */
export interface AlgorithmCase {
  name: string;
  category: string;
  subcategory?: string;
  algList: AlgorithmVariant[];
  /** The case itself, as moves from a solved cube — for a step whose algorithms don't end on a solved cube (EOLR). Otherwise the case is what its algorithm undoes. */
  setup?: string;
  /** Whether this case is marked/selected for a training session (persisted). */
  selected?: boolean;
  /** "Advanced" per-case override of the group's (or subgroup's) display config — e.g. masking specific slots on one F2L Adv case. */
  displayConfigOverride?: Partial<DisplayConfig>;
  /** A case of a built-in set: it can't be edited, deleted or moved — only hidden, and given variants of your own. */
  builtIn?: boolean;
  /** Hidden from its list (built-in cases are hidden rather than deleted). */
  hidden?: boolean;
}
