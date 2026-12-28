import { useEffect, useRef, useState } from "react";
import type { Analysis, AnalyzeOptions, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { Face } from "@wodzik/cubecore/core";
import { cubecoreWideAnalyzer, stopWideAnalyzer } from "../services/cubecoreAnalyzer";
import { type WiderByQuestion, needsSearch, widerOf, withDone, withLine } from "../logic/widerAnalysis";

export interface WiderAnalysis {
  /** The shorter lines found so far for the question, by cross colour. */
  found: Partial<Record<Face, CrossAnalysis>>;
  /** Cross colours still to look at (0: done, or not looking). */
  left: number;
  /** How wide the search that went through to the end was (0: none yet). */
  done: 0 | 1 | 2;
}

/**
 * A wider search for shorter CFOP lines than the analysis shown (`base`, of
 * `question`): one cross colour at a time, the shortest shown first, in a
 * worker of its own — so the page stays free, and a new question (or a
 * narrower `width`) stops it. The worker is let go when the search ends: its
 * tables are a lot to hold on to.
 */
export function useWiderAnalysis(base: Analysis | null, question: string | null, scramble: string | null, options: Omit<AnalyzeOptions, "crosses" | "search">, width: 1 | 2, /** Asked for again (a search that didn't go through): another number. */ attempt = 0): WiderAnalysis {
  const all = useRef<WiderByQuestion>({});
  const [running, setRunning] = useState<{ question: string; left: number } | null>(null);
  const [, shown] = useState(0);
  useEffect(() => {
    if (!base || !question || !scramble || !needsSearch(all.current, question, width)) return;
    let stopped = false;
    const faces = base.byCross.map((a) => a.face);
    setRunning({ question, left: faces.length });
    void (async () => {
      const analyzer = cubecoreWideAnalyzer();
      let answered = 0;
      for (const [i, face] of faces.entries()) {
        let line: CrossAnalysis | undefined;
        try {
          line = (await analyzer.analyze(scramble, { ...options, crosses: [face], search: width })).best;
        } catch {
          // Stopped, or this colour failed: the line shown stays.
        }
        if (stopped) return;
        if (line) {
          answered++;
          all.current = withLine(all.current, question, line);
        }
        setRunning({ question, left: faces.length - i - 1 });
      }
      // (A colour that didn't answer: not done — it wasn't compared.)
      if (answered === faces.length) all.current = withDone(all.current, question, width);
      stopped = true;
      stopWideAnalyzer();
      setRunning(null);
      shown((n) => n + 1);
    })();
    return () => {
      if (stopped) return;
      stopped = true;
      stopWideAnalyzer();
      setRunning(null);
    };
    // `question` stands for the scramble and the options; `base` changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, question, width, attempt]);
  return { ...widerOf(all.current, question), left: running && running.question === question ? running.left : 0 };
}
