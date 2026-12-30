/**
 * Cube sticker colors for the timing bar — the same scheme the 3D player
 * (cubing.js's default) paints the cube with, so a stage's segment matches
 * the pieces it was about: the cross in the cross face's color, each F2L
 * slot split into its two side-face colors, the last layer in the color
 * opposite the cross (white cross -> the bar ends yellow), and Roux's
 * fb/sb blocks split into their floor + side-wall colors, with cmll taking
 * the OTHER pair of walls (the two fb/sb didn't touch) and lse the color
 * opposite the floor.
 *
 * Which face a stage was solved on comes from StageBoundary.detail as
 * recorded by cfopStages / lblStages ("U" for the cross, "RF"-style side
 * faces for a slot) or rouxStages ("DL"-style floor+side for fb/sb and the
 * same 2-letter shape for cmll's remaining wall pair, a bare floor letter
 * for lse); records from before those details existed get no cube colors
 * and fall back to the fixed group palette in stageGroups.ts. PLL is the
 * last layer's color too — it is still that layer — but striped with a
 * darker shade of it at 45° (`stageFill`): darkening it whole read as "2x
 * yellow" next to OLL, and a hue of its own (it was violet) as a color no
 * cube has, out of place on a bar that otherwise says which faces a step
 * was about.
 */

import type { StageTiming } from "../logic/stageDetection/stageTiming";
import { OPPOSITE_FACE, type Face } from "../logic/stageDetection/lastLayerShared";

/** cubing.js Cube3D defaults: U white, D yellow, F green, B blue, R red, L orange. */
export const FACE_COLORS: Record<Face, string> = {
  U: "#ffffff",
  D: "#ffd500",
  F: "#00d800",
  B: "#0050ff",
  R: "#ff0000",
  L: "#ff8000",
};

/** How dark PLL's stripes are against the last layer's color. */
const PLL_STRIPE = 0.72;

const FACES = new Set<string>(["U", "D", "F", "B", "L", "R"]);

function isFace(s: string): s is Face {
  return FACES.has(s);
}

/** Multiplies each RGB channel — for telling OLL / PLL / AUF apart within the one last-layer color. */
function darken(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 0xff) * factor);
  return `#${[ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The face the cross / first layer was built on, from the solve's own stage details. */
export function crossFaceOf(timings: readonly StageTiming[]): Face | null {
  const d = timings.find((t) => t.stage === "cross")?.detail;
  return d && isFace(d) ? d : null;
}

/**
 * The 1-2 sticker colors a stage segment should show, or null when the
 * solve carries no face details for it (fall back to the group palette).
 */
export function stageCubeColors(timing: StageTiming, timings: readonly StageTiming[]): string[] | null {
  const { stage, detail } = timing;

  // Roux: fb/sb/cmll carry a 1-2 letter face detail directly (no shared
  // "cross" stage to look up) — fb/sb their floor+side wall, cmll the pair
  // of walls fb/sb didn't touch. lse carries just the floor letter.
  if (stage === "fb" || stage === "sb" || stage === "cmll") {
    const faces = (detail ?? "").split("").filter(isFace);
    return faces.length > 0 ? faces.map((f) => FACE_COLORS[f]) : null;
  }
  if (stage === "lse") {
    const floor = detail && isFace(detail) ? detail : null;
    return floor ? [darken(FACE_COLORS[OPPOSITE_FACE[floor]], 0.58)] : null;
  }

  const cross = crossFaceOf(timings);
  if (!cross) return null;
  if (stage === "cross") return [FACE_COLORS[cross]];
  if (/^(f2l|first-layer|second-layer)-\d$/.test(stage)) {
    const faces = (detail ?? "").split("").filter(isFace);
    return faces.length > 0 ? faces.map((f) => FACE_COLORS[f]) : null;
  }
  const last = FACE_COLORS[OPPOSITE_FACE[cross]];
  if (stage.startsWith("oll")) return [last];
  // (The layer's color and its stripes' — see stageFill; one flat color where stripes can't be drawn is the second.)
  if (stage.startsWith("pll")) return [last, darken(last, PLL_STRIPE)];
  if (stage === "auf") return [darken(last, 0.58)];
  return null;
}

/** Is the stage painted in stripes (PLL), not as its colors side by side? */
const striped = (timing: StageTiming) => timing.stage.startsWith("pll");

/**
 * A stage's segment as a CSS background: its one color, a slot's two side
 * by side (`halves`: the angle they are split at — stacked on the bar,
 * diagonal on a dot), PLL's stripes (`stripe` px wide). null: no face
 * details (the group palette is used).
 */
export function stageFill(timing: StageTiming, timings: readonly StageTiming[], halves = 180, stripe = 6): string | null {
  const cube = stageCubeColors(timing, timings);
  if (!cube) return null;
  if (cube.length === 1) return cube[0]!;
  if (striped(timing)) return `repeating-linear-gradient(45deg, ${cube[0]} 0 ${stripe}px, ${cube[1]} ${stripe}px ${stripe * 2}px)`;
  return `linear-gradient(${halves}deg, ${cube[0]} 0 50%, ${cube[1]} 50% 100%)`;
}

/** A stage's one flat color, where only one can be given (the replay's bar): PLL's is its stripes' darker shade, to tell it from OLL. */
export function stageFlatColor(timing: StageTiming, timings: readonly StageTiming[]): string | null {
  const cube = stageCubeColors(timing, timings);
  return cube ? (striped(timing) ? cube[1]! : cube[0]!) : null;
}
