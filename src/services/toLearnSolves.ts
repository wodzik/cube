/**
 * Solves counted towards To learn (GLOSSARY): each as it's kept, and the ones
 * from before this was built once, in the background after start.
 */

import { type CaseUse, caseUsesOf } from "../logic/solveDetours";
import type { SolveRecord } from "../types/solve";
import { readMoveReading } from "../hooks/useMoveReading";
import { getSolves, solveEndedAt } from "./solveStore";
import { type DetourNote, earlierSolves, noteEarlierUses, notePocketUses, noteUses, pocketSolvesToCount } from "./toLearnStore";

/** A solve just kept: returns its detours on cases not on the list before. */
export function noteSolve(record: SolveRecord): DetourNote[] {
  // Kept before the earlier ones began to be counted: they end before this one, so it isn't counted twice.
  earlierSolves(solveEndedAt(record) ?? Date.now());
  return noteUses(caseUsesOf(record, readMoveReading()));
}

/** A breather the page can use: a solve takes some 10 ms to read. */
const pause = () => new Promise((r) => setTimeout(r, 40));
const CHUNK = 2;

/** As many of a 2x2's latest solves as its Insights look at. */
export const POCKET_COUNTED = 400;

/**
 * Once, where the solves from before were counted when a 2x2's weren't yet
 * read: its latest ones, oldest first — those the store says are left (ended
 * before this version first ran, and not counted with the others). Kept at
 * the end only — a page closed meanwhile starts over.
 */
async function countPocketSolves(): Promise<void> {
  const left = pocketSolvesToCount();
  const reading = readMoveReading();
  if (!left) return;
  const solves = getSolves()
    .filter((s) => (solveEndedAt(s) ?? 0) < left.before)
    .sort((a, b) => (solveEndedAt(a) ?? 0) - (solveEndedAt(b) ?? 0))
    .slice(0, left.upTo)
    .filter((s) => s.puzzle === "2x2")
    .slice(-POCKET_COUNTED);
  const uses: CaseUse[][] = [];
  for (let i = 0; i < solves.length; i += POCKET_CHUNK) {
    for (const s of solves.slice(i, i + POCKET_CHUNK)) uses.push(caseUsesOf(s, reading));
    await pause();
  }
  notePocketUses(uses);
}
const POCKET_CHUNK = 20;

/**
 * Once: the solves from before, oldest first, a few at a time. Where it got
 * to is kept, so a page closed meanwhile goes on from there; the solves kept
 * since it began are later than `before` and never its own.
 */
export async function countEarlierSolves(now: number = Date.now()): Promise<void> {
  const progress = earlierSolves(now);
  if (!progress) return countPocketSolves();
  const reading = readMoveReading();
  const { before } = progress;
  const solves = getSolves()
    .filter((s) => (solveEndedAt(s) ?? 0) < before)
    .sort((a, b) => (solveEndedAt(a) ?? 0) - (solveEndedAt(b) ?? 0));
  // (Fewer than were counted — solves deleted since: none are left to count.)
  let done = Math.min(progress.done, solves.length);
  if (done >= solves.length) return noteEarlierUses([], { before, done }, true);
  do {
    // Another tab is at it too: one of them goes on.
    const stored = earlierSolves(now);
    if (!stored || Math.min(stored.done, solves.length) !== done) return;
    const upTo = Math.min(solves.length, done + CHUNK);
    const uses = solves.slice(done, upTo).map((s) => caseUsesOf(s, reading));
    done = upTo;
    noteEarlierUses(uses, { before, done }, done >= solves.length);
    await pause();
  } while (done < solves.length);
}
