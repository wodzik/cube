import { describe, expect, it } from "bun:test";
import { keptClient, workerFailed } from "./workerRestart";

/** A client whose calls the test settles itself. */
function clients() {
  const made: { ask: (q: string) => Promise<string>; name: string; fail: (message: string) => void; answer: (a: string) => void }[] = [];
  const start = () => {
    let settle: { resolve: (a: string) => void; reject: (e: Error) => void } | null = null;
    const c = {
      name: `client ${made.length + 1}`,
      ask: (_q: string) => new Promise<string>((resolve, reject) => (settle = { resolve, reject })),
      fail: (message: string) => settle!.reject(new Error(message)),
      answer: (a: string) => settle!.resolve(a),
    };
    made.push(c);
    return c;
  };
  return { made, start };
}
const outcome = (p: Promise<unknown>) => p.then((v) => `answered ${String(v)}`, (e: Error) => e.message);

describe("a worker's client kept for the app", () => {
  it("is one client, started at the first call for it", async () => {
    const { made, start } = clients();
    const kept = keptClient(start);
    expect(made.length).toBe(0);
    expect(kept.current()).toBeNull();
    const first = kept.get();
    expect(kept.get()).toBe(first);
    expect(made.length).toBe(1);
    expect(first.name).toBe("client 1");
    const asked = outcome(first.ask("?"));
    made[0]!.answer("yes");
    expect(await asked).toBe("answered yes");
    expect(kept.get()).toBe(first);
  });

  it("starts another once its worker failed — what was asked of the broken one stays refused", async () => {
    const { made, start } = clients();
    const kept = keptClient(start);
    const asked = outcome(kept.get().ask("?"));
    made[0]!.fail("Solver worker failed: script not loaded");
    expect(await asked).toBe("Solver worker failed: script not loaded");
    expect(kept.current()).toBeNull();
    expect(kept.get().name).toBe("client 2");
    expect(made.length).toBe(2);
  });

  it("keeps it through a request's own error, and through being stopped on purpose", async () => {
    const { made, start } = clients();
    const kept = keptClient(start);
    const first = kept.get();
    for (const message of ["No solution within 20 moves", "Solver worker terminated", "Analyzer worker terminated"]) {
      const asked = outcome(first.ask("?"));
      made[0]!.fail(message);
      expect(await asked).toBe(message);
      expect(kept.get()).toBe(first);
    }
    expect(made.length).toBe(1);
  });

  it("a late refusal from an old client doesn't let go of the new one", async () => {
    const { made, start } = clients();
    const kept = keptClient(start);
    const old = kept.get();
    const late = outcome(old.ask("?"));
    kept.drop();
    const now = kept.get();
    expect(now).not.toBe(old);
    made[0]!.fail("Analyzer worker failed");
    await late;
    expect(kept.get()).toBe(now);
  });

  it("tells a failed worker by cubecore's words", () => {
    expect(workerFailed(new Error("Solver worker failed"))).toBe(true);
    expect(workerFailed(new Error("Analyzer worker failed: an answer that can't be read"))).toBe(true);
    expect(workerFailed(new Error("Solver worker terminated"))).toBe(false);
    expect(workerFailed("Solver worker failed")).toBe(false);
  });
});
