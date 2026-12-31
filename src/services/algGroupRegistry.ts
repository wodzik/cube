/**
 * Registry of Practice groups — metadata (display config, subgroups) for
 * every group, dynamic and built-in alike.
 *
 * The 7 originally-hardcoded groups (oll/pll/f2l-front-right/f2l-front-left/
 * f2l-back-right/f2l-back-left/f2l-advanced) keep their exact ids and their
 * CASE DATA keeps living at the existing `alg_group_{id}` localStorage key,
 * read/written via algorithmStore's loadAlgGroup/saveAlgGroup/
 * saveAlgGroupStructural exactly as any other flat group — this registry
 * only adds METADATA (display config) alongside it, seeded once from what
 * used to be algGroupConfig.ts's hardcoded tables. Existing stats/
 * learning-status data is never touched by anything in this file.
 *
 * A group with `hasSubgroups: true` is necessarily user-created (built-ins
 * never have subgroups) and has its subgroups listed here (id, name,
 * displayConfig, ...) — but each subgroup's CASE DATA lives in its own
 * `alg_subgroup_{groupId}_{subgroupId}` key via algOverlayStore's sparse
 * overlay engine (same one algorithmStore.ts uses for flat groups), NOT
 * embedded in this registry. `AlgGroupMeta.subgroups[].cases` from
 * `listGroups()` is therefore a cheap `[]` PLACEHOLDER — only `getGroupMeta`
 * (one group) and `getSubgroupCases` (one subgroup) actually hydrate real
 * case data, and only for what they were asked for. This is what keeps
 * `nact_alg_groups` itself small even for a huge bundled set like ZBLL
 * (472 cases) or Advanced F2L (216) — see subgroupBase()/subgroupKey()
 * below for the mechanics.
 *
 * PURE FUNCTIONS — no React hooks.
 */

import type { AlgGroupMeta, AlgSubgroup, AlgorithmCase, AlgorithmAttempt, DisplayConfig, LearningStatus, StickeringConfig, AlgCategory } from "../types/algorithm";
import { clearCaseReviews } from "./caseReviewStore";
import { clearToLearn } from "./toLearnStore";
import { forgetDefaultChoices } from "./defaultChoices";
import type { StickeringMaskOrbits, VisualizationMode } from "../types/cube";
import type { CaseSource } from "./caseList";
import type { Puzzle } from "../logic/puzzle";
import { loadAlgGroup, saveAlgGroupStructural, resetAlgGroup, hydrateCasesFromRaw, bundledCases, type RawCase } from "./algorithmStore";
import { type BuiltInOverlay, type CasesOverlay, loadOverlayed, migrateToBuiltIn, readRawOverlay, saveOverlay, saveOverlayStructural, takeOrphanCases, writeOverlayWithQuotaFallback, noteCaseListEdit } from "./algOverlayStore";
import { buildMaskFromPieceGroups } from "../logic/maskPieceGroups";
import { rouxBlocksStickeringMask } from "../logic/trainer/trainerMasks";
import zbllJson from "../algs/zbll.json";
import advancedF2lJson from "../algs/advanced-f2l.json";
import vlsJson from "../algs/vls.json";

const REGISTRY_KEY = "nact_alg_groups";

function subgroupKey(groupId: string, subgroupId: string): string {
  return `alg_subgroup_${groupId}_${subgroupId}`;
}

/** Per-groupId cache of a bundled subgroup set's hydrated cases, keyed by subgroup id — computed once (not once per subgroup lookup), since the bundled JSON never changes at runtime. */
const bundledSubgroupCache = new Map<string, Map<string, AlgorithmCase[]>>();

function bundledSubgroupCases(groupId: string, rawSubgroups: { id: string; cases: RawCase[] }[]): Map<string, AlgorithmCase[]> {
  let cache = bundledSubgroupCache.get(groupId);
  if (!cache) {
    cache = new Map(rawSubgroups.map((sg) => [sg.id, hydrateCasesFromRaw(sg.cases, sg.id, true)]));
    bundledSubgroupCache.set(groupId, cache);
  }
  return cache;
}

/** The bundled/default case list for one (groupId, subgroupId) pair — [] for a subgroup with no bundled base (a user-created group's own subgroup), which is always in "full" mode from its first case (see algOverlayStore.ts). */
function subgroupBase(groupId: string, subgroupId: string): AlgorithmCase[] {
  if (groupId === "zbll") return bundledSubgroupCases("zbll", (zbllJson as { subgroups: RawSubgroup[] }).subgroups).get(subgroupId) ?? [];
  if (groupId === "advanced-f2l")
    return bundledSubgroupCases("advanced-f2l", (advancedF2lJson as { subgroups: RawSubgroup[] }).subgroups).get(subgroupId) ?? [];
  if (groupId === "vls") return bundledSubgroupCases("vls", (vlsJson as { subgroups: RawSubgroup[] }).subgroups).get(subgroupId) ?? [];
  // F2L's "bundled base" is the pre-merge flat groups' own JSON, already
  // wired up through algorithmStore's (already sparse-overlaid) flat store.
  // F2L's slots: the bundled per-slot sets (their old flat-group progress is merged into the slot's own key — migrateAlgorithmStorage).
  if (groupId === "f2l") return bundledCases(`f2l-${subgroupId}`);
  return [];
}

interface RawSubgroup {
  id: string;
  name: string;
  previewAlg: string;
  cases: RawCase[];
  displayConfig?: Partial<DisplayConfig>;
  availableInAttack?: boolean;
}

/** ZBLL — bundled like OLL/PLL/F2L, but shipped pre-split into its 7 top-pattern subgroups (see scrape-zbll.mjs in the repo root). Built fresh from the bundled JSON on demand so "reset" can rebuild it exactly like the flat built-ins reload from their JSON. */
function buildZbllMeta(): AlgGroupMeta {
  // cases: [] — a cheap metadata-only placeholder; real case data is
  // hydrated on demand from alg_subgroup_zbll_{id} + the bundled JSON (see
  // subgroupBase/getGroupMeta/getSubgroupCases), never eagerly here.
  const subgroups: AlgSubgroup[] = (zbllJson as { subgroups: RawSubgroup[] }).subgroups.map((sg) => ({
    id: sg.id,
    name: sg.name,
    previewAlg: sg.previewAlg,
    cases: [],
    displayConfig: sg.displayConfig,
    availableInAttack: sg.availableInAttack,
  }));
  return {
    id: "zbll",
    name: "ZBLL",
    isBuiltIn: true,
    displayConfig: {
      // ZBLL needs full last-layer color info (orientation + permutation).
      stickering: { kind: "named", value: "PLL" },
      cardVisualization: "experimental-2D-LL",
      cubeVisualization: "3D",
      cameraLatitude: 20,
      cameraLongitude: 20,
    },
    category: "Other",
    previewAlg: subgroups[0]?.previewAlg ?? "",
    hasSubgroups: true,
    // 472 cases is a lot for a flat Attack queue — no subgroup opts into
    // Attack by default (see AlgSubgroup.availableInAttack), user-toggleable per pattern.
    subgroups,
  };
}

const F2L_SLOT_IDS = ["f2l-front-right", "f2l-front-left", "f2l-back-right", "f2l-back-left"] as const;
const F2L_SLOT_LABELS: Record<(typeof F2L_SLOT_IDS)[number], string> = {
  "f2l-front-right": "Front Right",
  "f2l-front-left": "Front Left",
  "f2l-back-right": "Back Right",
  "f2l-back-left": "Back Left",
};

