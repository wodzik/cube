import { describe, expect, it } from "bun:test";
import { holdShown } from "./PocketHold";

describe("holdShown", () => {
  it("a real smart 2x2 only", () => {
    expect(holdShown("2x2", "gan-gen4")).toBe(true);
    expect(holdShown("2x2", "simulated")).toBe(false);
    expect(holdShown("2x2", undefined)).toBe(false);
    expect(holdShown("3x3", "gan-gen4")).toBe(false);
  });
});
