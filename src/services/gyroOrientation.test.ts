import { describe, expect, it } from "bun:test";
import { GyroTrackRecorder, TRACK_LEAD_MS } from "./gyroOrientation";
import type { SmartCubeSession } from "@wodzik/cubecore/bluetooth";

const fakeSession = { on: () => () => undefined } as unknown as SmartCubeSession;
const q = (y: number) => ({ x: 0, y, z: 0, w: 1 });

describe("GyroTrackRecorder", () => {
  it("idle: keeps only the lead-in; recording: everything; a track is timed from the start", () => {
    const r = new GyroTrackRecorder(fakeSession);
    for (let at = 0; at <= 2000; at += 100) r.add(at, q(at));
    // Idle: only the last TRACK_LEAD_MS.
    expect(r.track(2000, 2000).map((s) => s.t)).toEqual([-500, -400, -300, -200, -100, 0]);
    r.recording = true;
    for (let at = 2100; at <= 3000; at += 100) r.add(at, q(at));
    const track = r.track(2000, 2900);
    expect(track[0].t).toBe(-TRACK_LEAD_MS);
    expect(track.at(-1)!.t).toBe(900);
    r.recording = false;
    r.add(3100, q(0));
    expect(r.track(0, 1e9).every((s) => s.t >= 3100 - TRACK_LEAD_MS)).toBe(true);
  });
});
