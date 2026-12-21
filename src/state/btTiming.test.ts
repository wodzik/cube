/**
 * A long solve on a Bluetooth cube while the tab was in the background (phone screen locked, app
 * switched): the browser holds the cube's notifications and delivers them in one burst when the
 * tab comes back. A cube without its own clock (GAN gen1, MoYu, QiYi, Giiker) gives only arrival
 * times, so such a solve's time — the span of its move times — collapses to the burst (a 90 s
 * solve saved as 0.15 s; reported: 1.926 s / 220 moves). It can't be recovered: the attempt must
 * be recognised as untimed. Cubes with a clock map their own times (cubecore's ClockSync).
 */
import { describe, expect, it } from "bun:test";
import { SmartCubeSession, type CubeConnection } from "@wodzik/cubecore/bluetooth";
import { cubeTimesTrusted } from "../logic/cubeTimesTrusted";

type Ev = Parameters<Parameters<CubeConnection["events$"]["subscribe"]>[0]>[0];

/** A cube session fed by hand: each move with when it happened and when it reached the page. */
function fakeCube(cubeClock: boolean) {
  let next: ((e: Ev) => void) | null = null;
  const conn: CubeConnection = {
    deviceName: "Test cube",
    deviceMAC: "00",
    protocol: { id: "test", name: "test" },
    capabilities: { gyroscope: false, battery: false, facelets: false, hardware: false, reset: false },
    events$: { subscribe: (n) => ((next = n), { unsubscribe: () => (next = null) }) },
    sendCommand: async () => {},
    disconnect: async () => {},
  };
  const session = new SmartCubeSession(conn);
  const times: number[] = [];
  session.on("move", (e) => times.push(e.time));
  const move = (m: string, happened: number, arrived: number) =>
    next!({ type: "MOVE", timestamp: arrived, localTimestamp: arrived, cubeTimestamp: cubeClock ? happened + 5_000_000 : null, move: m, face: 0, direction: 0 } as Ev);
  return { move, times };
}

const MOVES = ["R", "U", "R'", "U'"];

/**
 * A 90 s solve of `moves` moves from 30 s on. With `hidden` [from, to] (s, page clock), the moves
 * made while hidden reach the page in a burst (1 ms apart) when it's visible again.
 * Returns the move times as the app gets them.
 */
function solve(cubeClock: boolean, hidden: [number, number] | null, moves = 150, burstGapMs = 1) {
  const cube = fakeCube(cubeClock);
  let burst = 0;
  for (let i = 0; i <= moves; i++) {
    const happened = 30_000 + (i / moves) * 90_000;
    const inHidden = hidden && happened >= hidden[0] * 1000 && happened < hidden[1] * 1000;
    cube.move(MOVES[i % 4], happened, inHidden ? hidden[1] * 1000 + burstGapMs * burst++ : happened + 30);
  }
  return { times: cube.times };
}

const hiddenFor = (h: [number, number] | null) => (h ? [{ from: h[0] * 1000, to: h[1] * 1000 }] : []);

describe("a BT solve made while the app was suspended in the background", () => {
  it("in the foreground: timed, and trusted", () => {
    const { times } = solve(false, null);
    expect(times[times.length - 1] - times[0]).toBeCloseTo(90_000, -2);
    expect(cubeTimesTrusted(times, [])).toBe(true);
  });

  it("a clockless cube, the screen locked before the first move — the whole solve in one burst: not trusted", () => {
    const { times } = solve(false, [20, 125]);
    expect(times[times.length - 1] - times[0]).toBeLessThan(1_000); // the reported symptom
    expect(cubeTimesTrusted(times, hiddenFor([20, 125]))).toBe(false);
  });

  it("a clockless cube, the screen locked mid-solve: not trusted", () => {
    const { times } = solve(false, [60, 125]);
    expect(cubeTimesTrusted(times, hiddenFor([60, 125]))).toBe(false);
  });

  it("the burst handled before the page heard it's visible again (interval still open): not trusted", () => {
    const { times } = solve(false, [60, 125]);
    expect(cubeTimesTrusted(times, [{ from: 60_000, to: null }])).toBe(false);
  });

  it("the burst timed a little before the page heard it's visible again: not trusted", () => {
    const { times } = solve(false, [60, 125]);
    expect(cubeTimesTrusted(times, hiddenFor([60, 125.05]))).toBe(false);
  });

  it("a slow phone, the burst handled ~12 ms a move (each one rendered): not trusted", () => {
    const { times } = solve(false, [60, 125], 150, 12);
    expect(cubeTimesTrusted(times, hiddenFor([60, 125]))).toBe(false);
  });

  it("a fast trigger right after coming back (4 moves at 15 TPS): trusted", () => {
    const times = [0, 66, 133, 200, 700, 1200].map((t) => 125_000 + t);
    expect(cubeTimesTrusted(times, hiddenFor([60, 125]))).toBe(true);
  });

  it("move times a little out of order (a clock resync) aren't a burst", () => {
    const times = [125_000, 125_200, 125_150, 125_400, 125_600, 125_800];
    expect(cubeTimesTrusted(times, [{ from: 60_000, to: null }])).toBe(true);
    expect(cubeTimesTrusted(times, hiddenFor([60, 125]))).toBe(true);
  });

  it("a hidden desktop tab: moves packed close together early in the solve aren't a burst at its end", () => {
    const times = [10_000, 10_005, 10_010, 10_015, ...Array.from({ length: 50 }, (_, i) => 11_000 + 400 * i)];
    expect(cubeTimesTrusted(times, [{ from: 5_000, to: null }])).toBe(true);
  });

  it("a desktop tab in the background, solved before it's shown again (interval open): trusted", () => {
    const { times } = solve(false, null);
    expect(cubeTimesTrusted(times, [{ from: 60_000, to: null }])).toBe(true);
  });

  it("a desktop tab in the background (moves delivered as they come): trusted", () => {
    const { times } = solve(false, null);
    expect(cubeTimesTrusted(times, hiddenFor([60, 62]))).toBe(true);
  });

  it("hidden and back before the solve started: trusted", () => {
    const { times } = solve(false, null);
    expect(cubeTimesTrusted(times, hiddenFor([5, 20]))).toBe(true);
  });

  it("a cube with its own clock maps a burst back to when the moves happened: trusted", () => {
    const { times } = solve(true, [100, 125]);
    expect(times[times.length - 1] - times[0]).toBeCloseTo(90_000, -2);
    expect(cubeTimesTrusted(times, hiddenFor([100, 125]))).toBe(true);
  });

  it("a cube with its own clock, a burst of over 64 moves: timed right (cubecore ≥ 0.1.14), or else not trusted — never a wrong time saved", () => {
    const { times } = solve(true, [60, 125]);
    const right = Math.abs(times[times.length - 1] - times[0] - 90_000) < 50;
    expect(right || !cubeTimesTrusted(times, hiddenFor([60, 125]))).toBe(true);
  });
});
