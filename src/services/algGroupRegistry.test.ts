import { describe, it, expect, beforeEach } from "bun:test";
import "../testSetup";
import { caseList } from "./caseList";
import {
  listGroups,
  getGroupMeta,
  getSubgroupCases,
  saveSubgroupCases,
  addSubgroup,
  deleteSubgroup,
  createGroup,
  deleteGroup,
  resetBuiltInGroup,
  exportGroup,
  importGroup,
  migrateAlgorithmStorage,
  duplicateGroup,
} from "./algGroupRegistry";
import {
  loadAlgGroup,
} from "./algorithmStore";
import type { AlgorithmCase } from "../types/algorithm";
import type { StickeringMaskOrbits } from "../types/cube";

/** Raw on-disk value for a localStorage key — asserting on this (not the hydrated API output) confirms WHAT'S actually persisted, not just what's readable back. */
function rawStored(key: string): unknown {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : undefined;
}

function makeCase(name: string, variantId = `${name}-v0`): AlgorithmCase {
  return {
    name,
    category: "Test",
    algList: [
      {
        id: variantId,
        name: "Main",
        alg: "R U R' U'",
        isDefault: true,
        times: [],
        ao5: null,
        ao12: null,
        ao100: null,
        bestTime: null,
        learningStatus: "not-started",
      },
    ],
  };
}

