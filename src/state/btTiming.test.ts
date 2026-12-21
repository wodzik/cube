/**
 * A long solve on a Bluetooth cube while the tab was in the background (phone screen locked, app
 * switched): the browser holds the cube's notifications and delivers them in one burst when the
 * tab comes back. A cube without its own clock (GAN gen1, MoYu, QiYi, Giiker) gives only arrival
 * times, so such a solve's time — the span of its move times — collapses to the burst (a 90 s
 * solve saved as 0.15 s; reported: 1.926 s / 220 moves). It can't be recovered: the attempt must
 * be recognised as untimed. (Cubes with a clock map their own times — cubecore's ClockSync.)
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
 * Returns the solve's start and end as the app times them (first and last move time).
 */
function solve(cubeClock: boolean, hidden: [number, number] | null, moves = 150) {
  const cube = fakeCube(cubeClock);
  let burst = 0;
  for (let i = 0; i <= moves; i++) {
    const happened = 30_000 + (i / moves) * 90_000;
    const inHidden = hidden && happened >= hidden[0] * 1000 && happened < hidden[1] * 1000;
    cube.move(MOVES[i % 4], happened, inHidden ? hidden[1] * 1000 + burst++ : happened + 30);
  }
  return { start: cube.times[0], end: cube.times[cube.times.length - 1] };
}

describe("a BT solve timed by a cube without a clock", () => {
  it("in the foreground: timed, and trusted", () => {
    const { start, end } = solve(false, null);
    expect(end - start).toBeCloseTo(90_000, -2);
    expect(cubeTimesTrusted({ start, end, hidden: [], cubeClock: false })).toBe(true);
  });

  it("the screen locked before the first move, the whole solve in one burst: not trusted", () => {
    const hidden: [number, number] = [20, 125];
    const { start, end } = solve(false, hidden);
    expect(end - start).toBeLessThan(1_000); // the reported symptom: a long solve timed as a fraction of a second
    expect(cubeTimesTrusted({ start, end, hidden: [{ from: 20_000, to: 125_000 }], cubeClock: false })).toBe(false);
  });

  it("the screen locked mid-solve: not trusted", () => {
    const { start, end } = solve(false, [60, 125]);
    expect(cubeTimesTrusted({ start, end, hidden: [{ from: 60_000, to: 125_000 }], cubeClock: false })).toBe(false);
  });

  it("hidden and back before the solve started: trusted", () => {
    const { start, end } = solve(false, null);
    expect(cubeTimesTrusted({ start, end, hidden: [{ from: 5_000, to: 20_000 }], cubeClock: false })).toBe(true);
  });

  it("still hidden when the solve ended (not visible again yet): not trusted", () => {
    expect(cubeTimesTrusted({ start: 30_000, end: 120_000, hidden: [{ from: 60_000, to: null }], cubeClock: false })).toBe(false);
  });

  it("a cube with its own clock: its times are its own — trusted", () => {
    expect(cubeTimesTrusted({ start: 30_000, end: 120_000, hidden: [{ from: 60_000, to: 125_000 }], cubeClock: true })).toBe(true);
  });
});
