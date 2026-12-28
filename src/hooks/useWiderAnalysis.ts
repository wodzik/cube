import { useEffect, useRef, useState } from "react";
import type { Analysis, AnalyzeOptions, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { Face } from "@wodzik/cubecore/core";
import { cubecoreWideAnalyzer, stopWideAnalyzer } from "../services/cubecoreAnalyzer";

export interface WiderAnalysis {
  /** The shorter lines found so far, by cross colour — of the question they were found for. */
  found: Partial<Record<Face, CrossAnalysis>>;
  /** Cross colours still to look at (0: done, or not looking). */
  left: number;
  /** How wide the search that finished was (0: none yet). */
  done: 0 | 1 | 2;
}

const NONE: WiderAnalysis = { found: {}, left: 0, done: 0 };

/**
 * A wider search for shorter CFOP lines than the analysis shown (`base`, of
 * `question`): one cross colour at a time, the shortest shown first, in a
 * worker of its own — so the page stays free, and a new question stops it.
 */
export function useWiderAnalysis(base: Analysis | null, question: string | null, scramble: string | null, options: Omit<AnalyzeOptions, "crosses" | "search">, width: 1 | 2): WiderAnalysis {
  const [state, setState] = useState<{ question: string | null } & WiderAnalysis>({ question: null, ...NONE });
  /** What was searched through to the end: not again when the page comes back to it. */
  const searched = useRef<{ question: string; width: 1 | 2 } | null>(null);
  useEffect(() => {
    if (!base || !question || !scramble) return;
    if (searched.current?.question === question && searched.current.width >= width) return;
    let stopped = false;
    let finished = false;
    const faces = base.byCross.map((a) => a.face);
    // (Wider on top of what the narrower one found: those lines stay.)
    setState((s) => (s.question === question ? { ...s, left: faces.length } : { question, found: {}, left: faces.length, done: 0 }));
    void (async () => {
      const analyzer = cubecoreWideAnalyzer();
      for (const [i, face] of faces.entries()) {
        let line: CrossAnalysis | undefined;
        try {
          line = (await analyzer.analyze(scramble, { ...options, crosses: [face], search: width })).best;
        } catch {
          // Stopped (a new question), or this colour failed: the line shown stays.
        }
        if (stopped) return;
        setState((s) => {
          if (s.question !== question) return s;
          const shown = s.found[face];
          const found = line && (!shown || line.length < shown.length) ? { ...s.found, [face]: line } : s.found;
          return { ...s, found, left: faces.length - i - 1 };
        });
      }
      finished = true;
      if (!stopped) searched.current = { question, width };
      if (!stopped) setState((s) => (s.question === question ? { ...s, done: width } : s));
    })();
    return () => {
      stopped = true;
      // (Done: the worker and its tables are kept for the next question.)
      if (!finished) stopWideAnalyzer();
    };
    // `question` stands for the scramble and the options; `base` changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, question, width]);
  return state.question === question && question ? state : NONE;
}