describe("algGroupRegistry — subgroup case storage (ZBLL/F2L/Advanced F2L/VLS pattern)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("listGroups() never hydrates subgroup cases — cheap [] placeholders, no per-subgroup localStorage reads needed", () => {
    const zbll = listGroups().find((g) => g.id === "zbll")!;
    expect(zbll.hasSubgroups).toBe(true);
    expect(zbll.subgroups!.length).toBe(7);
    for (const sg of zbll.subgroups!) expect(sg.cases).toEqual([]);
  });

  it("nact_alg_groups never carries subgroup case data, even for the biggest bundled set (ZBLL, 472 cases)", () => {
    listGroups(); // first-time seed/build
    const raw = rawStored("nact_alg_groups") as { id: string; subgroups?: { cases: unknown[] }[] }[];
    const zbll = raw.find((g) => g.id === "zbll")!;
    for (const sg of zbll.subgroups!) expect(sg.cases).toEqual([]);
    // Sanity: the whole registry blob stays small — nowhere near what 472
    // fully-hydrated cases would cost if they were embedded.
    expect(JSON.stringify(raw).length).toBeLessThan(30_000);
  });

  it("getGroupMeta() hydrates that ONE group's subgroups with real bundled cases", () => {
    const zbll = getGroupMeta("zbll")!;
    expect(zbll.subgroups![0].cases.length).toBeGreaterThan(0);
    expect(zbll.subgroups![0].cases[0].name).toBeTruthy();
  });

  it("getSubgroupCases() returns the bundled cases for one pattern without touching localStorage", () => {
    const cases = getSubgroupCases("zbll", "zbll-u");
    expect(cases.length).toBeGreaterThan(0);
    expect(localStorage.getItem("alg_subgroup_zbll_zbll-u")).toBeNull();
  });

  it("recording an attempt on a ZBLL case persists ONLY a sparse overlay at its own key — no case names/algs, nothing in nact_alg_groups", () => {
    const cases = getSubgroupCases("zbll", "zbll-u");
    const caseName = cases[0].name;
    const variantId = cases[0].algList[0].id;
    caseList("zbll", "zbll-u").recordAttempt(caseName, variantId, { time: 4.2, hadErrors: false });

    const raw = rawStored("alg_subgroup_zbll_zbll-u") as { variants?: Record<string, unknown>; full?: unknown };
    expect(raw.full).toBeUndefined();
    expect(Object.keys(raw.variants!)).toEqual([variantId]);
    expect(JSON.stringify(raw)).not.toContain(caseName);
    expect(JSON.stringify(raw)).not.toContain(cases[0].algList[0].alg);

    // Sibling subgroups are untouched, and the registry was never even
    // read/written by this — recordSubgroupAttempt only ever touches this
    // one subgroup's own overlay key.
    expect(localStorage.getItem("alg_subgroup_zbll_zbll-l")).toBeNull();
    expect(localStorage.getItem("nact_alg_groups")).toBeNull();

    // And it reads back correctly, merged onto the bundled base.
    const reloaded = getSubgroupCases("zbll", "zbll-u");
    const variant = reloaded.find((c) => c.name === caseName)!.algList[0];
    expect(variant.times).toHaveLength(1);
    expect(variant.bestTime).toBe(4.2);
  });

  it("setSubgroupLearningStatus / setSubgroupCaseSelected persist correctly for a subgroup", () => {
    const cases = getSubgroupCases("vls", "ub");
    const caseName = cases[0].name;
    const variantId = cases[0].algList[0].id;
    caseList("vls", "ub").setLearningStatus(caseName, variantId, "learned");
    caseList("vls", "ub").setSelected(cases[1].name, true);

    const reloaded = getSubgroupCases("vls", "ub");
    expect(reloaded.find((c) => c.name === caseName)!.algList[0].learningStatus).toBe("learned");
    expect(reloaded.find((c) => c.name === cases[1].name)!.selected).toBe(true);
  });

  it("a built-in subgroup stays read-only: an edited bundled algorithm keeps its text, your own variant persists (no full copy), other subgroups untouched", () => {
    const cases = getSubgroupCases("zbll", "zbll-l");
    const bundled = cases[0].algList[0].alg;
    const mine = { ...cases[0].algList[0], id: "u-mine", name: "Mine", alg: "EDITED ALG", isDefault: false, builtIn: undefined };
    caseList("zbll", "zbll-l").update({ ...cases[0], algList: [{ ...cases[0].algList[0], alg: "NOT KEPT" }, ...cases[0].algList.slice(1), mine] });

    expect((rawStored("alg_subgroup_zbll_zbll-l") as { full?: unknown }).full).toBeUndefined();
    const reloaded = getSubgroupCases("zbll", "zbll-l")[0];
    expect(reloaded.algList[0].alg).toBe(bundled);
    expect(reloaded.algList.find((v) => v.id === "u-mine")!.alg).toBe("EDITED ALG");

    caseList("zbll", "zbll-l").recordAttempt(cases[0].name, "u-mine", { time: 3, hadErrors: false });
    expect(getSubgroupCases("zbll", "zbll-l")[0].algList.find((v) => v.id === "u-mine")!.times).toHaveLength(1);

    // A DIFFERENT ZBLL subgroup is completely unaffected.
    expect(localStorage.getItem("alg_subgroup_zbll_zbll-u")).toBeNull();
  });

  it("a built-in subgroup refuses new cases and hides instead of deleting; a subgroup of your own in a built-in group takes new cases", () => {
    expect(caseList("vls", "uf").add(makeCase("My Custom VLS Case"))).toBe(false);
    const name = getSubgroupCases("vls", "uf")[0].name;
    caseList("vls", "uf").remove(name);
    expect(getSubgroupCases("vls", "uf").find((c) => c.name === name)!.hidden).toBe(true);

    addSubgroup("zbll", { id: "mine", name: "Mine", previewAlg: "" });
    expect(caseList("zbll", "mine").add(makeCase("My ZBLL"))).toBe(true);
    expect(getSubgroupCases("zbll", "mine").map((c) => c.name)).toEqual(["My ZBLL"]);
    caseList("zbll", "mine").remove("My ZBLL");
    expect(getSubgroupCases("zbll", "mine")).toEqual([]);
  });

  describe("F2L subgroups — bundled base sourced from the pre-merge flat groups", () => {
    it("getSubgroupCases('f2l', 'front-right') matches loadAlgGroup('f2l-front-right') when untouched", () => {
      const viaSubgroup = getSubgroupCases("f2l", "front-right");
      const viaFlatStore = loadAlgGroup("f2l-front-right");
      expect(viaSubgroup.map((c) => c.name)).toEqual(viaFlatStore.map((c) => c.name));
    });

    it("recording an F2L subgroup attempt does NOT touch the old flat alg_group_f2l-front-right key — it's a separate overlay layered on top", () => {
      const cases = getSubgroupCases("f2l", "front-right");
      caseList("f2l", "front-right").recordAttempt(cases[0].name, cases[0].algList[0].id, { time: 2, hadErrors: false });

      expect(localStorage.getItem("alg_group_f2l-front-right")).toBeNull();
      expect(rawStored("alg_subgroup_f2l_front-right")).toBeDefined();
      expect(getSubgroupCases("f2l", "front-right")[0].algList[0].times).toHaveLength(1);
    });

    it("old progress on the pre-merge flat group (alg_group_f2l-<slot>) is merged into the slot at migration", () => {
      const flatCases = getSubgroupCases("f2l", "front-left");
      localStorage.setItem("alg_group_f2l-front-left", JSON.stringify({ variants: { "f2l-front-left-0-0": { times: [{ time: 7, hadErrors: false }], learningStatus: "learning" } } }));
      migrateAlgorithmStorage();

      const viaSubgroup = getSubgroupCases("f2l", "front-left");
      expect(viaSubgroup.find((c) => c.name === flatCases[0].name)!.algList[0].times).toHaveLength(1);
      expect(localStorage.getItem("alg_group_f2l-front-left")).toBeNull();
    });
  });

  describe("resetBuiltInGroup", () => {
    it("clears every subgroup's overlay for a bundled subgroup group (ZBLL)", () => {
      const cases = getSubgroupCases("zbll", "zbll-u");
      caseList("zbll", "zbll-u").recordAttempt(cases[0].name, cases[0].algList[0].id, { time: 5, hadErrors: false });
      expect(localStorage.getItem("alg_subgroup_zbll_zbll-u")).not.toBeNull();

      resetBuiltInGroup("zbll");
      expect(localStorage.getItem("alg_subgroup_zbll_zbll-u")).toBeNull();
      expect(getSubgroupCases("zbll", "zbll-u")[0].algList[0].times).toEqual([]);
    });

    it("also clears the pre-merge flat groups' own data for F2L", () => {
      caseList("f2l-back-right").recordAttempt(loadAlgGroup("f2l-back-right")[0].name, loadAlgGroup("f2l-back-right")[0].algList[0].id, {
        time: 1,
        hadErrors: false,
      });
      resetBuiltInGroup("f2l");
      expect(localStorage.getItem("alg_group_f2l-back-right")).toBeNull();
      expect(getSubgroupCases("f2l", "back-right")[0].algList[0].times).toEqual([]);
    });
  });

  describe("custom (user-created) subgroup groups — no bundled base", () => {
    it("a freshly created subgroup + case persists correctly and cleans up on delete", () => {
      const groupId = createGroup("My ZBLL-like Set", undefined, true);
      addSubgroup(groupId, { id: "pattern-1", name: "Pattern 1", previewAlg: "" });
      const added = caseList(groupId, "pattern-1").add(makeCase("Case A"));
      expect(added).toBe(true);

      const cases = getSubgroupCases(groupId, "pattern-1");
      expect(cases).toHaveLength(1);
      caseList(groupId, "pattern-1").recordAttempt("Case A", cases[0].algList[0].id, { time: 6, hadErrors: false });
      expect(getSubgroupCases(groupId, "pattern-1")[0].algList[0].times).toHaveLength(1);

      deleteSubgroup(groupId, "pattern-1");
      expect(localStorage.getItem(`alg_subgroup_${groupId}_pattern-1`)).toBeNull();

      deleteGroup(groupId);
      expect(listGroups().some((g) => g.id === groupId)).toBe(false);
    });
  });

  describe("export / import round-trip", () => {
    it("exporting and reimporting a subgroup-based group preserves case data (in the new group's own overlay keys, not the registry)", () => {
      const groupId = createGroup("Export Test", undefined, true);
      addSubgroup(groupId, { id: "p1", name: "P1", previewAlg: "" });
      caseList(groupId, "p1").add(makeCase("Exported Case"));
      caseList(groupId, "p1").recordAttempt("Exported Case", getSubgroupCases(groupId, "p1")[0].algList[0].id, {
        time: 3.3,
        hadErrors: false,
      });

      const json = exportGroup(groupId);
      const importedId = importGroup(json, "Reimported");

      const importedCases = getSubgroupCases(importedId, "p1");
      expect(importedCases).toHaveLength(1);
      expect(importedCases[0].algList[0].times).toEqual([{ time: 3.3, hadErrors: false }]);

      // The registry itself never carries the imported case payload.
      const raw = rawStored("nact_alg_groups") as { id: string; subgroups?: { cases: unknown[] }[] }[];
      const importedMeta = raw.find((g) => g.id === importedId)!;
      for (const sg of importedMeta.subgroups!) expect(sg.cases).toEqual([]);
    });
  });

  it("saveSubgroupCases is the dynamic-mode entry point mutations build on — a built-in subgroup stores just your part", () => {
    const name = getSubgroupCases("zbll", "zbll-t")[0].name;
    saveSubgroupCases("zbll", "zbll-t", getSubgroupCases("zbll", "zbll-t").map((c) => (c.name === name ? { ...c, selected: true } : c)));
    const raw = rawStored("alg_subgroup_zbll_zbll-t") as { v?: number; cases?: Record<string, { selected: boolean }> };
    expect(raw.v).toBe(2);
    expect(raw.cases?.[name]?.selected).toBe(true);
  });
});

