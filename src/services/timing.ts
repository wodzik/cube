/**
 * Is a timer running on the page now? Set by what shows one (TrainerPanel,
 * Versus), read by the seasonal look, which keeps quiet meanwhile.
 */

let running = 0;

/** A timer runs; returns its end. */
export function timerRuns(): () => void {
  running++;
  let ended = false;
  return () => {
    if (!ended) running--;
    ended = true;
  };
}

export const isTiming = () => running > 0;
