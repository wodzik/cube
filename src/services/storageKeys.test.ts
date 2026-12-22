import { describe, expect, it, beforeEach } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import "../testSetup";
import { backupHasSolves, splitSolves, exportBackup, importBackup, isBackedUp, isDeclared } from "./storageKeys";
import { caseViewPrefKeys } from "../hooks/useCaseViewPrefs";

describe("backup", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips every backed-up key byte for byte, plain strings included", () => {
    localStorage.setItem("nact_solves", JSON.stringify([{ id: "a", timeMs: 9000 }]));
    localStorage.setItem("nact_theme", "light"); // not JSON
    localStorage.setItem("nact_bld_letters", JSON.stringify({ scheme: "speffz" }));
    localStorage.setItem("nact_trainer_ladder", JSON.stringify({ cross: 5 }));
    localStorage.setItem("alg_subgroup_zbll_u", JSON.stringify({ v: 1 }));
    localStorage.setItem("nact_attack_order_oll", JSON.stringify(["1", "2"]));
    const before = snapshot();

    const file = JSON.parse(JSON.stringify(exportBackup()));
    localStorage.clear();
    importBackup(file);

    expect(snapshot()).toEqual(before);
  });

  it("leaves out view state and migration bookkeeping", () => {
    localStorage.setItem("nact_solves", "[]");
    localStorage.setItem("nact_last_view_practice", JSON.stringify({ group: "oll" }));
    localStorage.setItem("nact_solve_chart_width", "448");
    localStorage.setItem("nact_alg_storage_v2", "1");
    localStorage.setItem("nact_alg_storage_v1_backup", "{}");
    localStorage.setItem("someone_elses_key", "x");

    expect(Object.keys(exportBackup().entries)).toEqual(["nact_solves"]);
  });

  it("imports only backed-up keys from a file", () => {
    importBackup({ format: "act-backup", version: 2, entries: { nact_solves: "[]", evil_key: "x", nact_alg_storage_v2: "1" } });
    expect(snapshot()).toEqual({ nact_solves: "[]" });
  });

  it("still imports a backup made before the format was versioned (parsed JSON values)", () => {
    importBackup({ nact_solves: [{ id: "a" }], alg_group_oll: { cases: [] }, nact_gyro: true, junk: 1 });
    expect(snapshot()).toEqual({
      nact_solves: JSON.stringify([{ id: "a" }]),
      alg_group_oll: JSON.stringify({ cases: [] }),
      nact_gyro: "true",
    });
  });

  it("restoring a backup's solve history replaces the current one, whichever key either is under", () => {
    localStorage.setItem("nact_solves_v2", "[1]");
    importBackup({ nact_solves: [{ id: "a" }] });
    expect(snapshot()).toEqual({ nact_solves: JSON.stringify([{ id: "a" }]) });

    localStorage.setItem("nact_solves", "[2]");
    importBackup({ format: "act-backup", version: 2, entries: { nact_solves_v2: "[3]" } });
    expect(snapshot()).toEqual({ nact_solves_v2: "[3]" });
  });

  it("an import that fails partway leaves everything as it was", () => {
    localStorage.setItem("nact_solves_v2", "[1]");
    localStorage.setItem("nact_gyro", "false");
    const realSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves") throw new DOMException("quota exceeded", "QuotaExceededError");
      realSetItem(key, value);
    };
    try {
      expect(() => importBackup({ nact_gyro: true, nact_solves: [{ id: "a" }] })).toThrow();
    } finally {
      localStorage.setItem = realSetItem;
    }
    expect(snapshot()).toEqual({ nact_solves_v2: "[1]", nact_gyro: "false" });
  });

  it("rejects a file that is not a backup", () => {
    expect(() => importBackup(null)).toThrow();
    expect(() => importBackup([1, 2])).toThrow();
    expect(() => importBackup({ format: "act-backup", version: 99, entries: {} })).toThrow();
  });

  it("knows prefixed keys", () => {
    expect(isBackedUp("alg_group_my-own")).toBe(true);
    expect(isBackedUp("nact_view_back_view_case_f2l")).toBe(true);
    expect(isBackedUp("nact_next_scramble")).toBe(false);
    expect(isDeclared("nact_next_scramble")).toBe(true);
    expect(isDeclared("nact_typo")).toBe(false);
  });
});

describe("keys built at runtime are backed up", () => {
  it("every view preference the case views write (per page and bucket)", () => {
    expect(caseViewPrefKeys().filter((k) => !isBackedUp(k))).toEqual([]);
  });
});

describe("every storage key in the source is declared", () => {
  it("each nact_ / alg_ / attack_ key literal under src/ is in storageKeys.ts", () => {
    const undeclared: string[] = [];
    for (const file of sourceFiles(join(import.meta.dir, ".."))) {
      if (file.endsWith(".test.ts") || file.endsWith("storageKeys.ts")) continue;
      const text = readFileSync(file, "utf8");
      // A quoted key, or the static head of a template key (`nact_attack_order_${group}`).
      for (const m of text.matchAll(/["'`]((?:nact_|alg_group_|alg_subgroup_|attack_sessions_)[A-Za-z0-9_-]*)/g)) {
        const key = m[1];
        if (!isDeclared(key)) undeclared.push(`${file.split("/src/")[1]}: ${key}`);
      }
    }
    expect(undeclared).toEqual([]);
  });
});

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    out[k] = localStorage.getItem(k)!;
  }
  return out;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe("backupHasSolves", () => {
  it("a version-2 file or an old flat one with solves under either key: yes; without, or not a backup: no", () => {
    expect(backupHasSolves({ format: "act-backup", version: 2, entries: { nact_solves_v2: "[]" } })).toBe(true);
    expect(backupHasSolves({ format: "act-backup", version: 2, entries: { nact_theme: "dark" } })).toBe(false);
    expect(backupHasSolves({ nact_solves: [] })).toBe(true);
    expect(backupHasSolves({ nact_theme: "dark" })).toBe(false);
    expect(backupHasSolves(null)).toBe(false);
    expect(backupHasSolves([1])).toBe(false);
  });
});

describe("splitSolves", () => {
  it("takes the solves entries out (raw strings), leaving the rest importable", () => {
    const v2 = { format: "act-backup", version: 2, entries: { nact_solves_v2: "[1]", nact_solves: "[2]", nact_theme: "dark" } };
    const { solves, rest } = splitSolves(v2);
    expect(solves).toEqual({ v2: "[1]", old: "[2]" });
    expect(rest).toEqual({ format: "act-backup", version: 2, entries: { nact_theme: "dark" } });
    const flat = splitSolves({ nact_solves: [{ id: "a" }], nact_theme: "dark" });
    expect(flat.solves).toEqual({ v2: undefined, old: '[{"id":"a"}]' });
    expect(flat.rest).toEqual({ nact_theme: "dark" });
    expect(splitSolves({ nact_theme: "dark" }).solves).toEqual({});
  });
});
