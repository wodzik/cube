import { describe, expect, it } from "bun:test";
import { tryWindowIsOpen, tryWindowOpened } from "./tryWindow";

describe("tryWindow", () => {
  it("is open while any window is on Try; one window's leaving is counted once", () => {
    expect(tryWindowIsOpen()).toBe(false);
    const first = tryWindowOpened();
    const second = tryWindowOpened();
    expect(tryWindowIsOpen()).toBe(true);
    first();
    first(); // (an effect's cleanup run twice must not close the other's)
    expect(tryWindowIsOpen()).toBe(true);
    second();
    expect(tryWindowIsOpen()).toBe(false);
  });
});
