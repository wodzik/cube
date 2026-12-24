/**
 * The puzzle the app is on, in the header: tap to go to the other one. With
 * a smart cube connected it shows the cube's own and can't be changed — the
 * cube in your hands is what it is.
 */

import { PUZZLES } from "../logic/puzzle";
import { usePuzzleSwitch } from "../hooks/usePuzzle";
import { useSmartCubeConnection } from "../hooks/useSmartCube";

export function PuzzleSwitch() {
  const { puzzle, setPuzzle } = usePuzzleSwitch();
  const connected = !!useSmartCubeConnection()?.session;
  const other = PUZZLES.find((p) => p !== puzzle)!;
  const label = puzzle.replace("x", "×");
  return (
    <button
      onClick={() => setPuzzle(other)}
      disabled={connected}
      title={connected ? `A ${puzzle} cube is connected` : `Switch to ${other}`}
      aria-label={connected ? `Puzzle: ${puzzle}` : `Puzzle: ${puzzle}. Switch to ${other}`}
      className="shrink-0 rounded-xl border border-white/10 px-2 py-1.5 text-xs font-semibold tabular-nums text-gray-300 transition-colors enabled:hover:text-white enabled:hover:bg-white/5 disabled:opacity-70"
    >
      {label}
    </button>
  );
}
