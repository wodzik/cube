/** The animation at the end of a solve: on / off, kept in this browser. */

import { useState } from "react";

const KEY = "nact_solve_animation";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

/** Read as a solve ends: the setting may have changed meanwhile (Settings opens over the page). */
export const solveAnimationOn = (): boolean => read() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useSolveAnimation(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(read);
  return [
    on,
    (next) => {
      setOn(next);
      try {
        localStorage.setItem(KEY, next ? "on" : "off");
      } catch {
        // not kept
      }
    },
  ];
}
