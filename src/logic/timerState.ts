/**
 * What the big timer shows, from the attempt's phase — one mapping for every
 * page (TimerDisplay colours each state).
 */

import type { Phase } from "../types/session";

export type TimerState = "idle" | "ready" | "holding" | "armed" | "inspecting" | "solving" | "solved" | "dnf";

export interface TimerStateOptions {
  /** A hold-to-start press (spacebar, the BT timer) while the attempt is ready to start. */
  press?: "idle" | "holding" | "armed";
  /** The last result is still shown (the next attempt already armed): solved. */
  heldResult?: boolean;
  /** Show "ready" (green) when scrambled and waiting — Solve mode, where the next move or press starts it. */
  showReady?: boolean;
}

export function timerStateOf(phase: Phase, { press = "idle", heldResult = false, showReady = false }: TimerStateOptions = {}): TimerState {
  if (heldResult) return "solved";
  if (phase === "active") return "solving";
  if (phase === "done") return "solved";
  if (phase === "inspecting") return "inspecting";
  if (phase === "ready" && press !== "idle") return press;
  if (phase === "ready" && showReady) return "ready";
  return "idle";
}
