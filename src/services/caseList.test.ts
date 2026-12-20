import { describe, expect, it, beforeEach } from "bun:test";
import "../testSetup";
import { caseList } from "./caseList";
import { addSubgroup, createGroup } from "./algGroupRegistry";
import type { AlgorithmCase } from "../types/algorithm";

const makeCase = (name: string): AlgorithmCase => ({
  name,
  category: "Test",
  algList: [{ id: `${name}-v0`, name: "Main", alg: "R U R' U'", isDefault: true, times: [], ao5: null, ao12: null, ao100: null, bestTime: null, learningStatus: "not-started" }],
});

// The same behaviour, whichever kind of list: a group's own, or a subgroup's.
const builtIn: Array<[string, () => ReturnType<typeof caseList>]> = [
  ["a built-in group (PLL)", () => caseList("pll")],
  ["a built-in subgroup (ZBLL U)", () => caseList("zbll", "zbll-u")],
];
const own: Array<[string, () => ReturnType<typeof caseList>]> = [
  ["a group of your own", () => caseList(createGroup("Mine"))],
  [
    "a subgroup of your own",
    () => {
      const g = createGroup("Mine with folders", undefined, true);
      addSubgroup(g, { id: "f1", name: "Folder", previewAlg: "" });
      return caseList(g, "f1");
    },
  ],
];

beforeEach(() => localStorage.clear());

describe.each(builtIn)("%s", (_, open) => {
  it("is built in, with cases", () => {
    const list = open();
    expect(list.isBuiltIn()).toBe(true);
    expect(list.cases().length).toBeGreaterThan(0);
  });

  it("records an attempt and keeps status and selection", () => {
    const list = open();
    const [a, b] = list.cases();
    const v = a.algList[0].id;
    list.recordAttempt(a.name, v, { time: 2.5, hadErrors: false });
    list.setLearningStatus(a.name, v, "learned");
    list.setSelected(b.name, true);
    const [a2, b2] = open().cases();
    expect(a2.algList[0].times.map((t) => t.time)).toEqual([2.5]);
    expect(a2.algList[0].learningStatus).toBe("learned");
    expect(b2.selected).toBe(true);
  });

  it("refuses a new case; removing hides one, which can be shown again", () => {
    const list = open();
    expect(list.add(makeCase("Mine"))).toBe(false);
    const name = list.cases()[0].name;
    list.remove(name);
    expect(open().cases().find((c) => c.name === name)?.hidden).toBe(true);
    list.setHidden(name, false);
    expect(open().cases().find((c) => c.name === name)?.hidden).toBeUndefined();
  });

  it("selects in bulk", () => {
    const list = open();
    list.setSelectedBatch(true);
    expect(open().cases().every((c) => c.selected)).toBe(true);
  });
});

describe.each(own)("%s", (_, open) => {
  it("starts empty; adds, edits and deletes cases", () => {
    const list = open();
    expect(list.isBuiltIn()).toBe(false);
    expect(list.cases()).toEqual([]);
    expect(list.add(makeCase("One"))).toBe(true);
    expect(list.add(makeCase("One"))).toBe(false); // a duplicate name
    const one = list.cases()[0];
    list.update({ ...one, algList: [{ ...one.algList[0], alg: "F R U" }] });
    expect(list.cases()[0].algList[0].alg).toBe("F R U");
    list.recordAttempt("One", one.algList[0].id, { time: 4, hadErrors: false });
    expect(list.cases()[0].algList[0].times.length).toBe(1);
    list.remove("One");
    expect(list.cases()).toEqual([]);
  });
});