describe("EO4A masks", () => {
  type Raw = { rawOverride: StickeringMaskOrbits };
  const states = (stickering: unknown, orbit: string) => (stickering as Raw).rawOverride.orbits[orbit].pieces.map((p) => p!.facelets.join("/"));

  it("the bundled cases carry no mask of their own: the group's shows the U/D-colour stickers, whichever algorithm", () => {
    const cases = loadAlgGroup("eo4a");
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) expect(c.displayConfigOverride).toBeUndefined();
  });

  it("the group's mask: the U/D-colour sticker of the six last edges, the U and D centres, F and B hidden", () => {
    const stickering = getGroupMeta("eo4a")!.displayConfig.stickering;
    // EDGES: UF UR UB UL DF DR DB DL FR FL BR BL.
    expect(states(stickering, "EDGES")).toEqual(["regular/ignored", "regular/ignored", "regular/ignored", "regular/ignored", "regular/ignored", "dim/dim", "regular/ignored", "dim/dim", "dim/dim", "dim/dim", "dim/dim", "dim/dim"]);
    // CENTERS: U L F R B D.
    expect(states(stickering, "CENTERS").map((s) => s.split("/")[0])).toEqual(["regular", "dim", "ignored", "dim", "ignored", "regular"]);
    // CORNERS: U's four, then D's.
    expect(states(stickering, "CORNERS").map((s) => s.split("/")[0])).toEqual(["regular", "regular", "regular", "regular", "dim", "dim", "dim", "dim"]);
  });

  it("a registry stored with the old all-oriented mask is brought to the new one; a mask of the user's own is kept", () => {
    const seed = getGroupMeta("eo4a")!;
    const old = structuredClone(seed.displayConfig.stickering) as Raw & { kind: "mask" };
    old.rawOverride.orbits.EDGES.pieces.forEach((p, i) => [0, 1, 2, 3, 4, 6].includes(i) && (p!.facelets = ["oriented", "oriented"]));
    old.rawOverride.orbits.CENTERS.pieces.forEach((p, i) => (p!.facelets = p!.facelets.map(() => (i === 1 || i === 3 ? "dim" : "ignored"))));
    old.rawOverride.orbits.CORNERS.pieces.forEach((p) => (p!.facelets = ["dim", "dim", "dim"]));
    const stored = JSON.parse(localStorage.getItem("nact_alg_groups")!) as { id: string; displayConfig: { stickering: unknown } }[];
    stored.find((g) => g.id === "eo4a")!.displayConfig.stickering = old;
    localStorage.setItem("nact_alg_groups", JSON.stringify(stored));
    expect(states(getGroupMeta("eo4a")!.displayConfig.stickering, "EDGES")[0]).toBe("regular/ignored");
    // The first default, every centre dimmed: brought over too.
    const first = structuredClone(old);
    first.rawOverride.orbits.CENTERS.pieces.forEach((p) => (p!.facelets = p!.facelets.map(() => "dim")));
    stored.find((g) => g.id === "eo4a")!.displayConfig.stickering = first;
    localStorage.setItem("nact_alg_groups", JSON.stringify(stored));
    expect(states(getGroupMeta("eo4a")!.displayConfig.stickering, "EDGES")[0]).toBe("regular/ignored");
    // The third: today's, with every corner dimmed.
    const third = structuredClone(seed.displayConfig.stickering) as Raw & { kind: "mask" };
    third.rawOverride.orbits.CORNERS.pieces.forEach((p) => (p!.facelets = ["dim", "dim", "dim"]));
    stored.find((g) => g.id === "eo4a")!.displayConfig.stickering = third;
    localStorage.setItem("nact_alg_groups", JSON.stringify(stored));
    expect(states(getGroupMeta("eo4a")!.displayConfig.stickering, "CORNERS")[0]).toBe("regular/regular/regular");
    const own = structuredClone(old);
    own.rawOverride.orbits.EDGES.pieces[0]!.facelets = ["regular", "regular"];
    stored.find((g) => g.id === "eo4a")!.displayConfig.stickering = own;
    localStorage.setItem("nact_alg_groups", JSON.stringify(stored));
    expect(states(getGroupMeta("eo4a")!.displayConfig.stickering, "EDGES")[0]).toBe("regular/regular");
  });
});

