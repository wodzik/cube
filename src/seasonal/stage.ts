/**
 * The stage a seasonal look plays on: one canvas behind the whole page (as
 * the fireworks of SolveFinish), drawn frame by frame. It never takes a
 * click; a scene hears of the clicks on the page's empty places.
 *
 * It keeps light: fewer frames on phones and while a timer runs, less
 * sharpness on big screens, nothing in a background tab. With "reduce
 * motion" set on the device a scene is drawn still.
 */

import { isModalOpen } from "../services/modalStack";
import { isTiming } from "../services/timing";

export interface Stage {
  /** The window, in px. */
  w: number;
  h: number;
  /** A phone's width. */
  small: boolean;
  /** The light theme. */
  light: boolean;
  /** A timer runs. */
  timing: boolean;
  /** 0–1: how clearly the ground may show; low on a page long enough for its content to lie over it. */
  ground: number;
  /** Px from the left that a list of the page takes at the foot of the window (a column of recent times); 0: none; the window's width: all of it (a list as wide as the window — nothing stands beside it). */
  taken: number;
  /** Not moving (the device asks for less motion). */
  still: boolean;
}

export interface Scene {
  /** The window has a new size (also once at the start). */
  resize: (stage: Stage) => void;
  /** Draw; `dt` in seconds, at most 0.1. */
  frame: (c: CanvasRenderingContext2D, stage: Stage, dt: number) => void;
  /** A click on an empty place of the page. */
  click?: (x: number, y: number) => void;
  /** The mouse or a finger moved. */
  move?: (x: number, y: number) => void;
}

const MAX_PIXELS = 2_600_000;
/** Clicks here are the page's; so are those on anything with a hand cursor, or with a window open. */
const INTERACTIVE = "button, [role=button], a, input, select, textarea, label, summary, [role=dialog], [role=menu], [role=slider], canvas, svg, cube-player, table";

export function play(scene: Scene): () => void {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.seasonal = "";
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-2;pointer-events:none;transition:none";
  document.body.append(canvas);
  const c = canvas.getContext("2d")!;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stage: Stage = { w: 0, h: 0, small: false, light: false, timing: false, ground: 1, taken: 0, still: calm.matches };
  let ratio = 1;
  let raf = 0;
  let last = 0;

  /** Looked for a few times a second: reading the page's layout every frame would cost. */
  let lookedAt = -Infinity;
  const size = () => {
    stage.w = document.documentElement.clientWidth;
    stage.h = window.innerHeight;
    stage.small = stage.w < 640;
    ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (stage.w * stage.h)));
    canvas.width = Math.round(stage.w * ratio);
    canvas.height = Math.round(stage.h * ratio);
    // (What a list takes is of the window's width: looked for anew at the next frame.)
    lookedAt = -Infinity;
    scene.resize(stage);
    if (stage.still) draw(0);
  };
  const takenAtTheFoot = (): number => {
    for (const column of document.querySelectorAll<HTMLElement>("[data-left-aside]")) {
      const r = column.getBoundingClientRect();
      // Only one at the left edge and at the foot of the window now (a column of the wide layout, or the list
      // under a page once it's scrolled to). Narrow enough, there's a place beside it; as wide as the window
      // (a tablet's width) there's none. A phone has no room to choose, and nothing is looked for.
      if (stage.small || !(r.width > 0 && r.left < 80 && r.bottom > stage.h - 160 && r.top < stage.h - 30)) continue;
      return r.right < stage.w * 0.45 ? Math.round(r.right) : stage.w;
    }
    return 0;
  };
  const draw = (dt: number) => {
    const now = performance.now();
    if (now - lookedAt > 400) {
      lookedAt = now;
      stage.taken = takenAtTheFoot();
    }
    stage.light = document.documentElement.getAttribute("data-theme") === "light";
    stage.timing = isTiming();
    const root = document.documentElement;
    // A page longer than the window has content down there, at its end too.
    const under = root.scrollHeight - window.innerHeight > 24;
    const target = under ? 0.22 : 1;
    stage.ground = dt ? stage.ground + (target - stage.ground) * Math.min(1, dt * 4) : target;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    scene.frame(c, stage, dt);
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    // 30 a second is plenty for snow; a running timer has the rest.
    if ((stage.small || isTiming()) && now - last < 30) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    draw(dt);
  };
  const start = () => {
    cancelAnimationFrame(raf);
    stage.still = calm.matches;
    last = 0;
    if (stage.still) draw(0);
    else raf = requestAnimationFrame(loop);
  };

  const onClick = (e: MouseEvent) => {
    if (stage.still || isTiming() || isModalOpen() || !(e.target instanceof Element) || e.target.closest(INTERACTIVE)) return;
    if (getComputedStyle(e.target).cursor === "pointer") return;
    scene.click?.(e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (!stage.still) scene.move?.(e.clientX, e.clientY);
  };
  // Still: drawn again when what it depends on changes (its pictures arrive, the page, New Year's clock).
  const onChange = () => {
    if (stage.still) draw(0);
  };
  const theme = new MutationObserver(onChange);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener("resize", size);
  // Before the page's own handlers: a click that closes a window is still the window's.
  window.addEventListener("click", onClick, true);
  pictureReady.add(onChange);
  const clock = setInterval(onChange, 1000);
  window.addEventListener("pointermove", onMove, { passive: true });
  calm.addEventListener("change", start);
  size();
  start();
  return () => {
    cancelAnimationFrame(raf);
    theme.disconnect();
    window.removeEventListener("resize", size);
    window.removeEventListener("click", onClick, true);
    pictureReady.delete(onChange);
    clearInterval(clock);
    window.removeEventListener("pointermove", onMove);
    calm.removeEventListener("change", start);
    canvas.remove();
  };
}

/** Told when a sprite has loaded. */
const pictureReady = new Set<() => void>();

/** A picture (SVG) to draw: sharp at `height` px, its width by its own shape. */
export function sprite(svg: string, height: number): { image: HTMLImageElement; w: number; h: number } {
  const [, vw, vh] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
  const w = (height * Number(vw)) / Number(vh);
  const image = new Image();
  image.onload = () => pictureReady.forEach((f) => f());
  image.src = `data:image/svg+xml,${encodeURIComponent(svg.replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w * 2)}" height="${Math.ceil(height * 2)}" `))}`;
  return { image, w, h: height };
}

export const between = (a: number, b: number) => a + Math.random() * (b - a);
