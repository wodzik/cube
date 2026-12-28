import { describe, expect, it } from "bun:test";
import { type Answers, latestAnswers } from "./latestAnswers";

interface R {
  cfop: number;
  roux: string;
}
/** A job answered by hand. */
function job<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  let calls = 0;
  const promise = new Promise<T>((yes, no) => ((resolve = yes), (reject = no)));
  return { run: () => (calls++, promise), resolve, reject, calls: () => calls };
}
const settled = () => new Promise((r) => setTimeout(r, 0));
function store() {
  const seen: Answers<R>[] = [];
  return { answers: latestAnswers<R>({ cfop: null, roux: null }, (a) => seen.push(a)), seen };
}

describe("the latest question wins", () => {
  it("asked: busy with it, nothing known; answered: the answer, no longer busy", async () => {
    const { answers, seen } = store();
    const a = job<number>();
    expect(answers.ask("cfop", "q1", a.run, "CFOP")).toBe(true);
    expect(answers.now).toEqual({ results: { cfop: null, roux: null }, asked: { cfop: "q1" }, busy: ["cfop"], failed: { cfop: undefined } });
    a.resolve(38);
    await settled();
    expect(answers.now.results.cfop).toBe(38);
    expect(answers.now.busy).toEqual([]);
    // Each change is a new object, told once.
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(answers.now);
    expect(seen[0]).not.toBe(seen[1]);
  });

  it("the same question again: not asked again", async () => {
    const { answers, seen } = store();
    const a = job<number>();
    answers.ask("cfop", "q1", a.run, "CFOP");
    expect(answers.ask("cfop", "q1", a.run, "CFOP")).toBe(false);
    a.resolve(1);
    await settled();
    expect(answers.ask("cfop", "q1", a.run, "CFOP")).toBe(false);
    expect(a.calls()).toBe(1);
    expect(seen).toHaveLength(2);
  });

  it("a newer question: the older one's answer is dropped, whenever it comes", async () => {
    const { answers } = store();
    const old = job<number>();
    const fresh = job<number>();
    answers.ask("cfop", "q1", old.run, "CFOP");
    answers.ask("cfop", "q2", fresh.run, "CFOP");
    expect(answers.now.asked.cfop).toBe("q2");
    old.resolve(1);
    await settled();
    expect(answers.now.results.cfop).toBeNull();
    expect(answers.now.busy).toEqual(["cfop"]);
    fresh.resolve(2);
    await settled();
    expect(answers.now.results.cfop).toBe(2);
    // …and after the newer one's too.
    const late = job<number>();
    const last = job<number>();
    answers.ask("cfop", "q3", late.run, "CFOP");
    answers.ask("cfop", "q4", last.run, "CFOP");
    last.resolve(4);
    await settled();
    late.resolve(3);
    await settled();
    expect(answers.now.results.cfop).toBe(4);
    expect(answers.now.busy).toEqual([]);
  });

  it("a new question: what was known of the subject is gone at once — the others' stays", async () => {
    const { answers } = store();
    const a = job<number>();
    const r = job<string>();
    answers.ask("cfop", "q1", a.run, "CFOP");
    answers.ask("roux", "r1", r.run, "Roux");
    expect(answers.now.busy).toEqual(["cfop", "roux"]);
    a.resolve(1);
    r.resolve("blocks");
    await settled();
    answers.ask("cfop", "q2", job<number>().run, "CFOP");
    expect(answers.now.results).toEqual({ cfop: null, roux: "blocks" });
    expect(answers.now.busy).toEqual(["cfop"]);
  });

  it("failed: said why, no longer busy, still the question asked — and asking it again asks again", async () => {
    const { answers } = store();
    const a = job<number>();
    answers.ask("cfop", "q1", a.run, "CFOP");
    a.reject(new Error("no tables"));
    await settled();
    expect(answers.now).toEqual({ results: { cfop: null, roux: null }, asked: { cfop: "q1" }, busy: [], failed: { cfop: "CFOP: no tables" } });
    const again = job<number>();
    expect(answers.ask("cfop", "q1", again.run, "CFOP")).toBe(true);
    expect(answers.now.failed.cfop).toBeUndefined();
    again.resolve(5);
    await settled();
    expect(answers.now.results.cfop).toBe(5);
  });

  it("one subject done or failed while another is out: the other is still busy, and what is known of it stays", async () => {
    const { answers } = store();
    const a = job<number>();
    const r = job<string>();
    answers.ask("cfop", "q", a.run, "CFOP");
    answers.ask("roux", "q", r.run, "Roux");
    a.resolve(1);
    await settled();
    expect(answers.now.busy).toEqual(["roux"]);
    expect(answers.now.results).toEqual({ cfop: 1, roux: null });
    const again = job<number>();
    answers.ask("cfop", "q2", again.run, "CFOP");
    r.reject(new Error("no"));
    await settled();
    expect(answers.now.busy).toEqual(["cfop"]);
    expect(answers.now.failed.roux).toBe("Roux: no");
    again.resolve(2);
    await settled();
    const fails = job<string>();
    answers.ask("roux", "q", fails.run, "Roux");
    fails.reject(new Error("again"));
    await settled();
    expect(answers.now.results).toEqual({ cfop: 2, roux: null });
    expect(answers.now.busy).toEqual([]);
  });

  it("an older answer is dropped though another subject is still asked the same words", async () => {
    const { answers } = store();
    const old = job<number>();
    answers.ask("cfop", "q", old.run, "CFOP");
    answers.ask("roux", "q", job<string>().run, "Roux");
    answers.ask("cfop", "q2", job<number>().run, "CFOP");
    old.resolve(1);
    await settled();
    expect(answers.now.results.cfop).toBeNull();
    expect(answers.now.busy).toEqual(["roux", "cfop"]);
  });

  it("an older question failing says nothing; what fails needn't be an Error", async () => {
    const { answers } = store();
    const old = job<number>();
    const fresh = job<number>();
    answers.ask("cfop", "q1", old.run, "CFOP");
    answers.ask("cfop", "q2", fresh.run, "CFOP");
    old.reject(new Error("stopped"));
    await settled();
    expect(answers.now.failed.cfop).toBeUndefined();
    expect(answers.now.busy).toEqual(["cfop"]);
    fresh.reject("gone");
    await settled();
    expect(answers.now.failed.cfop).toBe("CFOP: gone");
  });
});
