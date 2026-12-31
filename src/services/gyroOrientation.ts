/**
 * The smart cube's gyro, the app's side — the work is cubecore's
 * (SmartCubeSession: calibration "as shown", drift, other brands' axes;
 * GripRecorder: grips and rotations by stream position):
 *
 * - Calibration: the first gyro view a session is shown in calibrates it
 *   ("held as shown", that view's orientation); "Reset gyro" = held as the
 *   view on screen now shows it. Later views keep the calibration — the
 *   orientation is absolute (identity = white top, green front).
 * - Axes: a cube whose brand reports its gyro unlike GAN keeps its own
 *   correction (My cubes / Debug → Gyroscope), applied on connecting.
 * - One GripRecorder per session: the rotations of a solve (SolvePage), the
 *   live grip (Debug).
 */

import { DEFAULT_AXES_SPEC, GripRecorder, IDENTITY, IDENTITY_GRIP, type Quat, type SmartCubeSession, rotationBetween } from "@wodzik/cubecore/bluetooth";
import type { OrientationSample } from "@wodzik/cubecore/timeline";

const calibrated = new WeakSet<SmartCubeSession>();
const calibrations = new EventTarget();
/** Told of every calibration on purpose (a first view, "Reset gyro"): readings from before are of another reference. Returns the undo. */
export function onCalibrated(tell: () => void): () => void {
  calibrations.addEventListener("calibrated", tell);
  return () => calibrations.removeEventListener("calibrated", tell);
}
const recorders = new WeakMap<SmartCubeSession, GripRecorder>();

/** The session's grips (followed from the first call on — call it on connecting). */
export function gripRecorder(session: SmartCubeSession): GripRecorder {
  let r = recorders.get(session);
  if (!r) {
    r = new GripRecorder(session);
    recorders.set(session, r);
  }
  return r;
}

/** Fewer scramble moves than this say nothing about how it's held through one. */
const SCRAMBLE_MOVES = 5;
/** The grip most of the session's moves `from`…`to` (numbers; `to` not included) were made in, as a rotation from white top / green front; null: not known. Moves before the last recalibration say nothing. */
export function mostGrip(recorder: GripRecorder, from: number, to: number): string | null {
  // The first reading (again after a reset) has no rotation: grips before it are from another reference.
  // (Dropped from a long history: all that's kept came after it.)
  const since = (recorder.history.filter((e) => e.rotation === "").at(-1) ?? recorder.history[0])?.after ?? Infinity;
  const counts = new Map<string, number>();
  let n = 0;
  for (let i = Math.max(from, since); i < to; i++) {
    const grip = recorder.gripBefore(i);
    if (!grip) continue;
    const rotation = rotationBetween(IDENTITY_GRIP, grip);
    counts.set(rotation, (counts.get(rotation) ?? 0) + 1);
    n++;
  }
  return n < SCRAMBLE_MOVES ? null : [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

/** This cube's axis correction ("x,y,z" = as GAN). */
export function applyAxes(session: SmartCubeSession, spec: string | undefined): void {
  session.setAxes(spec || DEFAULT_AXES_SPEC);
}

/** "The cube is held as `shown` now" (a view's orientation; identity = white top, green front). */
export function calibrateAs(session: SmartCubeSession, shown: Quat = IDENTITY): void {
  session.calibrate(shown);
  calibrated.add(session);
  recorders.get(session)?.reset();
  calibrations.dispatchEvent(new Event("calibrated"));
}

/** Calibrated on purpose on this connection (else the first reading counts as held white top, green front). */
export const isCalibrated = (session: SmartCubeSession) => calibrated.has(session);

let shownView: Quat = IDENTITY;
/** The gyro view on screen shows the cube in `shown` ("Reset gyro" = held like that); returns the undo. */
export function setShownView(shown: Quat): () => void {
  shownView = shown;
  return () => {
    if (shownView === shown) shownView = IDENTITY;
  };
}
/** "Reset gyro": held as the view on screen shows it now. */
export const resetToShown = (session: SmartCubeSession) => calibrateAs(session, shownView);

// ─── Gyro track (GLOSSARY): the cube as held through a solve, for its replay ───

/** How long before the timer starts the track begins (the pick-up, the first move's lead-in). */
export const TRACK_LEAD_MS = 500;
/** Longest track kept (a solve longer than this keeps its first part). */
const TRACK_MAX_SAMPLES = 20 * 60 * 30;

/**
 * Every orientation the session reports, timed by arrival (performance.now(), the moves' clock).
 * Idle, only the last TRACK_LEAD_MS are kept; while `recording`, all of them.
 */
export class GyroTrackRecorder {
  private samples: { at: number; q: Quat }[] = [];
  recording = false;
  private readonly off: () => void;

  constructor(session: SmartCubeSession) {
    this.off = session.on("orientation", (q) => this.add(performance.now(), q));
  }

  add(at: number, q: Quat): void {
    if (this.samples.length < TRACK_MAX_SAMPLES) this.samples.push({ at, q: { x: q.x, y: q.y, z: q.z, w: q.w } });
    if (!this.recording) {
      const keepFrom = at - TRACK_LEAD_MS;
      let drop = 0;
      while (drop < this.samples.length && this.samples[drop].at < keepFrom) drop++;
      if (drop) this.samples.splice(0, drop);
    }
  }

  /** The track of a solve timed `startTime`–`endTime` (ms since the start; from TRACK_LEAD_MS before). */
  track(startTime: number, endTime: number): OrientationSample[] {
    return this.samples.filter((s) => s.at >= startTime - TRACK_LEAD_MS && s.at <= endTime).map((s) => ({ t: s.at - startTime, q: s.q }));
  }

  dispose(): void {
    this.off();
  }
}

const trackRecorders = new WeakMap<SmartCubeSession, GyroTrackRecorder>();
/** The session's track recorder (follows from the first call on). */
export function gyroTrackRecorder(session: SmartCubeSession): GyroTrackRecorder {
  let r = trackRecorders.get(session);
  if (!r) {
    r = new GyroTrackRecorder(session);
    trackRecorders.set(session, r);
  }
  return r;
}
