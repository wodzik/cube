/**
 * Replay with the gyro track (GLOSSARY) — the cube turning as it was held —
 * or without (rotations as x / y / z steps, as before). One choice for every
 * replay, kept in this browser; on by default.
 */

import { useCallback, useEffect, useState } from "react";

const KEY = "nact_replay_gyro";
const EVENT = "nact-replay-gyro";

const read = () => {
  try {
    return localStorage.getItem(KEY) !== "false";
  } catch {
    return true;
  }
};

export function useReplayGyro(): [boolean, () => void] {
  const [on, setOn] = useState(read);
  useEffect(() => {
    const sync = () => setOn(read());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(KEY, String(!read()));
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [on, toggle];
}