describe("EO4A pictures kept from before", () => {
  const oldPicture = (first: string) => ({
    cameraLatitude: 20,
    stickering: { kind: "mask", pieceGroups: [], rawOverride: { orbits: { EDGES: { pieces: Array.from({ length: 12 }, (_, i) => ({ facelets: [0, 1, 2, 3, 4, 6].includes(i) ? [i ? "mystery" : first, i ? "mystery" : first] : ["dim", "dim"] })) } } } },
  });

  beforeEach(() => localStorage.clear());

  it("a stored copy of a case's old picture is dropped; one the user drew is kept", () => {
    const [a, b] = loadAlgGroup("eo4a").map((c) => c.name);
    localStorage.setItem("alg_group_eo4a", JSON.stringify({ v: 2, display: { [a]: oldPicture("oriented"), [b]: oldPicture("regular") } }));
    const cases = loadAlgGroup("eo4a");
    expect(cases.find((c) => c.name === a)!.displayConfigOverride).toBeUndefined();
    expect(cases.find((c) => c.name === b)!.displayConfigOverride).toBeDefined();
    expect(Object.keys(JSON.parse(localStorage.getItem("alg_group_eo4a")!).display)).toEqual([b]);
  });
});

describe("Second Block Last Slot mask", () => {
  // CENTERS orbit order: U, L, F, R, B, D. Its algs turn r/M, which moves the U/F/B/D centres, so they're hidden; L/R anchor the blocks.
  type Mask = { rawOverride: StickeringMaskOrbits };
  const centerState = (stickering: unknown) =>
    (stickering as Mask).rawOverride.orbits.CENTERS.pieces.map((p): string => (p!.facelets.every((f) => f === "ignored") ? "hidden" : p!.facelets[0]));
  const HIDDEN_OTHERS = ["hidden", "regular", "hidden", "regular", "hidden", "hidden"];

  beforeEach(() => {
    localStorage.clear();
  });

  it("a fresh registry hides the U/F/B/D centres", () => {
    expect(centerState(getGroupMeta("second-block-last-slot")!.displayConfig.stickering)).toEqual(HIDDEN_OTHERS);
  });

  it("CMLL keeps its dimmed centres — only Second Block Last Slot changed", () => {
    expect(centerState(getGroupMeta("cmll")!.displayConfig.stickering)).toEqual(["dim", "regular", "dim", "regular", "dim", "dim"]);
  });

  it("a stored registry with the old dimmed centres is upgraded once, keeping the user's other mask changes", () => {
    const groups = listGroups();
    const sbls = groups.find((g) => g.id === "second-block-last-slot")!;
    const raw = (sbls.displayConfig.stickering as Mask).rawOverride;
    // Old shipped state: the four centres dimmed; plus one edit the user made themselves (top-front edge shown).
    raw.orbits.CENTERS.pieces = raw.orbits.CENTERS.pieces.map((p, i) => ([0, 2, 4, 5].includes(i) ? { facelets: ["dim", "dim", "dim", "dim"] } : p)) as typeof raw.orbits.CENTERS.pieces;
    raw.orbits.EDGES.pieces[0] = { facelets: ["regular", "regular"] };
    localStorage.setItem("nact_alg_groups", JSON.stringify(groups));

    const upgraded = getGroupMeta("second-block-last-slot")!.displayConfig.stickering as Mask;
    expect(centerState(upgraded)).toEqual(HIDDEN_OTHERS);
    expect(upgraded.rawOverride.orbits.EDGES.pieces[0]!.facelets).toEqual(["regular", "regular"]);
    // And it was persisted, so the fix-up doesn't repeat.
    const stored = (rawStored("nact_alg_groups") as { id: string; displayConfig: { stickering: unknown } }[]).find((g) => g.id === "second-block-last-slot")!;
    expect(centerState(stored.displayConfig.stickering)).toEqual(HIDDEN_OTHERS);
  });
});

