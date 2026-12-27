import { beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import type { CaseUse } from "../logic/solveDetours";
import { clearToLearn, deleteLearnCase, earlierSolves, isToLearn, noteEarlierUses, noteLearnAttempt, noteUses, setToLearn, toLearn } from "./toLearnStore";

const use = (name: string, detour: boolean, group = "oll", subgroup?: string): CaseUse => ({ kind: "oll", group, ...(subgroup ? { subgroup } : {}), name, detour });

beforeEach(() => localStorage.clear());

describe("toLearnStore", () => {
  it("a detour is worth a word until the case is on the list; the third puts it there", () => {
    expect(noteUses([use("OLL 1", true), use("T", false, "pll")])).toEqual([{ kind: "oll", group: "oll", name: "OLL 1", added: false, detours: 1 }]);
    expect(noteUses([use("OLL 1", true)])[0]).toMatchObject({ added: false, detours: 2 });
    expect(noteUses([use("OLL 1", true)])[0]).toMatchObject({ added: true, detours: 3 });
    expect(toLearn("oll")).toEqual({ "OLL 1": 0 });
    // On the list: nothing more to say.
    expect(noteUses([use("OLL 1", true)])).toEqual([]);
  });

  it("by hand, on and off; off forgets what was counted", () => {
    noteUses([use("OLL 2", true), use("OLL 2", true)]);
    setToLearn("oll", null, "OLL 2", true);
    expect(isToLearn("oll", null, "OLL 2")).toBe(true);
    setToLearn("oll", null, "OLL 2", false);
    expect(isToLearn("oll", null, "OLL 2")).toBe(false);
    expect(noteUses([use("OLL 2", true)])[0]).toMatchObject({ added: false, detours: 1 });
  });

  it("three drill attempts from memory in a row take a case off; not one that isn't on", () => {
    setToLearn("f2l", "front-right", "F2L 5", true);
    expect(noteLearnAttempt("f2l", "front-right", "F2L 5", true)).toEqual({ streak: 1, finished: false });
    expect(toLearn("f2l", "front-right")).toEqual({ "F2L 5": 1 });
    noteLearnAttempt("f2l", "front-right", "F2L 5", true);
    expect(noteLearnAttempt("f2l", "front-right", "F2L 5", true)).toEqual({ streak: 3, finished: true });
    expect(toLearn("f2l", "front-right")).toEqual({});
    expect(noteLearnAttempt("f2l", "front-right", "F2L 5", true)).toBeNull();
    expect(toLearn("f2l", "front-left")).toEqual({});
  });

  it("a deleted case and a cleared list or group go", () => {
    setToLearn("f2l", "front-right", "F2L 5", true);
    setToLearn("f2l", "front-left", "F2L 5", true);
    setToLearn("f2", null, "X", true);
    deleteLearnCase("f2l", "front-right", "F2L 5");
    expect(toLearn("f2l", "front-right")).toEqual({});
    clearToLearn("f2l");
    expect(toLearn("f2l", "front-left")).toEqual({});
    expect(toLearn("f2")).toEqual({ X: 0 });
  });

  it("the same case twice in one solve is one note", () => {
    const notes = noteUses([use("F2L 5", true, "f2l", "front-right"), use("F2L 5", true, "f2l", "front-right")]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ detours: 2, added: false });
    const third = noteUses([use("F2L 5", true, "f2l", "front-right"), use("F2L 5", true, "f2l", "front-right")]);
    expect(third).toHaveLength(1);
    expect(third[0].added).toBe(true);
  });

  it("what isn't an entry is left out, and a case can have any name", () => {
    localStorage.setItem("nact_to_learn", JSON.stringify({ lists: { oll: { "OLL 1": null, "OLL 2": { recent: "x", on: true }, constructor: { recent: [1, 0], on: true } }, pll: 5 }, earlier: "soon" }));
    expect(Object.keys(toLearn("oll"))).toEqual(["constructor"]);
    expect("toString" in toLearn("oll")).toBe(false);
    expect(noteUses([use("OLL 1", true)])).toHaveLength(1);
    localStorage.setItem("nact_to_learn", "{");
    expect(toLearn("oll")).toEqual({});
  });

  it("the earlier solves counted in two tabs: once", () => {
    earlierSolves(1000);
    noteEarlierUses([[use("OLL 3", true)], [use("OLL 3", true)]], { before: 1000, done: 2 }, false);
    // The other tab, with the same two.
    noteEarlierUses([[use("OLL 3", true)], [use("OLL 3", true)]], { before: 1000, done: 2 }, false);
    expect(earlierSolves(0)).toEqual({ before: 1000, done: 2 });
    expect(toLearn("oll")).toEqual({});
  });

  it("listeners hear only of what a page shows: a case on or off a list, its row", () => {
    let heard = 0;
    const g = globalThis as { window?: unknown };
    const had = g.window;
    g.window = { dispatchEvent: () => (heard++, true) };
    try {
      noteUses([use("OLL 1", true), use("T", false, "pll")]);
      noteUses([use("T", true, "pll"), use("OLL 1", false)]);
      expect(heard).toBe(0);
      noteUses([use("OLL 1", true)]);
      noteUses([use("OLL 1", true)]);
      expect(heard).toBe(1);
      noteLearnAttempt("oll", null, "OLL 1", true);
      expect(heard).toBe(2);
    } finally {
      g.window = had;
    }
  });

  it("the earlier solves: fewer left than were counted (deleted since) is the end of it", () => {
    earlierSolves(1000);
    noteEarlierUses([[use("OLL 3", true)], [use("OLL 3", true)]], { before: 1000, done: 2 }, false);
    noteEarlierUses([], { before: 1000, done: 1 }, true);
    expect(earlierSolves(0)).toBeNull();
  });

  it("the earlier solves: a boundary set once, progress kept, done once", () => {
    expect(earlierSolves(1000)).toEqual({ before: 1000, done: 0 });
    expect(earlierSolves(2000)).toEqual({ before: 1000, done: 0 });
    noteEarlierUses([[use("OLL 3", true)], [use("OLL 3", true)]], { before: 1000, done: 2 }, false);
    expect(earlierSolves(3000)).toEqual({ before: 1000, done: 2 });
    noteEarlierUses([[use("OLL 3", true)]], { before: 1000, done: 3 }, true);
    expect(earlierSolves(3000)).toBeNull();
    expect(toLearn("oll")).toEqual({ "OLL 3": 0 });
  });
});
