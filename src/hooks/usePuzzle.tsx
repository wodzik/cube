/**
 * The puzzle the app is on (GLOSSARY: Puzzle) — one for the whole app: the
 * menu, the pages, the cube drawn. Chosen in the header, kept in
 * localStorage; a smart cube that connects brings its own (a 2x2 turns the
 * app to 2x2, a 3x3 back).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_PUZZLE, type Puzzle, isPuzzle, puzzleOfSize } from "../logic/puzzle";
import { useSmartCubeConnection } from "./useSmartCube";

const KEY = "nact_puzzle";

export function readPuzzle(): Puzzle {
  try {
    const v = localStorage.getItem(KEY);
    return isPuzzle(v) ? v : DEFAULT_PUZZLE;
  } catch {
    return DEFAULT_PUZZLE;
  }
}

interface PuzzleContextValue {
  puzzle: Puzzle;
  setPuzzle: (p: Puzzle) => void;
}

const PuzzleContext = createContext<PuzzleContextValue>({ puzzle: DEFAULT_PUZZLE, setPuzzle: () => undefined });

/** Mount inside SmartCubeProvider, above the pages. */
export function PuzzleProvider({ children }: { children: ReactNode }) {
  const [puzzle, set] = useState<Puzzle>(readPuzzle);
  const setPuzzle = useCallback((p: Puzzle) => {
    try {
      localStorage.setItem(KEY, p);
    } catch {
      // not kept
    }
    set(p);
  }, []);

  // A cube that connects says what it is.
  const session = useSmartCubeConnection()?.session ?? null;
  useEffect(() => {
    if (session) setPuzzle(puzzleOfSize(session.size));
  }, [session, setPuzzle]);

  const value = useMemo(() => ({ puzzle, setPuzzle }), [puzzle, setPuzzle]);
  return <PuzzleContext.Provider value={value}>{children}</PuzzleContext.Provider>;
}

/** A part of the page that shows one puzzle's things whatever the app is on: a solve opened from a link, in its own puzzle. */
export function PuzzleScope({ puzzle, children }: { puzzle: Puzzle; children: ReactNode }) {
  const outer = useContext(PuzzleContext);
  const value = useMemo(() => ({ puzzle, setPuzzle: outer.setPuzzle }), [puzzle, outer.setPuzzle]);
  return <PuzzleContext.Provider value={value}>{children}</PuzzleContext.Provider>;
}

export const usePuzzle = (): Puzzle => useContext(PuzzleContext).puzzle;
export const usePuzzleSwitch = (): PuzzleContextValue => useContext(PuzzleContext);
