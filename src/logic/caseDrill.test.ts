import { describe, expect, it } from "bun:test";
import { createCaseDrill } from "./caseDrill";
import type { Phase } from "../types/session";

/** Replays into a log; a "case" of `alg` is complete once the delivered moves end with it. */
function replayInto(drill: ReturnType<typeof createCaseDrill>, alg: string[]) {
  const got: Array<[string, number]> = [];
  drill.replay(
    (m, t) => got.push([m, t]),
    (delivered) => delivered.length >= alg.length && delivered.slice(-alg.length).join(" ") === alg.join(" "),
  );
  return got;
}

describe("moves between one case completing and the next arming", () => {
  it("pass straight through while a case is armed", () => {
    const drill = createCaseDrill();
    for (const phase of ["setup", "active", "ready"] as Phase[]) expect(drill.capture("R", 1, phase)).toBe(false);
  });

  it("are held while done / idle, then replayed with their own timestamps", () => {
    const drill = createCaseDrill();
    expect(drill.capture("R", 10, "done")).toBe(true);
    expect(drill.capture("U", 20, "idle")).toBe(true);
    expect(replayInto(drill, ["R", "U", "R'"])).toEqual([["R", 10], ["U", 20]]);
    expect(replayInto(drill, ["R"])).toEqual([]); // nothing left
  });

  it("a fast solver fits two executions into the gap: the second waits for the next arming", () => {
    const drill = createCaseDrill();
    ["R", "U", "R", "U", "F"].forEach((m, i) => drill.capture(m, i, "done"));
    expect(replayInto(drill, ["R", "U"]).map(([m]) => m)).toEqual(["R", "U"]);
    expect(replayInto(drill, ["R", "U"]).map(([m]) => m)).toEqual(["R", "U"]);
    expect(replayInto(drill, ["F"]).map(([m]) => m)).toEqual(["F"]);
  });

  it("a move arriving during the replay joins the queue after the undelivered tail", () => {
    const drill = createCaseDrill();
    ["R", "U", "F"].forEach((m, i) => drill.capture(m, i, "done"));
    drill.replay(
      (m) => {
        if (m === "R") drill.capture("D", 9, "done");
      },
      (delivered) => delivered.length === 1,
    );
    expect(replayInto(drill, ["x"]).map(([m]) => m)).toEqual(["U", "F", "D"]);
  });

  it("are dropped on a manual jump to another case", () => {
    const drill = createCaseDrill();
    drill.capture("R", 1, "done");
    drill.clear();
    expect(replayInto(drill, ["R"])).toEqual([]);
  });
});

describe("each attempt completes once", () => {
  it("once per finished attempt, however often it's asked", () => {
    const drill = createCaseDrill();
    expect(drill.completed("done", 100, 900)).toBe(true);
    expect(drill.completed("done", 100, 900)).toBe(false);
    expect(drill.completed("done", 1000, 1700)).toBe(true);
  });

  it("two attempts finishing in one batched render (a buffered replay) are both counted", () => {
    const drill = createCaseDrill();
    // The phases between them never render: only the endTime tells them apart.
    expect(drill.completed("done", 0, 500)).toBe(true);
    expect(drill.completed("done", 510, 800)).toBe(true);
  });

  it("not before the attempt is done and timed", () => {
    const drill = createCaseDrill();
    expect(drill.completed("active", 100, null)).toBe(false);
    expect(drill.completed("done", null, 900)).toBe(false);
    expect(drill.completed("done", 100, 900)).toBe(true);
  });
});

describe("moving on after a completion", () => {
  /** A clock you advance by hand. */
  function fakeClock() {
    let now = 0;
    let timers: Array<{ at: number; fn: () => void; id: number }> = [];
    let next = 1;
    return {
      clock: {
        setTimeout: (fn: () => void, ms: number) => (timers.push({ at: now + ms, fn, id: next }), next++),
        clearTimeout: (id: number) => void (timers = timers.filter((t) => t.id !== id)),
      },
      tick(ms: number) {
        now += ms;
        const due = timers.filter((t) => t.at <= now);
        timers = timers.filter((t) => t.at > now);
        due.forEach((t) => t.fn());
      },
    };
  }

  it("happens after the delay", () => {
    const { clock, tick } = fakeClock();
    const drill = createCaseDrill(clock);
    let advanced = 0;
    drill.advanceAfter(350, () => advanced++);
    tick(349);
    expect(advanced).toBe(0);
    tick(1);
    expect(advanced).toBe(1);
  });

  it("is called off when another case is armed meanwhile (the selection changed)", () => {
    const { clock, tick } = fakeClock();
    const drill = createCaseDrill(clock);
    let advanced = 0;
    drill.advanceAfter(350, () => advanced++);
    drill.armed();
    tick(1000);
    expect(advanced).toBe(0);
  });

  it("is called off by a manual jump", () => {
    const { clock, tick } = fakeClock();
    const drill = createCaseDrill(clock);
    let advanced = 0;
    drill.advanceAfter(350, () => advanced++);
    drill.clear();
    tick(1000);
    expect(advanced).toBe(0);
  });

  it("a second completion replaces the first's pending advance", () => {
    const { clock, tick } = fakeClock();
    const drill = createCaseDrill(clock);
    const log: string[] = [];
    drill.advanceAfter(350, () => log.push("first"));
    tick(100);
    drill.advanceAfter(350, () => log.push("second"));
    tick(1000);
    expect(log).toEqual(["second"]);
  });
});
