/**
 * Recognition (GLOSSARY): naming a last-layer case from its 2-side view.
 *
 * Modes:
 * - pll: a PLL case, from a random side → its name, among all 21;
 * - auf: the PLL case named → its AUF for the user's default variant;
 * - oll: an OLL case → its name, among the cases with the same top pattern.
 *
 * The case is set up as in a solve, with the cross colour chosen down and a
 * random face in front, and random U turns before and after it. Cube logic
 * (top patterns, pre-AUFs) is cubecore's (ADR 1).
 */

import { FACELET_COUNT, FRAMES, MASK_STATES, type Face, type Frame, type Mask, type State, applyMoves, invert, solvedState, toFaceTurns, unreframe } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, ollLookalikes, pllFeatures, preAufs } from "@wodzik/cubecore/cfop";

export type RecogMode = "pll" | "auf" | "oll";
export const RECOG_MODES: readonly RecogMode[] = ["pll", "auf", "oll"];

/** AUF answers, in the arrow layout's terms: none, U (←), U2 (↑), U' (→). */
export const AUFS = ["", "U", "U2", "U'"] as const;

export interface RecogCase {
  mode: RecogMode;
  caseId: string;
  /** The cube as held (physical), and how it's held. */
  state: State;
  frame: Frame;
  /** What may be answered, in button order. */
  choices: readonly string[];
  /** The answers that count (AUF: every pre-AUF that works). */
  correct: readonly string[];
  /** AUF mode: the algorithm the AUF is for. */
  alg?: string;
}

/** The cases a mode draws from: the selected ones (null: all) — OLL leaves out cases with nothing to tell them from. */
export function recogPool(mode: RecogMode, selected: readonly string[] | null): string[] {
  const ids = mode === "oll" ? OLL_CASES.filter((c) => ollLookalikes(c.id).length > 1).map((c) => c.id) : PLL_CASES.map((c) => c.id);
  return selected === null ? ids : ids.filter((id) => selected.includes(id));
}

/** Every case a mode can show, by group (for the selection list). */
export function recogGroups(mode: RecogMode): { group: string; ids: string[] }[] {
  const pool = recogPool(mode, null);
  const cases = (mode === "oll" ? OLL_CASES : PLL_CASES).filter((c) => pool.includes(c.id));
  const groups: { group: string; ids: string[] }[] = [];
  for (const c of cases) {
    const g = groups.find((x) => x.group === c.group);
    if (g) g.ids.push(c.id);
    else groups.push({ group: c.group, ids: [c.id] });
  }
  return groups;
}

/**
 * A random case of the pool, set up for `bottom` (the cross colour's face)
 * down and a random face in front. `defaultAlg`: the algorithm the user
 * solves a PLL case with (AUF mode).
 */
export function drawRecogCase(
  mode: RecogMode,
  pool: readonly string[],
  bottom: Face,
  defaultAlg: (caseId: string) => string | undefined,
  rand: () => number = Math.random,
): RecogCase | null {
  if (pool.length === 0) return null;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const caseId = pick(pool);
  const kase = (mode === "oll" ? OLL_CASES : PLL_CASES).find((c) => c.id === caseId);
  if (!kase) return null;
  const frame = pick(FRAMES.filter((f) => f.face.D === bottom));
  // As the solver holds it (last layer on U): doing pre, the case's algorithm, post solves it.
  const held = applyMoves(solvedState(), invert(toFaceTurns(`${pick(AUFS)} ${kase.alg} ${pick(AUFS)}`).moves));
  const state = unreframe(held, frame);

  if (mode === "oll") return { mode, caseId, state, frame, choices: ollLookalikes(caseId).map((c) => c.id), correct: [caseId] };
  if (mode === "pll") return { mode, caseId, state, frame, choices: PLL_CASES.map((c) => c.id), correct: [caseId] };
  // AUF: for the user's algorithm — or the built-in one if theirs doesn't solve the case.
  const own = defaultAlg(caseId);
  const ownAufs = own ? aufsFor(held, own) : [];
  const [alg, correct] = ownAufs.length ? [own!, ownAufs] : [kase.alg, preAufs(held, kase.alg)];
  return { mode, caseId, state, frame, choices: AUFS, correct, alg };
}

/** preAufs, none for an algorithm that doesn't parse (the user's own, mistyped). */
function aufsFor(held: State, alg: string): string[] {
  try {
    return preAufs(held, alg);
  } catch {
    return [];
  }
}

/**
 * A PLL case's answer picture: the case as its algorithm starts, held in
 * `frame`, with only the side stickers that tell it in colour (cubecore
 * pllFeatures) — the top and the rest grey.
 */
export function pllPicture(caseId: string, frame: Frame): { state: State; mask: Mask } | null {
  const kase = PLL_CASES.find((c) => c.id === caseId);
  if (!kase) return null;
  const held = applyMoves(solvedState(), invert(toFaceTurns(kase.alg).moves));
  // A mask goes by sticker (its home facelet): the sticker at held position i is map[held[i]] on the cube.
  const mask = new Uint8Array(FACELET_COUNT).fill(MASK_STATES.indexOf("ignored"));
  for (const i of pllFeatures(held)) mask[frame.map[held[i]]] = MASK_STATES.indexOf("regular");
  return { state: unreframe(held, frame), mask };
}

// ─── Results ───

/** One case's results in one mode. */
export interface CaseResult {
  /** Answers given, and how many right. */
  n: number;
  right: number;
  /** Times of the latest right answers (ms, newest last). */
  ms: number[];
}
export type RecogResults = Record<string, CaseResult>;

/** Right answers' times kept per case. */
const KEPT_TIMES = 20;

export function withAnswer(results: RecogResults, caseId: string, right: boolean, ms: number): RecogResults {
  const r = results[caseId] ?? { n: 0, right: 0, ms: [] };
  return { ...results, [caseId]: { n: r.n + 1, right: r.right + (right ? 1 : 0), ms: right ? [...r.ms, Math.round(ms)].slice(-KEPT_TIMES) : r.ms } };
}

/** Share right (0–1) and average time of the kept right answers (null: none). */
export function resultSummary(r: CaseResult | undefined): { accuracy: number | null; avgMs: number | null } {
  if (!r || r.n === 0) return { accuracy: null, avgMs: null };
  return { accuracy: r.right / r.n, avgMs: r.ms.length ? r.ms.reduce((a, b) => a + b, 0) / r.ms.length : null };
}
