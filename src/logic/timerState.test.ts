import { describe, expect, it } from "bun:test";
import { timerStateOf, timerTime } from "./timerState";

describe("what the timer shows", () => {
  it("solving, solved, inspecting by phase", () => {
    expect(timerStateOf("active")).toBe("solving");
    expect(timerStateOf("done")).toBe("solved");
    expect(timerStateOf("inspecting")).toBe("inspecting");
    expect(timerStateOf("setup")).toBe("idle");
    expect(timerStateOf("idle")).toBe("idle");
  });

  it("a held last result stays solved while the next attempt is set up", () => {
    expect(timerStateOf("setup", { heldResult: true })).toBe("solved");
  });

  it("a hold-to-start press shows while waiting", () => {
    expect(timerStateOf("ready", { press: "holding" })).toBe("holding");
    expect(timerStateOf("ready", { press: "armed", showReady: true })).toBe("armed");
    expect(timerStateOf("active", { press: "armed" })).toBe("solving");
    expect(timerStateOf("setup", { press: "holding" })).toBe("idle"); // still scrambling
  });

  it("ready only where the page asks for it", () => {
    expect(timerStateOf("ready", { showReady: true })).toBe("ready");
    expect(timerStateOf("ready")).toBe("idle");
  });
});

describe("timerTime", () => {
  it("ended: the fixed time between start and end", () => {
    expect(timerTime(1000, 13_456, false)).toEqual({ ms: 12_456 });
    expect(timerTime(1000, 13_456, true)).toEqual({ ms: 12_456 });
  });
  it("running: a clock since the start", () => {
    expect(timerTime(1000, null, true)).toEqual({ since: 1000 });
  });
  it("not started or not running: zero", () => {
    expect(timerTime(null, null, true)).toEqual({ ms: 0 });
    expect(timerTime(1000, null, false)).toEqual({ ms: 0 });
  });
});
