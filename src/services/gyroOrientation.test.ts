import { describe, expect, it } from "bun:test";
import { type GripRecorder, IDENTITY_GRIP, type SmartCubeSession, rotateGrip } from "@wodzik/cubecore/bluetooth";
import { GyroTrackRecorder, TRACK_LEAD_MS, mostGrip } from "./gyroOrientation";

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

describe("mostGrip", () => {
  const recorder = (events: [after: number, turn: string, rotation: string][]) => {
    const history = events.map(([after, turn, rotation]) => ({ after, time: 0, grip: rotateGrip(IDENTITY_GRIP, turn), rotation }));
    return { history, gripBefore: (n: number) => history.filter((e) => e.after <= n).at(-1)?.grip ?? null } as unknown as GripRecorder;
  };

  it("the grip most of the moves were made in", () => {
    const r = recorder([[0, "y", ""], [12, "y2", "y"], [16, "y", "y'"]]);
    expect(mostGrip(r, 2, 22)).toBe("y");
    expect(mostGrip(r, 12, 17)).toBe("y2");
    // A long session: the first reading is no longer kept.
    expect(mostGrip(recorder([[100, "y2", "y"], [112, "y", "y'"]]), 100, 120)).toBe("y2");
  });

  it("not known: too few moves, or a recalibration after them", () => {
    expect(mostGrip(recorder([[0, "y", ""]]), 0, 4)).toBeNull();
    expect(mostGrip(recorder([]), 0, 20)).toBeNull();
    expect(mostGrip(recorder([[0, "y", ""], [20, "y2", ""]]), 0, 20)).toBeNull();
    expect(mostGrip(recorder([[0, "y", ""], [10, "y2", ""]]), 0, 20)).toBe("y2");
  });
});