/**
 * F2L — used to be 4 separate flat built-in groups (one per slot); now one
 * built-in group with 4 subgroups. loadAlgGroup(oldId) is reused as the data
 * source for each subgroup: on a fresh install it falls through to that
 * slot's bundled JSON exactly as before, and on an existing install it
 * returns whatever's actually in `alg_group_{oldId}` — so this single
 * function is both "seed fresh" and "migrate existing progress" at once,
 * the same as loadAlgGroup already was for the old flat groups.
 */
function buildF2LMeta(): AlgGroupMeta {
  // cases: [] — see buildZbllMeta's comment; previewAlg still needs a real
  // read since (unlike the bundled JSON subgroups) F2L's slots don't carry
  // their own previewAlg field, but that's a cheap single loadAlgGroup call
  // (already sparse-overlaid), not embedding the whole slot into the meta.
  const subgroups: AlgSubgroup[] = F2L_SLOT_IDS.map((oldId) => {
    const cases = loadAlgGroup(oldId);
    const previewAlg = cases[0]?.algList.find((v) => v.isDefault)?.alg ?? cases[0]?.algList[0]?.alg ?? "";
    const id = oldId.replace("f2l-", "");
    return {
      id,
      name: F2L_SLOT_LABELS[oldId],
      previewAlg,
      cases: [],
      // Front Right is Attack's curated default (see AlgSubgroup.availableInAttack) — the other 3 slots are off until the user opts them in.
      ...(id === "front-right" ? { availableInAttack: true } : {}),
    };
  });
  return {
    id: "f2l",
    name: "F2L",
    isBuiltIn: true,
    displayConfig: { stickering: { kind: "named", value: "F2L" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 25 },
    category: "CFOP",
    previewAlg: subgroups[0]?.previewAlg ?? "",
    hasSubgroups: true,
    subgroups,
  };
}

/** Advanced F2L (speedcubedb.com, scrape-advanced-f2l.mjs) — same per-slot subgroup shape as the merged F2L group above, but a much larger, separate set (not merged into it, since these are largely NOT the same cases as the plain F2L set). */
function buildAdvancedF2LMeta(): AlgGroupMeta {
  const subgroups: AlgSubgroup[] = (advancedF2lJson as { subgroups: RawSubgroup[] }).subgroups.map((sg) => ({
    id: sg.id,
    name: sg.name,
    previewAlg: sg.previewAlg,
    cases: [],
    displayConfig: sg.displayConfig,
    availableInAttack: sg.availableInAttack,
  }));
  return {
    id: "advanced-f2l",
    name: "Advanced F2L",
    isBuiltIn: true,
    displayConfig: { stickering: { kind: "named", value: "F2L" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 25 },
    category: "CFOP",
    previewAlg: subgroups[0]?.previewAlg ?? "",
    hasSubgroups: true,
    // 216 cases, uncertain fit for a timed queue — no subgroup opts into Attack by default, user-toggleable per slot.
    subgroups,
  };
}

/** VLS (Valk's Last Slot — last F2L slot + partial edge orientation, front-right slot only per subgroup, same single-canonical-slot convention as Winter/Summer Variation). Subgroups are which edges are still misoriented after the insert. */
function buildVlsMeta(): AlgGroupMeta {
  const subgroups: AlgSubgroup[] = (vlsJson as { subgroups: RawSubgroup[] }).subgroups.map((sg) => ({
    id: sg.id,
    name: sg.name,
    previewAlg: sg.previewAlg,
    cases: [],
    displayConfig: sg.displayConfig,
    availableInAttack: sg.availableInAttack,
  }));
  return {
    id: "vls",
    name: "VLS",
    isBuiltIn: true,
    // Combined F2L-slot + edge-orientation view, same reasoning as Winter/Summer Variation's OLL-style stickering.
    displayConfig: { stickering: { kind: "named", value: "OLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 },
    category: "Other",
    previewAlg: subgroups[0]?.previewAlg ?? "",
    hasSubgroups: true,
    subgroups,
  };
}

/** Built-ins added after initial release don't exist in an already-seeded registry — inject/migrate them once, self-healing, same idea as migrateDisplayConfig above. */
function ensureBuiltInExtras(groups: AlgGroupMeta[]): AlgGroupMeta[] {
  let next = groups;
  let changed = false;

  if (!next.some((g) => g.id === "zbll")) {
    next = [...next, buildZbllMeta()];
    changed = true;
  }

  if (!next.some((g) => g.id === "f2l")) {
    // Drop the 4 old flat slot groups' TAB-BAR entries (if present) — they
    // no longer show up as their own group. Their underlying alg_group_{id}
    // DATA is deliberately left alone: it's F2L's subgroups' permanent
    // backing store going forward (see subgroupBase), not a one-time
    // migration snapshot to discard — clearing it here would erase
    // whatever progress a user already had on these slots.
    next = [...next.filter((g) => !(F2L_SLOT_IDS as readonly string[]).includes(g.id)), buildF2LMeta()];
    changed = true;
  }

  if (!next.some((g) => g.id === "advanced-f2l")) {
    next = [...next, buildAdvancedF2LMeta()];
    changed = true;
  }

  if (!next.some((g) => g.id === "vls")) {
    next = [...next, buildVlsMeta()];
    changed = true;
  }

  // One-time rename: this group's original bundled name was "F2L Adv" — now
  // that "Advanced F2L" names the bigger speedcubedb-scraped set, disambiguate
  // this one as its origin (J Perm's algorithm sheet). Only touches it if the
  // name is still exactly the old default, so a user's own rename is left alone.
  const advIdx = next.findIndex((g) => g.id === "f2l-advanced");
  if (advIdx >= 0 && (next[advIdx].name === "F2L Adv" || next[advIdx].availableInAttack === undefined || next[advIdx].category === undefined)) {
    next = [...next];
    next[advIdx] = {
      ...next[advIdx],
      name: next[advIdx].name === "F2L Adv" ? "Advanced F2L (J Perm)" : next[advIdx].name,
      availableInAttack: false,
      category: "Other",
    };
    changed = true;
  }

  // Any other flat built-in added after initial release (e.g. COLL/CMLL/
  // Winter Variation) — append whichever of BUILT_IN_SEED isn't in the
  // registry yet. BUILT_IN_SEED is declared further down this module but
  // this function's body only runs when called (via listGroups()), by
  // which point the whole module has finished initializing.
  for (const seed of BUILT_IN_SEED) {
    if (!next.some((g) => g.id === seed.id)) {
      next = [
        ...next,
        {
          id: seed.id,
          name: seed.name,
          isBuiltIn: true,
          displayConfig: seed.displayConfig,
          category: seed.category,
          hasSubgroups: false,
          ...(seed.availableInAttack !== undefined ? { availableInAttack: seed.availableInAttack } : {}),
        },
      ];
      changed = true;
    }
  }

  // One-time backfill: `category` didn't exist before the CFOP/Roux/Other
  // tab-row split — fill it in for every built-in still missing it (custom
  // groups default to "Other" purely by being undefined, no migration needed).
  const BUILT_IN_CATEGORY: Record<string, AlgCategory> = {
    f2l: "CFOP",
    "advanced-f2l": "CFOP",
    zbll: "Other",
    ...Object.fromEntries(BUILT_IN_SEED.map((s) => [s.id, s.category])),
  };
  next = next.map((g) => {
    if (!g.isBuiltIn || g.category !== undefined) return g;
    const category = BUILT_IN_CATEGORY[g.id];
    if (!category) return g;
    changed = true;
    return { ...g, category };
  });

  // One-time re-categorization: COLL, ZBLL, and Advanced F2L (J Perm)
  // shipped in the tab-row split as CFOP — moved to Other shortly after.
  // Only touches a group still sitting at that exact prior default, so a
  // user's own re-categorization is left alone.
  for (const id of ["coll", "zbll", "f2l-advanced"]) {
    const i = next.findIndex((g) => g.id === id);
    if (i >= 0 && next[i].category === "CFOP") {
      next = [...next];
      next[i] = { ...next[i], category: "Other" };
      changed = true;
    }
  }

  // Same idea for Winter/Summer Variation, which shipped as Roux — moved to
  // Other (they don't fit CFOP/Roux specifically, same reasoning as COLL/ZBLL/J-Perm above).
  for (const id of ["winter-variation", "summer-variation"]) {
    const i = next.findIndex((g) => g.id === id);
    if (i >= 0 && next[i].category === "Roux") {
      next = [...next];
      next[i] = { ...next[i], category: "Other" };
      changed = true;
    }
  }

  // One-time curated-defaults backfill: Attack used to default every
  // (subgroup-less) group to available unless explicitly opted out. The new
  // default is the reverse — only OLL/PLL start available — so anything that
  // was relying on the old implicit default needs pinning to false now, but
  // ONLY if it was never actually touched (still undefined), so a user's own
  // explicit opt-in is never overwritten.
  for (const id of ["coll", "cmll", "winter-variation", "summer-variation", "second-block-last-slot"]) {
    const i = next.findIndex((g) => g.id === id);
    if (i >= 0 && next[i].availableInAttack === undefined) {
      next = [...next];
      next[i] = { ...next[i], availableInAttack: false };
      changed = true;
    }
  }

  // Same idea for F2L's subgroups specifically: an F2L group that predates
  // per-subgroup Attack availability has every subgroup at undefined — pin
  // Front Right (Attack's curated default) to true. Skipped once any
  // subgroup has an explicit value (fresh seeds already set this; a user's
  // own choice is left alone).
  const f2lIdx = next.findIndex((g) => g.id === "f2l");
  if (f2lIdx >= 0 && next[f2lIdx].subgroups?.every((s) => s.availableInAttack === undefined)) {
    next = [...next];
    next[f2lIdx] = {
      ...next[f2lIdx],
      subgroups: next[f2lIdx].subgroups!.map((s) => (s.id === "front-right" ? { ...s, availableInAttack: true } : s)),
    };
    changed = true;
  }

  // Custom (non-built-in) subgroup groups predate per-subgroup Attack
  // availability entirely — their subgroups are all still undefined, which
  // under the OLD group-level semantics meant "available". Preserve that
  // instead of silently hiding a user's existing group from Attack.
  next = next.map((g) => {
    if (g.isBuiltIn || !g.hasSubgroups || !g.subgroups?.length) return g;
    if (!g.subgroups.every((s) => s.availableInAttack === undefined)) return g;
    changed = true;
    return { ...g, subgroups: g.subgroups.map((s) => ({ ...s, availableInAttack: true })) };
  });

  // One-time fix-ups: CMLL's mask has been widened twice — first from
  // "top corners only" to "everything except top edges" (7 piece-groups,
  // no rawOverride), then to the current hand-built rawOverride (also
  // hides front/back D-edges and non-L/R centers). Each check only
  // upgrades a group still sitting at that exact prior default, so a
  // user's own tweak to CMLL's mask is left alone.
  const cmllIdx = next.findIndex((g) => g.id === "cmll");
  if (cmllIdx >= 0) {
    const cmllStickering = next[cmllIdx].displayConfig.stickering;
    const atOriginalDefault = cmllStickering.kind === "mask" && cmllStickering.pieceGroups.length === 1 && cmllStickering.pieceGroups[0] === "u-corners";
    const atSevenGroupDefault =
      cmllStickering.kind === "mask" &&
      !cmllStickering.rawOverride &&
      cmllStickering.pieceGroups.length === 7 &&
      ["u-corners", "d-edges", "d-corners", "f2l-fr", "f2l-fl", "f2l-br", "f2l-bl"].every((id) => cmllStickering.pieceGroups.includes(id));
    if (atOriginalDefault || atSevenGroupDefault) {
      const seedCmll = BUILT_IN_SEED.find((s) => s.id === "cmll");
      if (seedCmll) {
        next = [...next];
        next[cmllIdx] = { ...next[cmllIdx], displayConfig: { ...next[cmllIdx].displayConfig, stickering: seedCmll.displayConfig.stickering } };
        changed = true;
      }
    }
  }

  // One-time fix-up: Second Block Last Slot originally shipped with the top
  // layer fully visible (on the theory the incoming piece needed tracking).
  // It should instead match CMLL with the top corners also hidden (that
  // piece is still scrambled at this stage). Only upgrades a group still at
  // that exact original pieceGroups default.
  const sblsIdx = next.findIndex((g) => g.id === "second-block-last-slot");
  if (sblsIdx >= 0) {
    const sblsStickering = next[sblsIdx].displayConfig.stickering;
    const atOriginalDefault =
      sblsStickering.kind === "mask" &&
      sblsStickering.pieceGroups.length === 7 &&
      sblsStickering.pieceGroups.includes("u-edges") &&
      sblsStickering.pieceGroups.includes("u-corners");
    if (atOriginalDefault) {
      const seedSbls = BUILT_IN_SEED.find((s) => s.id === "second-block-last-slot");
      if (seedSbls) {
        next = [...next];
        next[sblsIdx] = { ...next[sblsIdx], displayConfig: { ...next[sblsIdx].displayConfig, stickering: seedSbls.displayConfig.stickering } };
        changed = true;
      }
    }
  }

  // One-time fix-up: Second Block Last Slot used to only DIM the U/F/B/D
  // centers; they're now hidden. Blanks just those four in a stored mask that
  // still has them dimmed, leaving anything else the user customised alone.
  if (sblsIdx >= 0) {
    const stickering = next[sblsIdx].displayConfig.stickering;
    const centers = stickering.kind === "mask" ? stickering.rawOverride?.orbits.CENTERS?.pieces : undefined;
    const OTHER_CENTERS = [0, 2, 4, 5];
    if (stickering.kind === "mask" && stickering.rawOverride && centers && OTHER_CENTERS.every((i) => centers[i]?.facelets.every((f) => f === "dim"))) {
      const pieces = centers.map((piece, i) => (OTHER_CENTERS.includes(i) ? { facelets: piece!.facelets.map(() => "ignored" as const) } : piece));
      const rawOverride = { ...stickering.rawOverride, orbits: { ...stickering.rawOverride.orbits, CENTERS: { pieces } } };
      next = [...next];
      next[sblsIdx] = { ...next[sblsIdx], displayConfig: { ...next[sblsIdx].displayConfig, stickering: { ...stickering, rawOverride } } };
      changed = true;
    }
  }

  // One-time fix-up: EO4A drew its six edges in the "oriented" colour (and each bundled case its own good and bad
  // ones, right for its first algorithm only); it now shows their U/D-colour stickers. Only a group still at that
  // default is upgraded.
  const eo4aIdx = next.findIndex((g) => g.id === "eo4a");
  if (eo4aIdx >= 0) {
    const stickering = next[eo4aIdx].displayConfig.stickering;
    const orbits = stickering.kind === "mask" ? stickering.rawOverride?.orbits : undefined;
    const is = (orbit: string, of: (i: number) => string[]) => !!orbits?.[orbit]?.pieces.every((p, i) => p?.facelets?.every((f) => of(i).includes(f)));
    // (One of the old defaults — the first had every centre dimmed, the second hid U/F/B/D's, the third showed the
    // edges' U/D-colour stickers with every corner dimmed. A mask of the user's own is kept.)
    const lse = (i: number) => [0, 1, 2, 3, 4, 6].includes(i);
    const third =
      !!orbits?.EDGES?.pieces.every((p, i) => (lse(i) ? p?.facelets?.join() === "regular,ignored" : p?.facelets?.every((f) => f === "dim"))) &&
      is("CENTERS", (i) => [i === 0 || i === 5 ? "regular" : i === 1 || i === 3 ? "dim" : "ignored"]);
    const atOldDefault =
      is("CORNERS", () => ["dim"]) &&
      (third || (is("EDGES", (i) => [lse(i) ? "oriented" : "dim"]) && (is("CENTERS", () => ["dim"]) || is("CENTERS", (i) => [i === 1 || i === 3 ? "dim" : "ignored"]))));
    if (atOldDefault) {
      const seed = BUILT_IN_SEED.find((s) => s.id === "eo4a");
      if (seed) {
        next = [...next];
        next[eo4aIdx] = { ...next[eo4aIdx], displayConfig: { ...next[eo4aIdx].displayConfig, stickering: seed.displayConfig.stickering } };
        changed = true;
      }
    }
  }

  if (changed) writeRegistry(next);
  return next;
}

/** How a last-six-edges set (Roux) is shown; `sidesWhole`: UL and UR's own edges in both their colours. */
function lastSixEdgesDisplay(sidesWhole: boolean): DisplayConfig {
  return {
    stickering: {
      kind: "mask",
      pieceGroups: [],
      rawOverride: {
        orbits: {
          // Edges UF UR UB UL DF DR DB DL, then the middle layer's.
          EDGES: {
            pieces: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => ({
              facelets: sidesWhole && (i === 1 || i === 3) ? ["regular", "regular"] : [0, 1, 2, 3, 4, 6].includes(i) ? ["regular", "ignored"] : ["dim", "dim"],
            })),
          },
          // Corners URF UBR ULB UFL, then D's: the top ones are solved and shown as they are (dimmed, a white one reads as grey).
          CORNERS: { pieces: Array.from({ length: 8 }, (_, i) => ({ facelets: i < 4 ? ["regular", "regular", "regular"] : ["dim", "dim", "dim"] })) },
          // Centres U L F R B D: U and D in colour, L and R (the blocks') dimmed, F and B hidden.
          CENTERS: {
            pieces: (["regular", "dim", "ignored", "dim", "ignored", "regular"] as const).map((state) => ({ facelets: [state, state, state, state] })),
          },
        },
      },
    },
    cardVisualization: "3D",
    cubeVisualization: "3D",
    cameraLatitude: 20,
    cameraLongitude: 20,
  };
}

/** The built-in groups that shipped with the app, and their original hardcoded display config (was algGroupConfig.ts). Cards get the compact 2D-last-layer grid for OLL/PLL; the cube preview always defaults to 3D. F2L's 4 slots and ZBLL/Advanced F2L are added separately (see ensureBuiltInExtras) since they need subgroups. */
/** A Blind letter set's view: only its kind of piece in colour (the swap's side effects on the other kind aren't the point). */
function bldDisplay(kind: "edges" | "corners"): DisplayConfig {
  const on = (n: number) => Array.from({ length: n }, () => ({ facelets: Array(n === 12 ? 2 : 3).fill("regular") }));
  const off = (n: number) => Array.from({ length: n }, () => ({ facelets: Array(n === 12 ? 2 : 3).fill("ignored") }));
  return {
    stickering: {
      kind: "mask",
      pieceGroups: [],
      rawOverride: { orbits: { EDGES: { pieces: kind === "edges" ? on(12) : off(12) }, CORNERS: { pieces: kind === "corners" ? on(8) : off(8) } } },
    },
    cardVisualization: "3D",
    cubeVisualization: "3D",
    cameraLatitude: 20,
    cameraLongitude: 20,
  };
}

const BUILT_IN_SEED: { id: string; name: string; displayConfig: DisplayConfig; category: AlgCategory; availableInAttack?: boolean }[] = [
  // The 2x2's sets (speedcubedb, scripts/scrape-2x2.ts). Whole colours: there is nothing to hide on a 2x2. PBL in 3D — its case is both layers.
  { id: "2x2-ortega-oll", name: "Ortega OLL", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ortega-pbl", name: "Ortega PBL", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // (Made by search, scripts/ortega-angles.ts.)
  { id: "2x2-ortega-oll-angles", name: "Ortega OLL · angles", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ortega-pbl-angles", name: "Ortega PBL · angles", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-cll", name: "CLL", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-eg1", name: "EG-1", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-eg2", name: "EG-2", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // (best2x2algs.com, scripts/import-best2x2algs.ts.)
  { id: "2x2-leg1", name: "LEG-1", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-tcll-plus", name: "TCLL+", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-tcll-minus", name: "TCLL−", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls1", name: "LS-1", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls2", name: "LS-2", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls3", name: "LS-3", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls4", name: "LS-4", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls5", name: "LS-5", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls6", name: "LS-6", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls7", name: "LS-7", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls8", name: "LS-8", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "2x2-ls9", name: "LS-9", category: "2x2", displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "oll", name: "OLL", category: "CFOP", displayConfig: { stickering: { kind: "named", value: "OLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "pll", name: "PLL", category: "CFOP", displayConfig: { stickering: { kind: "named", value: "PLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // COLL solves LL corner orientation+permutation together — full-info PLL-style stickering (same reason PLL needs it: permutation matters, not just orientation).
  { id: "coll", name: "COLL", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "PLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // Anti-PLL and EOLL are ZZ-method last-layer steps (not CFOP/Roux) — full PLL-style stickering, same reasoning as COLL.
  { id: "anti-pll", name: "Anti-PLL", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "PLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "edges-of-the-last-layer", name: "Edges of the Last Layer", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "PLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // Corners Last Slot (ZZ-CT/last-slot corner cases) — orientation only matters, OLL-style stickering.
  { id: "corners-last-slot", name: "Corners Last Slot", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "OLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // EO4A: of the six last edges only the U/D-colour sticker is shown — where the white and yellow are is the
  // case, whichever algorithm solves it (the other sticker is grey) — with the U and D centres, the axis they are
  // read against. Blocks and corners dimmed, the F/B centres hidden. The practice pages can draw the edges by
  // their orientation instead (logic/edgeView).
  { id: "eo4a", name: "EO4A", category: "Roux", availableInAttack: false, displayConfig: lastSixEdgesDisplay(false) },
  // EOLR: the same, with UL and UR's own edges — the two it also places — whole.
  { id: "eolr", name: "EOLR", category: "Roux", availableInAttack: false, displayConfig: lastSixEdgesDisplay(true) },
  // CMLL (Roux) only cares about the 4 top corners; edges are irrelevant
  // until L6E. Show the top corners plus both already-built Roux blocks
  // (left/right: 2 D-corners + D-edge + 2 middle-layer edges each, per
  // EDGES/CORNERS legend in lastLayerShared.ts) — rouxBlocksStickeringMask
  // always hides the top edges and front/back D-edges plus non-L/R
  // centers; `false` keeps the top CORNERS visible, since those are
  // CMLL's actual target.
  {
    id: "cmll",
    name: "CMLL",
    category: "Roux",
    availableInAttack: false,
    displayConfig: {
      stickering: {
        kind: "mask",
        pieceGroups: ["u-corners", "d-corners", "f2l-fr", "f2l-fl", "f2l-br", "f2l-bl"],
        rawOverride: rouxBlocksStickeringMask(false),
      },
      cardVisualization: "experimental-2D-LL",
      cubeVisualization: "3D",
      cameraLatitude: 20,
      cameraLongitude: 20,
    },
  },
  { id: "winter-variation", name: "Winter Variation", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "OLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // Summer Variation — same technique family and stickering as Winter Variation (both are single-canonical-slot Roux edge-orientation tricks).
  { id: "summer-variation", name: "Summer Variation", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "OLL" }, cardVisualization: "experimental-2D-LL", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  // Second Block Last Slot: same view as CMLL, but with the top layer
  // hidden entirely (`true`) — the top corners are still scrambled at
  // this stage, so showing them would be misleading, not helpful. The
  // U/F/B/D centers are hidden too (`true`, second arg): its algs turn r/M,
  // which moves them, so their position isn't meaningful.
  {
    id: "second-block-last-slot",
    name: "Second Block Last Slot",
    category: "Roux",
    availableInAttack: false,
    displayConfig: {
      stickering: {
        kind: "mask",
        pieceGroups: ["d-corners", "f2l-fr", "f2l-fl", "f2l-br", "f2l-bl"],
        rawOverride: rouxBlocksStickeringMask(true, true),
      },
      cardVisualization: "3D",
      cubeVisualization: "3D",
      cameraLatitude: 20,
      cameraLongitude: 25,
    },
  },
  { id: "f2l-advanced", name: "F2L Adv", category: "Other", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "F2L" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 25 } },
  // Blind (src/algs/bld.ts): the swaps, and each method's letters — edges or corners only, the swaps' side effects on the other kind hidden.
  { id: "blind-swaps", name: "Swaps", category: "Blind", availableInAttack: false, displayConfig: { stickering: { kind: "named", value: "full" }, cardVisualization: "3D", cubeVisualization: "3D", cameraLatitude: 20, cameraLongitude: 20 } },
  { id: "blind-op-edges", name: "OP edges", category: "Blind", availableInAttack: false, displayConfig: bldDisplay("edges") },
  { id: "blind-op-corners", name: "OP corners", category: "Blind", availableInAttack: false, displayConfig: bldDisplay("corners") },
  { id: "blind-m2", name: "M2 edges", category: "Blind", availableInAttack: false, displayConfig: bldDisplay("edges") },
];

/**
 * Self-healing migration for the pre-split `{ visualization }` shape (before
 * card/cube preview had independent settings) — maps it onto both new
 * fields so a group configured before this split keeps behaving exactly as
 * it did, instead of silently losing its visualization to the default.
 */
function migrateDisplayConfig<T extends Partial<DisplayConfig> | undefined>(dc: T): T {
  if (!dc || "cardVisualization" in dc) return dc;
  const legacy = dc as Partial<DisplayConfig> & { visualization?: VisualizationMode };
  if (!legacy.visualization) return dc;
  const { visualization, ...rest } = legacy;
  return { ...rest, cardVisualization: visualization, cubeVisualization: visualization } as T;
}

function readRegistry(): AlgGroupMeta[] | null {
  try {
    const raw = localStorage.getItem(REGISTRY_KEY);
    if (!raw) return null;
    const groups = JSON.parse(raw) as AlgGroupMeta[];
    let migrated = false;
    const next = groups.map((g) => {
      let displayConfig = migrateDisplayConfig(g.displayConfig);
      // Built-ins never actually had an independent cube-preview setting
      // before this split — the practice panel's cube was always 3D
      // regardless of group. A legacy shape means that distinction was
      // lost (folded into one field); restore the real built-in default
      // instead of carrying the card's 2D-LL value onto the cube preview.
      if (g.isBuiltIn && displayConfig !== g.displayConfig) {
        const seed = BUILT_IN_SEED.find((s) => s.id === g.id);
        if (seed) displayConfig = { ...displayConfig, cubeVisualization: seed.displayConfig.cubeVisualization };
      }
      const subgroups = g.subgroups?.map((s) => {
        const sDisplayConfig = migrateDisplayConfig(s.displayConfig);
        if (sDisplayConfig !== s.displayConfig) migrated = true;
        return sDisplayConfig === s.displayConfig ? s : { ...s, displayConfig: sDisplayConfig };
      });
      if (displayConfig !== g.displayConfig) migrated = true;
      return displayConfig === g.displayConfig && subgroups === g.subgroups ? g : { ...g, displayConfig, subgroups };
    });
    if (migrated) writeRegistry(next);
    return next;
  } catch {
    return null;
  }
}

/** Strips subgroups' case data before persisting — it lives in its own alg_subgroup_{groupId}_{subgroupId} overlay key (see file doc comment), never embedded here. Every writeRegistry call site keeps passing fully-hydrated AlgGroupMeta[] around in memory; only the on-disk copy is thinned. */
function writeRegistry(groups: AlgGroupMeta[]): void {
  const stripped = groups.map((g) =>
    g.hasSubgroups && g.subgroups ? { ...g, subgroups: g.subgroups.map((sg) => ({ ...sg, cases: [] })) } : g
  );
  localStorage.setItem(REGISTRY_KEY, JSON.stringify(stripped));
}

function seedRegistry(): AlgGroupMeta[] {
  // Just the plain flat built-ins here — zbll/f2l/advanced-f2l (all
  // subgroup-based) are added right after by ensureBuiltInExtras, which
  // also handles adding them to an already-seeded EXISTING registry, so
  // there's no reason to duplicate that logic for the fresh-install case.
  const groups: AlgGroupMeta[] = BUILT_IN_SEED.map((g) => ({
    id: g.id,
    name: g.name,
    isBuiltIn: true,
    displayConfig: g.displayConfig,
    category: g.category,
    hasSubgroups: false,
    ...(g.availableInAttack !== undefined ? { availableInAttack: g.availableInAttack } : {}),
  }));
  writeRegistry(groups);
  return groups;
}

/** Fixed display order for the built-ins — everything else (user-created groups) sorts after, in creation order. */
const BUILT_IN_ORDER = [
  "2x2-ortega-oll",
  "2x2-ortega-pbl",
  "2x2-ortega-oll-angles",
  "2x2-ortega-pbl-angles",
  "2x2-cll",
  "2x2-eg1",
  "2x2-eg2",
  "2x2-leg1",
  "2x2-tcll-plus",
  "2x2-tcll-minus",
  "2x2-ls1",
  "2x2-ls2",
  "2x2-ls3",
  "2x2-ls4",
  "2x2-ls5",
  "2x2-ls6",
  "2x2-ls7",
  "2x2-ls8",
  "2x2-ls9",
  "f2l",
  "oll",
  "pll",
  "cmll",
  "eo4a",
  "eolr",
  "winter-variation",
  "summer-variation",
  "second-block-last-slot",
  "advanced-f2l",
  "coll",
  "anti-pll",
  "edges-of-the-last-layer",
  "corners-last-slot",
  "vls",
  "f2l-advanced",
  "zbll",
  "blind-swaps",
  "blind-op-edges",
  "blind-op-corners",
  "blind-m2",
];

function sortGroups(groups: AlgGroupMeta[]): AlgGroupMeta[] {
  // Array.prototype.sort is stable (ES2019+), so custom groups (index -1,
  // sorted after everything named) keep their relative creation order.
  return [...groups].sort((a, b) => {
    const ai = BUILT_IN_ORDER.indexOf(a.id);
    const bi = BUILT_IN_ORDER.indexOf(b.id);
    if (ai === -1 && bi === -1) return 0;
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
}

/**
 * All registered groups, built-in + user-created, seeding the built-ins on
 * first call. Subgroups' `cases` are a cheap `[]` placeholder — nothing at
 * this level (tab bars, group lists) ever reads them; use getGroupMeta for
 * one group's hydrated subgroups (needed for e.g. SubgroupCard's case
 * count) or getSubgroupCases for one subgroup's actual cases.
 */
export function listGroups(): AlgGroupMeta[] {
  return sortGroups(ensureBuiltInExtras(readRegistry() ?? seedRegistry()));
}

/** The puzzle a group's algorithms are for: the 2x2's are those in its folder. */
export function groupPuzzle(g: Pick<AlgGroupMeta, "category"> | undefined): Puzzle {
  return g?.category === "2x2" ? "2x2" : "3x3";
}

/** The groups of one puzzle (GLOSSARY: Puzzle mode). */
export function listPuzzleGroups(puzzle: Puzzle): AlgGroupMeta[] {
  return listGroups().filter((g) => groupPuzzle(g) === puzzle);
}

/** One group's metadata, with its subgroups' `cases` (if any) fully hydrated from their overlay + bundled base — unlike listGroups(), which leaves them as placeholders. */
export function getGroupMeta(id: string): AlgGroupMeta | undefined {
  const meta = listGroups().find((g) => g.id === id);
  if (!meta?.hasSubgroups || !meta.subgroups) return meta;
  return {
    ...meta,
    subgroups: meta.subgroups.map((sg) => ({ ...sg, cases: loadOverlayed(subgroupKey(id, sg.id), subgroupBase(id, sg.id)) })),
  };
}

/** Reload a built-in group from its bundled data, discarding any recorded times/learning status — the built-in equivalent of algorithmStore's resetAlgGroup, extended to cover subgroup-based built-ins (whose cases live in their own alg_subgroup_{groupId}_{subgroupId} overlay keys, not embedded in the registry — see file doc comment). */
export function resetBuiltInGroup(id: string): void {
  const meta = getGroupMeta(id);
  if (!meta?.isBuiltIn) return;
  clearCaseReviews(id);
  clearToLearn(id);
  forgetDefaultChoices(id);
  noteCaseListEdit();
  if (!meta.hasSubgroups) {
    resetAlgGroup(id);
    return;
  }
  // Clear every subgroup's own overlay — updateGroupMeta below only resets
  // METADATA (previewAlg, displayConfig), and cases no longer live there.
  for (const sg of meta.subgroups ?? []) localStorage.removeItem(subgroupKey(id, sg.id));
  if (id === "f2l") {
    // F2L's subgroups are additionally based on the pre-merge flat groups'
    // own data (see subgroupBase) — clear that too so "reset" is complete.
    F2L_SLOT_IDS.forEach(resetAlgGroup);
    updateGroupMeta(id, { subgroups: buildF2LMeta().subgroups });
  } else if (id === "zbll") {
    updateGroupMeta(id, { subgroups: buildZbllMeta().subgroups });
  } else if (id === "advanced-f2l") {
    updateGroupMeta(id, { subgroups: buildAdvancedF2LMeta().subgroups });
  } else if (id === "vls") {
    updateGroupMeta(id, { subgroups: buildVlsMeta().subgroups });
  }
}

function slugify(name: string): string {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return base || "group";
}

/** Unique id for a new group — slugified name, deduped against existing ids. */
function uniqueGroupId(name: string, existing: AlgGroupMeta[]): string {
  const base = slugify(name);
  if (!existing.some((g) => g.id === base)) return base;
  let i = 2;
  while (existing.some((g) => g.id === `${base}-${i}`)) i++;
  return `${base}-${i}`;
}

const DEFAULT_DISPLAY_CONFIG: DisplayConfig = {
  stickering: { kind: "named", value: "full" },
  cardVisualization: "3D",
  cubeVisualization: "3D",
  cameraLatitude: 20,
  cameraLongitude: 20,
};

/** Create a new, empty (or subgroup-only) group. Returns the new id. */
export function createGroup(
  name: string,
  displayConfig: DisplayConfig = DEFAULT_DISPLAY_CONFIG,
  hasSubgroups = false,
  previewAlg = "",
  category: AlgCategory = "Other"
): string {
  const groups = listGroups();
  const id = uniqueGroupId(name, groups);
  const meta: AlgGroupMeta = {
    id,
    name: name.trim() || id,
    isBuiltIn: false,
    displayConfig,
    category,
    previewAlg,
    hasSubgroups,
    ...(hasSubgroups ? { subgroups: [] } : {}),
  };
  writeRegistry([...groups, meta]);
  if (!hasSubgroups) saveAlgGroupStructural(id, []); // fresh flat group starts with no cases; a subgroup group starts with no subgroups at all, so nothing to initialize yet
  return id;
}

export function updateGroupMeta(id: string, patch: Partial<Omit<AlgGroupMeta, "id" | "isBuiltIn">>): void {
  const groups = listGroups();
  const i = groups.findIndex((g) => g.id === id);
  if (i < 0) return;
  groups[i] = { ...groups[i], ...patch };
  writeRegistry(groups);
}

/** Refuses to delete a built-in group. Returns false if blocked or not found. */
export function deleteGroup(id: string): boolean {
  const groups = listGroups();
  const meta = groups.find((g) => g.id === id);
  if (!meta || meta.isBuiltIn) return false;
  writeRegistry(groups.filter((g) => g.id !== id));
  clearCaseReviews(id);
  clearToLearn(id);
  forgetDefaultChoices(id); // a new group of the same name gets the same id
  noteCaseListEdit();
  if (meta.hasSubgroups) {
    for (const sg of meta.subgroups ?? []) localStorage.removeItem(subgroupKey(id, sg.id));
  } else {
    resetAlgGroup(id);
  }
  return true;
}

// ─── Subgroups ───

export function addSubgroup(groupId: string, subgroup: Omit<AlgSubgroup, "cases">): void {
  const groups = listGroups();
  const i = groups.findIndex((g) => g.id === groupId);
  if (i < 0) return;
  const existing = groups[i].subgroups ?? [];
  groups[i] = { ...groups[i], hasSubgroups: true, subgroups: [...existing, { ...subgroup, cases: [] }] };
  writeRegistry(groups);
}

export function updateSubgroupMeta(groupId: string, subgroupId: string, patch: Partial<Omit<AlgSubgroup, "id" | "cases">>): void {
  const groups = listGroups();
  const gi = groups.findIndex((g) => g.id === groupId);
  if (gi < 0 || !groups[gi].subgroups) return;
  const subgroups = groups[gi].subgroups!.map((s) => (s.id === subgroupId ? { ...s, ...patch } : s));
  groups[gi] = { ...groups[gi], subgroups };
  writeRegistry(groups);
}

export function deleteSubgroup(groupId: string, subgroupId: string): void {
  const groups = listGroups();
  const gi = groups.findIndex((g) => g.id === groupId);
  if (gi < 0 || !groups[gi].subgroups) return;
  groups[gi] = { ...groups[gi], subgroups: groups[gi].subgroups!.filter((s) => s.id !== subgroupId) };
  writeRegistry(groups);
  localStorage.removeItem(subgroupKey(groupId, subgroupId));
  clearCaseReviews(groupId, subgroupId);
  clearToLearn(groupId, subgroupId);
  forgetDefaultChoices(groupId, subgroupId);
  noteCaseListEdit();
}

/** One subgroup's cases, hydrated from its own overlay + bundled base — the targeted read, doesn't touch any sibling subgroup. */
export function getSubgroupCases(groupId: string, subgroupId: string): AlgorithmCase[] {
  return loadOverlayed(subgroupKey(groupId, subgroupId), subgroupBase(groupId, subgroupId));
}

/** For dynamic-only subgroup mutations (attempts, learning status, selection) — stays in whichever mode (sparse overlay or full) this subgroup is already in. */
export function saveSubgroupCases(groupId: string, subgroupId: string, cases: AlgorithmCase[]): void {
  saveOverlay(subgroupKey(groupId, subgroupId), cases, subgroupBase(groupId, subgroupId));
}

/** A built-in subgroup (bundled cases, read-only structure) — vs a subgroup of your own. */
const isBuiltInSubgroup = (groupId: string, subgroupId: string): boolean => !!subgroupBase(groupId, subgroupId)[0]?.builtIn;

/** Where a subgroup's case list lives — for services/caseList, which holds the operations on it. */
export function subgroupCaseSource(groupId: string, subgroupId: string): CaseSource {
  return { key: subgroupKey(groupId, subgroupId), base: () => subgroupBase(groupId, subgroupId), isBuiltIn: () => isBuiltInSubgroup(groupId, subgroupId) };
}

/** For structural subgroup mutations (case added/updated/deleted) — see algorithmStore's saveAlgGroupStructural. */
export function saveSubgroupCasesStructural(groupId: string, subgroupId: string, cases: AlgorithmCase[]): void {
  saveOverlayStructural(subgroupKey(groupId, subgroupId), cases, subgroupBase(groupId, subgroupId));
}

// ─── Display config resolution ───

/** Group → subgroup → case, later wins. Every field is independently overridable. */
export function resolveDisplayConfig(
  groupMeta: AlgGroupMeta | undefined,
  subgroupOverride?: Partial<DisplayConfig>,
  caseOverride?: Partial<DisplayConfig>
): DisplayConfig {
  return {
    ...DEFAULT_DISPLAY_CONFIG,
    ...groupMeta?.displayConfig,
    ...migrateDisplayConfig(subgroupOverride),
    ...migrateDisplayConfig(caseOverride),
  };
}

/** A resolved StickeringConfig, translated into whichever CubeVisualisation prop it needs (named string vs. piece-level mask). */
export function resolveStickeringProps(
  stickering: StickeringConfig
): { stickering?: string; stickeringMaskOrbits?: StickeringMaskOrbits } {
  if (stickering.kind === "named") return { stickering: stickering.value };
  return {
    stickeringMaskOrbits:
      stickering.rawOverride ?? buildMaskFromPieceGroups(stickering.pieceGroups, stickering.showCenters, stickering.hiddenCenters),
  };
}

// ─── Export / import ───

interface GroupExportFile {
  formatVersion: 1;
  name: string;
  displayConfig: DisplayConfig;
  category?: AlgCategory;
  hasSubgroups: boolean;
  cases?: AlgorithmCase[];
  subgroups?: AlgSubgroup[];
}

/** Serialize a group (its display config + cases, or + subgroups) to a JSON string ready to download. */
export function exportGroup(id: string): string {
  const meta = getGroupMeta(id);
  if (!meta) throw new Error(`Unknown group: ${id}`);
  const file: GroupExportFile = {
    formatVersion: 1,
    name: meta.name,
    displayConfig: meta.displayConfig,
    category: meta.category,
    hasSubgroups: meta.hasSubgroups,
    ...(meta.hasSubgroups ? { subgroups: meta.subgroups ?? [] } : { cases: loadAlgGroup(id) }),
  };
  return JSON.stringify(file, null, 2);
}

/**
 * Import a group from a JSON string (either this app's own export format, or
 * a bare `RawCase[]` array like the bundled built-in files' shape — treated
 * as a flat, no-subgroups group named after `fallbackName`). `fallbackCategory`
 * is used for both: the bare-array case always needs it, and the export-file
 * case falls back to it only when the file predates the category field.
 */
export function importGroup(json: string, fallbackName: string, fallbackCategory: AlgCategory = "Other"): string {
  const parsed: unknown = JSON.parse(json, (k, v) => (k === "builtIn" || k === "legacyId" || k === "formerIds" || k === "hidden" ? undefined : v)); // an import is yours: fully editable (and all shown)

  if (Array.isArray(parsed)) {
    const id = createGroup(fallbackName, undefined, false, "", fallbackCategory);
    saveAlgGroupStructural(id, hydrateCasesFromRaw(parsed as RawCase[], id));
    return id;
  }

  const file = parsed as Partial<GroupExportFile>;
  if (typeof file.name !== "string" || typeof file.hasSubgroups !== "boolean") {
    throw new Error("Not a recognised group export file");
  }
  const groups = listGroups();
  const id = uniqueGroupId(file.name, groups);
  const displayConfig = file.displayConfig ?? DEFAULT_DISPLAY_CONFIG;
  const meta: AlgGroupMeta = {
    id,
    name: file.name,
    isBuiltIn: false,
    displayConfig,
    category: file.category ?? fallbackCategory,
    hasSubgroups: file.hasSubgroups,
    ...(file.hasSubgroups ? { subgroups: file.subgroups ?? [] } : {}),
  };
  writeRegistry([...groups, meta]);
  if (file.hasSubgroups) {
    // writeRegistry strips subgroups' `cases` before persisting (see its
    // own doc comment) — an imported group has no bundled base to fall
    // back to, so each subgroup's cases must be saved into its own overlay
    // key explicitly, in full/structural mode, or they'd be silently lost.
    for (const sg of file.subgroups ?? []) saveOverlayStructural(subgroupKey(id, sg.id), sg.cases);
  } else {
    saveAlgGroupStructural(id, file.cases ?? []);
  }
  return id;
}

/** A copy of a group (e.g. a built-in set) as a group of your own — fully editable. Returns its id. */
export function duplicateGroup(id: string, name?: string): string {
  const meta = getGroupMeta(id);
  if (!meta) throw new Error(`Unknown group: ${id}`);
  const file = JSON.parse(exportGroup(id)) as GroupExportFile;
  file.name = name ?? `My ${meta.name}`;
  return importGroup(JSON.stringify(file), file.name, meta.category);
}

/** Whether a group can appear in Time Attack: a group with subgroups needs at least one Attack-enabled folder; otherwise it's available unless opted out. */
export function isAttackAvailable(g: AlgGroupMeta): boolean {
  return g.hasSubgroups ? (g.subgroups ?? []).some((s) => s.availableInAttack === true) : g.availableInAttack !== false;
}

// ─── One-time migration: built-in sets become read-only (stable ids) ───

const MIGRATED_KEY = "nact_alg_storage_v2";
/**
 * The algorithm data as it was before the migration — a way back should it go wrong (~1.4 M
 * characters of localStorage for a full v1 history); nothing reads it. Kept only until the
 * migration is done: removed then, and at every start after.
 */
const OLD_COPY_KEY = "nact_alg_storage_v1_backup";

/** Run the migration again next time (after importing a backup that may predate it). */
export function resetAlgorithmStorageMigration(): void {
  try {
    localStorage.removeItem(MIGRATED_KEY);
  } catch {
    // nothing to reset
  }
}

/** Two v2 overlays of the same list, `b` over `a` (F2L: the old flat group, then the slot's own key). */
function mergeBuiltIn(a: BuiltInOverlay, b: BuiltInOverlay): BuiltInOverlay {
  const extra = { ...(a.extra ?? {}) };
  for (const [name, list] of Object.entries(b.extra ?? {})) extra[name] = [...(extra[name] ?? []).filter((e) => !list.some((x) => x.alg === e.alg)), ...list];
  const hidden = [...new Set([...(a.hidden ?? []), ...(b.hidden ?? [])])];
  return {
    v: 2,
    variants: { ...(a.variants ?? {}), ...(b.variants ?? {}) },
    cases: { ...(a.cases ?? {}), ...(b.cases ?? {}) },
    ...(Object.keys(extra).length ? { extra } : {}),
    defaults: { ...(a.defaults ?? {}), ...(b.defaults ?? {}) },
    ...(hidden.length ? { hidden } : {}),
    display: { ...(a.display ?? {}), ...(b.display ?? {}) },
  };
}

/**
 * Built-in sets are read-only from now on: progress moves to stable variant
 * ids, edits of built-in cases become your own variants / hidden cases, and
 * cases you had added to a built-in set move to a group of your own ("My OLL
 * cases"…). Runs once (at app start, before anything reads the sets); cheap
 * no-op afterwards.
 */
export function migrateAlgorithmStorage(): void {
  try {
    if (localStorage.getItem(MIGRATED_KEY)) {
      localStorage.removeItem(OLD_COPY_KEY);
      return;
    }
  } catch {
    return;
  }
  // A copy of the old data first (if there's any and it fits) — a way back should the migration go wrong.
  try {
    const old: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("alg_group_") || k.startsWith("alg_subgroup_")) old[k] = localStorage.getItem(k)!;
    }
    if (Object.keys(old).length && !localStorage.getItem(OLD_COPY_KEY)) localStorage.setItem(OLD_COPY_KEY, JSON.stringify(old));
  } catch {
    // no room for the copy — migrate anyway
  }
  const orphanBatches: { from: string; cases: AlgorithmCase[] }[] = [];
  const v1 = (key: string) => {
    const raw = readRawOverlay(key);
    return raw && (raw as unknown as BuiltInOverlay).v !== 2 ? raw : null;
  };
  // F2L slots: the old flat group (alg_group_f2l-<slot>) and the slot's own key, merged into the latter.
  for (const slot of ["front-right", "front-left", "back-right", "back-left"]) {
    const base = bundledCases(`f2l-${slot}`);
    const flatKey = `alg_group_f2l-${slot}`;
    const slotKey = subgroupKey("f2l", slot);
    const flatRaw = v1(flatKey);
    const slotRawAny = readRawOverlay(slotKey);
    const slotRaw = v1(slotKey);
    if (!flatRaw && !slotRaw) continue;
    const a = flatRaw ? migrateToBuiltIn(flatRaw, base) : { overlay: { v: 2 } as BuiltInOverlay, orphans: [] };
    const b = slotRaw ? migrateToBuiltIn(slotRaw, base) : { overlay: ((slotRawAny as unknown as BuiltInOverlay) ?? { v: 2 }) as BuiltInOverlay, orphans: [] };
    writeOverlayWithQuotaFallback(slotKey, mergeBuiltIn(a.overlay, b.overlay) as unknown as CasesOverlay);
    if (flatRaw) localStorage.removeItem(flatKey);
    orphanBatches.push({ from: slotKey, cases: [...a.orphans, ...b.orphans.filter((o) => !a.orphans.some((x) => x.name === o.name))] });
  }
  // Every other built-in list: reading it migrates it (algOverlayStore.loadBuiltIn).
  for (const g of listGroups().filter((x) => x.isBuiltIn)) {
    if (g.id === "f2l") continue;
    if (g.hasSubgroups) for (const sg of g.subgroups ?? []) getSubgroupCases(g.id, sg.id);
    else loadAlgGroup(g.id);
  }
  orphanBatches.push(...takeOrphanCases());
  // Cases you had added to a built-in set → a group of your own, next to it.
  for (const { from, cases } of orphanBatches) {
    if (!cases.length) continue;
    const m = /^alg_group_(.+)$/.exec(from) ?? /^alg_subgroup_([^_]+)_(.+)$/.exec(from);
    const meta = m ? getGroupMeta(m[1]) : undefined;
    const sub = m?.[2] ? meta?.subgroups?.find((s) => s.id === m[2]) : undefined;
    const name = `My ${[meta?.name ?? "algorithm", sub?.name].filter(Boolean).join(" ")} cases`;
    const id = createGroup(name, { ...DEFAULT_DISPLAY_CONFIG, ...meta?.displayConfig, ...sub?.displayConfig } as DisplayConfig, false, cases[0]?.algList[0]?.alg ?? "", meta?.category ?? "Other");
    saveAlgGroupStructural(id, cases.map((c) => ({ ...c, builtIn: undefined, algList: c.algList.map((v) => ({ ...v, builtIn: undefined, legacyId: undefined, formerIds: undefined })) })));
  }
  // Done: the copy isn't needed any more — and on a full localStorage it may be what keeps the mark from fitting.
  // Only once the mark is in does the copy go; if the mark won't fit even without it, the copy goes back.
  let copy: string | null = null;
  try {
    copy = localStorage.getItem(OLD_COPY_KEY);
    localStorage.setItem(MIGRATED_KEY, "1");
    localStorage.removeItem(OLD_COPY_KEY);
  } catch {
    try {
      localStorage.removeItem(OLD_COPY_KEY);
      localStorage.setItem(MIGRATED_KEY, "1");
    } catch {
      // not marked: runs again next time, with its way back
      try {
        if (copy !== null) localStorage.setItem(OLD_COPY_KEY, copy);
      } catch {
        // gone
      }
    }
  }
}
