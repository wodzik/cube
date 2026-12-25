/**
 * The hand the user turns with (GLOSSARY: Turning hand) — Settings →
 * Algorithms. Changes what an algorithm costs to turn and so the order
 * algorithms are offered in; never the algorithms themselves.
 */

import { useEffect, useState } from "react";
import type { TurningHand } from "../logic/algCost";

const KEY = "nact_turning_hand";
const EVENT = "nact-turning-hand";

export function readTurningHand(): TurningHand {
  try {
    return localStorage.getItem(KEY) === "left" ? "left" : "right";
  } catch {
    return "right";
  }
}

export function setTurningHand(hand: TurningHand): void {
  try {
    localStorage.setItem(KEY, hand);
  } catch {
    // not kept
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useTurningHand(): TurningHand {
  const [hand, setHand] = useState(readTurningHand);
  useEffect(() => {
    const sync = () => setHand(readTurningHand());
    window.addEventListener(EVENT, sync);
    // Another tab's change, or a backup read in.
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return hand;
}
