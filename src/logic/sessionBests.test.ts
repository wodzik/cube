import { describe, expect, it } from "bun:test";
import { newBests } from "./sessionBests";

const eleven = [12, 11, 13, 12, 12, 11.5, 12, 13, 12, 12, 12].map((s) => s * 1000);

describe("newBests", () => {
  it("a best single and ao5, by how much", () => {
    const bests = newBests([...eleven, 10_000]);
    expect(bests.map((b) => b.what)).toEqual(["single"]);
    expect(bests[0].by).toBe(1000);
    // The second fast one in a row brings the averages down too.
    expect(newBests([...eleven, 10_000, 10_000]).map((b) => b.what)).toEqual(["ao5", "ao12"]);
    // An average's own value, not the solve's.
    expect(newBests([...eleven, 10_000, 11_000])[0]).toMatchObject({ what: "ao5", value: 11_666.666666666666 });
  });

  it("from the fifth solve of a session", () => {
    expect(newBests([12_000, 13_000, 12_000, 9000])).toEqual([]);
    expect(newBests([12_000, 13_000, 12_000, 12_000, 9000])).toEqual([{ what: "single", value: 9000, by: 3000 }]);
  });

  it("an equal time, a slower one and a DNF beat nothing", () => {
    expect(newBests([...eleven, 11_000])).toEqual([]);
    expect(newBests([...eleven, 14_000])).toEqual([]);
    expect(newBests([...eleven, Infinity])).toEqual([]);
  });

  it("counting moves: the single only", () => {
    expect(newBests([...eleven, 1, 1, 0.5], false).map((b) => b.what)).toEqual(["single"]);
  });
});
