import { describe, expect, it } from "bun:test";
import { isPageKey, isTop, modalOpened } from "./modalStack";

const key = (target: EventTarget | null = null) => ({ target }) as KeyboardEvent;

describe("which layer a key press belongs to", () => {
  it("the page's while nothing is open", () => {
    expect(isPageKey(key())).toBe(true);
  });

  it("not the page's while typing in a field", () => {
    expect(isPageKey(key({ tagName: "INPUT" } as unknown as EventTarget))).toBe(false);
    expect(isPageKey(key({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget))).toBe(false);
    expect(isPageKey(key({ tagName: "BUTTON" } as unknown as EventTarget))).toBe(true);
  });

  it("not the page's while a modal is open, the page's again once it closes", () => {
    const o = modalOpened();
    expect(isPageKey(key())).toBe(false);
    o.closed();
    expect(isPageKey(key())).toBe(true);
  });

  it("Escape goes to the top modal only, then to the one below", () => {
    const below = modalOpened();
    const top = modalOpened();
    expect(isTop(top.id)).toBe(true);
    expect(isTop(below.id)).toBe(false);
    top.closed();
    expect(isTop(below.id)).toBe(true);
    below.closed();
  });

  it("closing twice or out of order leaves the others in place", () => {
    const a = modalOpened();
    const b = modalOpened();
    a.closed();
    a.closed();
    expect(isTop(b.id)).toBe(true);
    b.closed();
    expect(isPageKey(key())).toBe(true);
  });
});
