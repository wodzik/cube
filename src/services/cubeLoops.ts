/**
 * Looping cube demos, all drawn by ONE WebGL renderer: each frame it draws the
 * cubes whose picture changed, one after another, into their own 2D canvases.
 * A player per demo meant a WebGL context, a cube to build and shaders to
 * compile each time one scrolled into view — a guide with dozens of them
 * stuttered. (Still pictures: cubecore's sharedPictures.)
 *
 * A loop: the start held (a single move shows its arrow), the moves, the
 * result held, and again. Nothing is drawn while a cube is held.
 */

import { type CenterSpins, type Mask, type Move, type State, advanceSpins, applyMove, applyMoves, parseAlg, solvedState, spinsAfter, turnArrow } from "@wodzik/cubecore/core";
import { CubeRenderer, type Skin } from "@wodzik/cubecore/render";
import { onSkinAssets } from "./skinAssets";

export interface CubeLoop {
  setup?: string;
  alg: string;
  /** How many times `alg` plays before it starts over. */
  repeat?: number;
  mask?: Mask | null;
  skin: Skin;
  theme: "light" | "dark";
  latitude: number;
  longitude: number;
  /** 2: the cube's corners alone, as a 2x2. Default 3. */
  cubeSize?: 2 | 3;
}

const HOLD_START_MS = 900;
const HOLD_END_MS = 1300;
const PAUSE_MS = 120;
/** A move on its own is there to be looked at; in a sequence it flows. */
const SINGLE_MS = 800;
const TURN_MS = 480;
/** Side of the drawn picture, CSS px. */
const SIZE = 240;

export interface LoopPosition {
  applied: number;
  /** How far the move after `applied` is, 0…1. */
  progress: number;
}

/** When each move starts and how long it takes; `total` includes both holds. */
export function loopTiming(moves: readonly Move[]): { starts: number[]; lengths: number[]; total: number } {
  const quarter = moves.length === 1 ? SINGLE_MS : TURN_MS;
  const starts: number[] = [];
  const lengths: number[] = [];
  let t = HOLD_START_MS;
  for (const m of moves) {
    const ms = Math.abs(m.amount) === 2 ? quarter * 1.5 : quarter;
    starts.push(t);
    lengths.push(ms);
    t += ms + PAUSE_MS;
  }
  return { starts, lengths, total: t + HOLD_END_MS };
}

export function loopPosition({ starts, lengths, total }: ReturnType<typeof loopTiming>, elapsed: number): LoopPosition {
  const t = elapsed % total;
  for (let i = starts.length - 1; i >= 0; i--) {
    if (t < starts[i]) continue;
    const k = (t - starts[i]) / lengths[i];
    return k >= 1 ? { applied: i + 1, progress: 0 } : { applied: i, progress: k };
  }
  return { applied: 0, progress: 0 };
}

interface Running {
  loop: CubeLoop;
  target: CanvasRenderingContext2D;
  moves: Move[];
  /** The cube after each number of moves. */
  states: State[];
  /** …and how its centres are turned (a logo on one). */
  spins: CenterSpins[];
  timing: ReturnType<typeof loopTiming>;
  since: number;
  drawn: string;
  /** The start as drawn the first time: its arrow is slow to build, and it comes back every round. */
  start: HTMLCanvasElement | null;
}

const running = new Set<Running>();
let renderer: CubeRenderer | null = null;
let skin: Skin | null = null;
let theme: string | null = null;
let cubeSize: 2 | 3 = 3;
let arrowOn = false;
let frame = 0;

function shared(): CubeRenderer {
  if (renderer) return renderer;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${SIZE}px;height:${SIZE}px;pointer-events:none;`;
  document.body.append(host);
  try {
    renderer = new CubeRenderer(host, { dragToRotate: false });
  } catch (err) {
    host.remove(); // no WebGL
    throw err;
  }
  // The camera steps back for good once there's been an arrow: from the start, so every loop is one size.
  renderer.setTurnArrows([turnArrow(parseAlg("U")[0])], { speed: 0 });
  renderer.setTurnArrows(null);
  // snapshot() is the renderer's one "draw now"; the canvas is copied straight
  // after it, so the PNG it would also encode is left out.
  renderer.canvas.toDataURL = () => "";
  return renderer;
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

function draw(r: Running, { applied, progress }: LoopPosition): void {
  const atStart = applied === 0 && progress === 0;
  if (atStart && r.start) {
    r.target.clearRect(0, 0, r.start.width, r.start.height);
    r.target.drawImage(r.start, 0, 0);
    return;
  }
  const cube = shared();
  const { loop } = r;
  if (loop.skin !== skin) cube.setSkin((skin = loop.skin));
  if (loop.theme !== theme) cube.setTheme((theme = loop.theme) as CubeLoop["theme"]);
  if ((loop.cubeSize ?? 3) !== cubeSize) cube.setCubeSize((cubeSize = loop.cubeSize ?? 3));
  cube.setCamera({ latitude: loop.latitude, longitude: loop.longitude });
  cube.setMask(loop.mask ?? null);
  cube.showPartial(r.states[applied], r.moves[applied] ?? null, ease(progress), r.spins[applied]);
  const arrow = r.moves.length === 1 && atStart;
  if (arrow || arrowOn) cube.setTurnArrows(arrow ? [turnArrow(r.moves[0])] : null, { speed: 0 });
  arrowOn = arrow;
  cube.snapshot();
  const { canvas } = r.target;
  r.target.clearRect(0, 0, canvas.width, canvas.height);
  r.target.drawImage(cube.canvas, 0, 0, canvas.width, canvas.height);
  if (atStart) {
    r.start = document.createElement("canvas");
    r.start.width = canvas.width;
    r.start.height = canvas.height;
    r.start.getContext("2d")?.drawImage(canvas, 0, 0);
  }
}

function tick(now: number): void {
  frame = 0;
  for (const r of running) {
    const at = loopPosition(r.timing, Math.max(0, now - r.since));
    const key = `${at.applied}|${at.progress}`;
    if (key === r.drawn) continue;
    r.drawn = key;
    try {
      draw(r, at);
    } catch (err) {
      console.warn("A looping cube can't be drawn", err);
      running.delete(r); // the others go on
    }
  }
  if (running.size) frame = requestAnimationFrame(tick);
}

// A logo or a model arrived: the pictures without it go.
onSkinAssets(() => {
  for (const r of running) {
    r.start = null;
    r.drawn = "";
  }
});

/** Play `loop` on `canvas` until the returned function is called. */
export function playLoop(canvas: HTMLCanvasElement, loop: CubeLoop): () => void {
  const target = canvas.getContext("2d");
  if (!target) return () => undefined;
  canvas.width = canvas.height = SIZE * Math.min(devicePixelRatio || 1, 2);
  const once = parseAlg(loop.alg);
  const moves = Array.from({ length: loop.repeat ?? 1 }, () => once).flat();
  const states = [applyMoves(solvedState(), loop.setup ?? "")];
  const spins = [spinsAfter(solvedState(), parseAlg(loop.setup ?? ""))];
  for (const m of moves) {
    const [state, turned] = [states[states.length - 1], spins[spins.length - 1]];
    spins.push(advanceSpins(turned, state, m));
    states.push(applyMove(state, m));
  }
  const r: Running = { loop, target, moves, states, spins, timing: loopTiming(moves), since: performance.now(), drawn: "", start: null };
  running.add(r);
  frame ||= requestAnimationFrame(tick);
  return () => {
    running.delete(r);
    if (!running.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}