describe("migrateAlgorithmStorage", () => {
  beforeEach(() => localStorage.clear());

  it("cases you had added to a built-in set move to a group of your own; runs once", () => {
    const pll = loadAlgGroup("pll");
    const full = pll.map((c) => ({ ...c, builtIn: undefined, algList: c.algList.map((v) => ({ ...v, id: v.legacyId!, builtIn: undefined, legacyId: undefined })) }));
    const mine: AlgorithmCase = { name: "My PLL", category: "Mine", algList: [{ id: "x", name: "Main", alg: "R U R' U'", isDefault: true, times: [{ time: 3, hadErrors: false }], ao5: null, ao12: null, ao100: null, bestTime: null, learningStatus: "learning" }] };
    localStorage.setItem("alg_group_pll", JSON.stringify({ full: [...full, mine] }));

    migrateAlgorithmStorage();
    const group = listGroups().find((g) => g.name === "My PLL cases")!;
    expect(group).toBeDefined();
    expect(group.isBuiltIn).toBe(false);
    const moved = loadAlgGroup(group.id);
    expect(moved.map((c) => c.name)).toEqual(["My PLL"]);
    expect(moved[0].algList[0].times).toHaveLength(1);
    expect(loadAlgGroup("pll").some((c) => c.name === "My PLL")).toBe(false);

    migrateAlgorithmStorage(); // a second run changes nothing
    expect(listGroups().filter((g) => g.name.startsWith("My PLL cases"))).toHaveLength(1);
  });

  it("the copy of the old data goes once the migration is done; one an older build kept goes at start", () => {
    localStorage.setItem("alg_group_pll", JSON.stringify({ full: [] }));
    migrateAlgorithmStorage();
    expect(localStorage.getItem("nact_alg_storage_v2")).toBe("1");
    expect(localStorage.getItem("nact_alg_storage_v1_backup")).toBeNull();
    localStorage.setItem("nact_alg_storage_v1_backup", JSON.stringify({ alg_group_pll: "{}" }));
    const before = localStorage.getItem("alg_group_pll");
    migrateAlgorithmStorage();
    expect(localStorage.getItem("nact_alg_storage_v1_backup")).toBeNull();
    expect(localStorage.getItem("alg_group_pll")).toBe(before);
  });

  it("the mark doesn't fit even without the copy: the copy stays (the way back)", () => {
    localStorage.setItem("nact_alg_storage_v1_backup", "{\"alg_group_pll\":\"x\"}");
    localStorage.setItem("alg_group_pll", "not json");
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k: string, v: string) => {
      if (k === "nact_alg_storage_v2") throw new Error("QuotaExceededError");
      setItem(k, v);
    };
    try {
      migrateAlgorithmStorage();
    } finally {
      localStorage.setItem = setItem;
    }
    expect(localStorage.getItem("nact_alg_storage_v2")).toBeNull();
    expect(localStorage.getItem("nact_alg_storage_v1_backup")).toBe("{\"alg_group_pll\":\"x\"}");
  });

  it("a full localStorage: the copy goes to make room for the mark", () => {
    localStorage.setItem("alg_group_pll", JSON.stringify({ full: [] }));
    const setItem = localStorage.setItem.bind(localStorage);
    let full = true;
    localStorage.setItem = (k: string, v: string) => {
      if (k === "nact_alg_storage_v2" && localStorage.getItem("nact_alg_storage_v1_backup") !== null && full) throw new Error("QuotaExceededError");
      setItem(k, v);
    };
    try {
      migrateAlgorithmStorage();
    } finally {
      localStorage.setItem = setItem;
      full = false;
    }
    expect(localStorage.getItem("nact_alg_storage_v2")).toBe("1");
    expect(localStorage.getItem("nact_alg_storage_v1_backup")).toBeNull();
  });
});

describe("duplicateGroup", () => {
  beforeEach(() => localStorage.clear());

  it("copies a built-in set as a group of your own — editable, with your progress", () => {
    const pll = loadAlgGroup("pll");
    caseList("pll").recordAttempt(pll[0].name, pll[0].algList[0].id, { time: 2, hadErrors: false });
    const id = duplicateGroup("pll");
    const meta = listGroups().find((g) => g.id === id)!;
    expect(meta.isBuiltIn).toBe(false);
    expect(meta.name).toBe("My PLL");
    const copy = loadAlgGroup(id);
    expect(copy).toHaveLength(pll.length);
    expect(copy[0].builtIn).toBeUndefined();
    expect(copy[0].algList.every((v) => !v.builtIn)).toBe(true);
    expect(copy[0].algList[0].times).toHaveLength(1);
    // Editable: a case can be deleted in the copy (the built-in set is untouched).
    caseList(id).remove(copy[0].name);
    expect(loadAlgGroup(id)).toHaveLength(pll.length - 1);
    expect(loadAlgGroup("pll")).toHaveLength(pll.length);
  });
});
