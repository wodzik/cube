import { afterAll, beforeAll, describe, expect, it } from "bun:test";

/** A browser's history, as far as the stack uses it: entries with a state, and go() arriving later with a popstate. */
function fakeBrowser() {
  const entries: unknown[] = [null];
  let at = 0;
  let listener: (() => void) | null = null;
  const pending: number[] = [];
  const history = {
    get state() {
      return entries[at];
    },
    get length() {
      return entries.length;
    },
    pushState(state: unknown) {
      entries.splice(at + 1, Infinity, state);
      at++;
    },
    go(by: number) {
      pending.push(by);
    },
    back() {
      pending.push(-1);
    },
  };
  /** What was asked of history arrives. */
  const arrive = () => {
    while (pending.length) {
      at = Math.max(0, Math.min(entries.length - 1, at + pending.shift()!));
      listener?.();
    }
  };
  const window = { addEventListener: (_: string, fn: () => void) => (listener = fn) };
  return { history, window, arrive, at: () => at };
}

const tick = () => new Promise<void>((done) => queueMicrotask(done));

describe("what the phone's Back closes", () => {
  const browser = fakeBrowser();
  let backLayer: typeof import("./backStack").backLayer;
  /** After what opened or closed has reached history, and history has answered. */
  const settle = async () => {
    await tick();
    browser.arrive();
    await tick();
    browser.arrive();
  };
  // The tests share one process: the next file must find the globals as they were (none, without a DOM).
  const before = { window: (globalThis as { window?: unknown }).window, history: (globalThis as { history?: unknown }).history };
  beforeAll(async () => {
    Object.assign(globalThis, { window: browser.window, history: browser.history });
    ({ backLayer } = await import("./backStack"));
  });
  afterAll(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete (globalThis as Record<string, unknown>)[name];
      else (globalThis as Record<string, unknown>)[name] = value;
    }
  });

  it("gives a layer an entry, and Back closes the top one only", async () => {
    const closed: string[] = [];
    const gone = [backLayer(() => closed.push("window")), backLayer(() => closed.push("menu"))];
    await settle();
    expect(browser.at()).toBe(2);
    browser.history.back();
    await settle();
    gone[1](); // (as its window, closed, unmounts)
    expect(closed).toEqual(["menu"]);
    browser.history.back();
    await settle();
    gone[0]();
    expect([closed, browser.at()]).toEqual([["menu", "window"], 0]);
  });

  it("takes the entry of a layer closed another way, without closing anything", async () => {
    const closed: string[] = [];
    const gone = backLayer(() => closed.push("window"));
    await settle();
    expect(browser.at()).toBe(1);
    gone();
    await settle();
    expect([closed, browser.at()]).toEqual([[], 0]);
  });

  it("moves nothing when one closes as another opens, and keeps the new one open", async () => {
    const closed: string[] = [];
    const gone = backLayer(() => closed.push("first"));
    await settle();
    gone();
    const second = backLayer(() => closed.push("second"));
    await settle();
    expect([closed, browser.at()]).toEqual([[], 1]);
    browser.history.back();
    await settle();
    second();
    expect(closed).toEqual(["second"]);
  });

  it("a window that answers Back by closing something in it is a layer again", async () => {
    const closed: string[] = [];
    const gone = backLayer(() => closed.push("a form in the window"));
    await settle();
    browser.history.back();
    await settle();
    expect([closed, browser.at()]).toEqual([["a form in the window"], 0]);
    await new Promise((done) => setTimeout(done, 300));
    await settle();
    expect(browser.at()).toBe(1);
    browser.history.back();
    await settle();
    expect(closed).toHaveLength(2);
    gone();
    await new Promise((done) => setTimeout(done, 300));
    await settle();
    expect(browser.at()).toBe(0);
  });

  it("a layer opened while history is on its way back is still there when it arrives", async () => {
    const closed: string[] = [];
    const gone = backLayer(() => closed.push("first"));
    await settle();
    gone();
    await tick(); // go(-1) asked, not arrived
    const second = backLayer(() => closed.push("second"));
    await settle();
    expect([closed, browser.at()]).toEqual([[], 1]);
    browser.history.back();
    await settle();
    second();
    expect([closed, browser.at()]).toEqual([["second"], 0]);
  });
});
