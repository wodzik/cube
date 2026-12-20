import { describe, expect, it } from "bun:test";
import { timerStateOf } from "./timerState";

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
