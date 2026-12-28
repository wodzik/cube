import type { Analysis, CrossAnalysis } from "@wodzik/cubecore/analyze";
import type { Face } from "@wodzik/cubecore/core";
import type { AlgorithmCase } from "../types/algorithm";

/**
 * The analysis with the lines a wider search found put in where they are
 * shorter (one a cross colour) — never a longer one, and of two as long the
 * one already shown.
 */
export function withShorter(base: Analysis, found: Partial<Record<Face, CrossAnalysis>>): Analysis {
  const byCross = base.byCross.map((a) => {
    const other = found[a.face];
    return other && other.length < a.length ? other : a;
  });
  // (Stable: the order stays where nothing got shorter.)
  const sorted = [...byCross].sort((a, b) => a.length - b.length);
  return { byCross: sorted, best: sorted[0] ?? base.best };
}

/** What a wider search found for one question (a scramble with its options): the shorter lines by cross colour, and how wide a search went through to the end. */
export interface Wider {
  found: Partial<Record<Face, CrossAnalysis>>;
  done: 0 | 1 | 2;
}
/** By question — the last few asked, so coming back to one doesn't search again. */
export type WiderByQuestion = Readonly<Record<string, Wider>>;
// (A scramble has a few dozen: every start, way through the F2L and choice of colours.)
const KEPT = 40;
const NOTHING: Wider = { found: {}, done: 0 };

export const widerOf = (all: WiderByQuestion, question: string | null): Wider => (question && all[question]) || NOTHING;

/** Is there a search of this width still to do for the question? */
export const needsSearch = (all: WiderByQuestion, question: string, width: 1 | 2): boolean => widerOf(all, question).done < width;

function put(all: WiderByQuestion, question: string, wider: Wider): WiderByQuestion {
  const { [question]: _, ...rest } = all;
  // (The newest last: the oldest go when there are too many.)
  const kept = Object.entries(rest).slice(-(KEPT - 1));
  return Object.fromEntries([...kept, [question, wider]]);
}

/** A line found for a cross colour: kept where it is shorter than the one found before. */
export function withLine(all: WiderByQuestion, question: string, line: CrossAnalysis): WiderByQuestion {
  const now = widerOf(all, question);
  const before = now.found[line.face];
  if (before && before.length <= line.length) return all;
  return put(all, question, { ...now, found: { ...now.found, [line.face]: line } });
}

/** A search of this width went through to the end. */
export function withDone(all: WiderByQuestion, question: string, width: 1 | 2): WiderByQuestion {
  const now = widerOf(all, question);
  return now.done >= width ? all : put(all, question, { ...now, done: width });
}

/** Every algorithm of the last-layer cases (hidden ones left out), by case name — what the analyser takes the shortest of. */
export function lastLayerAlgs(...lists: AlgorithmCase[][]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of lists.flat()) {
    if (c.hidden) continue;
    const algs = c.algList.map((v) => v.alg.trim()).filter(Boolean);
    if (algs.length) out[c.name] = [...new Set([...(out[c.name] ?? []), ...algs])];
  }
  return out;
}

/**
 * A wider search, one cross colour at a time in the order given: each line found is told as it
 * comes (`line`), and how many colours are left (`left`). A colour that fails is passed over.
 * Resolves to whether every colour answered — a search that went through to the end — or to null
 * when it was stopped on the way (`stopped`): nothing more is told then.
 */
export async function searchWider(
  faces: readonly Face[],
  analyze: (face: Face) => Promise<CrossAnalysis | undefined>,
  on: { stopped: () => boolean; line: (line: CrossAnalysis) => void; left: (left: number) => void },
): Promise<boolean | null> {
  let answered = 0;
  for (const [i, face] of faces.entries()) {
    let line: CrossAnalysis | undefined;
    try {
      line = await analyze(face);
    } catch {
      // Stopped, or this colour failed: the line shown stays.
    }
    if (on.stopped()) return null;
    if (line) {
      answered++;
      on.line(line);
    }
    on.left(faces.length - i - 1);
  }
  // (A colour that didn't answer: not done — it wasn't compared.)
  return answered === faces.length;
}
