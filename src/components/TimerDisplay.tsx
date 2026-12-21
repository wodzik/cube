/**
 * The big timer. Takes the attempt's TimerTime — a fixed time, or a clock running since a
 * timestamp — and ticks a running clock itself, every frame, so only this number re-renders
 * during a solve (not the page around it).
 */

import { useEffect, useState } from "react";
import { formatTimeMs } from "../logic/statistics";
import type { TimerState, TimerTime } from "../logic/timerState";

interface TimerDisplayProps {
  time: TimerTime;
  state: TimerState;
  className?: string;
  /** Show `moveCount` instead of the time — see StoredSession.moveCountOnly. */
  moveCountOnly?: boolean;
  moveCount?: number;
}

const STATE_CLASSES: Record<TimerState, string> = {
  idle: "text-gray-300",
  // Scrambled and waiting for the first move — go.
  ready: "text-emerald-400",
  // Hold-to-start feedback (spacebar/BT timer) — red while held but not yet
  // past the minimum hold duration, green once armed (release now to go).
  holding: "text-red-400 timer-glow-holding",
  armed: "text-emerald-400 timer-glow-armed",
  inspecting: "text-amber-400 timer-glow-inspecting",
  solving: "text-white timer-glow-running",
  solved: "text-emerald-400 timer-glow-solved",
  dnf: "text-gray-600 line-through",
};

/** The milliseconds to show: the fixed time, or a running clock's, updated every frame. */
function useTimeMs(time: TimerTime): number {
  const since = "since" in time ? time.since : null;
  const [elapsed, setElapsed] = useState(() => (since === null ? 0 : performance.now() - since));
  useEffect(() => {
    if (since === null) return;
    let raf = 0;
    const tick = () => {
      setElapsed(performance.now() - since);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [since]);
  return "ms" in time ? time.ms : elapsed;
}

export function TimerDisplay({ time, state, className = "", moveCountOnly = false, moveCount = 0 }: TimerDisplayProps) {
  // Counting moves: no clock to tick.
  const timeMs = useTimeMs(moveCountOnly ? { ms: 0 } : time);
  return (
    // At least "10.000" wide (6 fixed-width digits/points): crossing 10 s doesn't widen it and push the controls beside it.
    <div className={`font-mono tabular-nums select-none tracking-tight min-w-[6ch] text-center ${STATE_CLASSES[state]} ${className}`}>
      {state === "dnf" ? (
        <span className="text-gray-600">DNF</span>
      ) : moveCountOnly ? (
        <>
          {moveCount}
          <span className="text-[0.35em] font-sans font-semibold text-gray-500 ml-2 tracking-wide uppercase align-middle">moves</span>
        </>
      ) : (
        formatTimeMs(timeMs)
      )}
    </div>
  );
}
