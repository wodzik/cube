import "../testSetup";
import { beforeEach, describe, expect, it } from "bun:test";
import type { AlgorithmVariant } from "../types/algorithm";
import { noteTried, triedAlgs } from "../services/triedAlgs";
import { isMyAlg, splitMyAlgs } from "./myAlgs";

const variant = (id: string, over: Partial<AlgorithmVariant> = {}): AlgorithmVariant => ({ id, name: id, alg: `R ${id}`, isDefault: false, times: [], ao5: null, ao12: null, ao100: null, bestTime: null, learningStatus: "not-started", builtIn: true, ...over });

beforeEach(() => localStorage.clear());

describe("My algs", () => {
  const kase = { builtIn: true };
  it("are the drilled, the tried and the user's own", () => {
    expect(isMyAlg(kase, variant("U"), [])).toBe(false);
    expect(isMyAlg(kase, variant("U", { times: [{ time: 1, hadErrors: false }] }), [])).toBe(true);
    expect(isMyAlg(kase, variant("U"), ["R U"])).toBe(true);
    expect(isMyAlg(kase, variant("U", { builtIn: undefined }), [])).toBe(true);
    // In a list of the user's own, every algorithm is: that tells nothing.
    expect(isMyAlg({}, variant("U", { builtIn: undefined }), [])).toBe(false);
  });
  it("go on top with the default, each part in its order", () => {
    const split = (mine: string, all = "dabc") => splitMyAlgs([...all], (x) => mine.includes(x), (x) => x === "d");
    expect(split("b")).toEqual({ mine: ["d", "b"], others: ["a", "c"] });
    expect(split("cad")).toEqual({ mine: ["d", "a", "c"], others: ["b"] });
    expect(split("")).toBeNull();
    expect(split("abc")).toBeNull();
    expect(split("d")).toEqual({ mine: ["d"], others: ["a", "b", "c"] });
  });
  it("a tried one is noted once, by its case and text", () => {
    noteTried("eolr", "1", "M U M'");
    noteTried("eolr", "1", "M U M'");
    noteTried("eolr", "2", "M2");
    expect(triedAlgs("eolr", "1")).toEqual(["M U M'"]);
    expect(triedAlgs("oll", "1")).toEqual([]);
  });
});
