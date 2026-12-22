/**
 * The gyroscope — the 3D cube turns as you hold the smart cube (cubes that
 * have one: most GAN, MoYu AI…). App-wide on / off (Settings), and a cube can
 * have its own (My cubes). "Reset gyro" = the cube as held now is the cube as
 * shown (SmartCubeSession.calibrate).
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { GYRO_SMOOTHING_MS } from "@wodzik/cubecore/render";
import { listCubes, onCubesChange, updateCube } from "../services/cubeRegistry";
import { useSmartCubeConnection } from "./useSmartCube";
import { resetToShown } from "../services/gyroOrientation";

const KEY = "nact_gyro";
const EVENT = "nact-gyro";

/** Gyro smoothing (GLOSSARY): how fast the shown cube catches up with the gyro — a time constant, ms. */
export const GYRO_SMOOTHING_LEVELS = [
  { id: "off", label: "Off", ms: 0 },
  { id: "light", label: "Light", ms: 40 },
  { id: "normal", label: "Normal", ms: GYRO_SMOOTHING_MS },
  { id: "strong", label: "Strong", ms: 150 },
] as const;
export type GyroSmoothing = (typeof GYRO_SMOOTHING_LEVELS)[number]["id"];
const SMOOTHING_KEY = "nact_gyro_smoothing";
const SMOOTHING_EVENT = "nact-gyro-smoothing";

export function readGyroSmoothing(): GyroSmoothing {
  try {
    const v = localStorage.getItem(SMOOTHING_KEY);
    return GYRO_SMOOTHING_LEVELS.some((l) => l.id === v) ? (v as GyroSmoothing) : "normal";
  } catch {
    return "normal";
  }
}

/** The time constant (ms) the 3D cube eases towards the gyro with. */
export const gyroSmoothingMs = (level: GyroSmoothing = readGyroSmoothing()) => GYRO_SMOOTHING_LEVELS.find((l) => l.id === level)!.ms;

export function setGyroSmoothing(level: GyroSmoothing): void {
  try {
    localStorage.setItem(SMOOTHING_KEY, level);
  } catch {
    // not kept
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SMOOTHING_EVENT));
}

const onSmoothing = (cb: () => void) => {
  window.addEventListener(SMOOTHING_EVENT, cb);
  return () => window.removeEventListener(SMOOTHING_EVENT, cb);
};

export function useGyroSmoothing(): [GyroSmoothing, (level: GyroSmoothing) => void] {
  return [useSyncExternalStore(onSmoothing, readGyroSmoothing), setGyroSmoothing];
}

const readApp = () => {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
};

export interface Gyro {
  /** Follow the gyro now (the connected cube's setting, else the app's). */
  gyro: boolean;
  /** The connected cube has a gyroscope. */
  supported: boolean;
  appGyro: boolean;
  setAppGyro: (on: boolean) => void;
  /** The connected cube's own setting, if it has one. */
  cubeGyro: boolean | null;
  /** On / off for whichever setting is in force. */
  toggleGyro: () => void;
  /** "Held as shown": the cube as held now is the cube as drawn. */
  resetGyro: () => void;
}

export function useGyro(): Gyro {
  const conn = useSmartCubeConnection();
  const cubeId = conn?.cubeId ?? null;
  const session = conn?.session ?? null;
  const [appGyro, setApp] = useState(readApp);
  const [cubesVersion, setCubesVersion] = useState(0);
  useEffect(() => {
    const sync = () => setApp(readApp());
    window.addEventListener(EVENT, sync);
    const off = onCubesChange(() => setCubesVersion((n) => n + 1));
    return () => {
      window.removeEventListener(EVENT, sync);
      off();
    };
  }, []);
  const cubeGyro = useMemo(
    () => (cubeId ? (listCubes().find((c) => c.id === cubeId)?.gyro ?? null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cubeId, cubesVersion]
  );
  const setAppGyro = useCallback((on: boolean) => {
    try {
      localStorage.setItem(KEY, String(on));
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const gyro = cubeGyro ?? appGyro;
  const toggleGyro = useCallback(() => {
    if (cubeGyro !== null && cubeId) updateCube(cubeId, { gyro: !gyro });
    else setAppGyro(!gyro);
  }, [cubeGyro, cubeId, gyro, setAppGyro]);
  const resetGyro = useCallback(() => {
    if (session) resetToShown(session);
  }, [session]);
  const supported = !!session?.info.capabilities.gyroscope;
  return { gyro, supported, appGyro, setAppGyro, cubeGyro, toggleGyro, resetGyro };
}
