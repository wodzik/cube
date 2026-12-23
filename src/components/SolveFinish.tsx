/**
 * The end of a solve: a gleam runs across the cube's stickers, a ring of
 * streaks in its colours opens from behind it, its pieces part for a moment
 * and stickers fly round it. A new best has fireworks behind the whole page
 * instead, two bottles of champagne and a banner across the cube — at
 * Christmas snowflakes for the fireworks and two presents for the bottles, at
 * New Year more fireworks. Plays once
 * when mounted (key it by the solve), then draws nothing.
 *
 * Two canvases fixed over the window, in the body: one behind
 * everything on the page, one around the cube, in front of it (under the
 * headers and the banner). They take no room, so nothing scrolls for them.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BestBanner } from "./BestBanner";
import { seasonNow } from "../hooks/useSeason";
import type { CubeRenderer } from "@wodzik/cubecore/render";

const SOLVE_MS = 1500;
/** The banner (.best-banner in style.css) lasts as long. */
const BEST_MS = 4000;
/** The front canvas's size against the cube's cell. */
const REACH = 2.7;
/** The most pixels a canvas draws: on a big screen it goes under the screen's own sharpness rather than slow. */
const MAX_PIXELS = 3_500_000;
/** The cube's radius in the picture, against the cell's height. */
const CUBE_RADIUS = 0.36;

const STREAKS = 48;
const STICKERS = 30;
/** The gleam runs on the cube still whole; then its pieces part, this far at most (cubecore setExplode). */
const PART_AT_MS = 380;
const PART = 0.13;

/** A firework: when it bursts, its centre, how big (in cube radii), its two colours. */
interface Burst {
  at: number;
  /** In cube radii from the cube's centre; with `page`, a part of the window (0–1). */
  x: number;
  y: number;
  page?: true;
  size: number;
  colors: readonly [number, number];
}
const SPARKS = 46;
const SPARK_MS = 1000;
/** The rocket's way up before the burst. */
const RISE_MS = 340;
/** Round the cube and across the whole window, by turns. */
const BURSTS: readonly Burst[] = [
  { at: 120, x: -1.3, y: -0.9, size: 1, colors: [2, 0] },
  { at: 240, page: true, x: 0.1, y: 0.32, size: 1.2, colors: [1, 5] },
  { at: 360, x: 1.35, y: -1, size: 1.05, colors: [5, 3] },
  { at: 480, page: true, x: 0.9, y: 0.4, size: 1.2, colors: [4, 0] },
  { at: 620, x: 0, y: -1.55, size: 1, colors: [1, 4] },
  { at: 740, page: true, x: 0.27, y: 0.6, size: 1.05, colors: [3, 2] },
  { at: 860, page: true, x: 0.76, y: 0.25, size: 1.15, colors: [0, 5] },
  { at: 1000, x: -1.75, y: -0.2, size: 0.9, colors: [4, 0] },
  { at: 1120, page: true, x: 0.95, y: 0.7, size: 1.1, colors: [2, 5] },
  { at: 1240, page: true, x: 0.06, y: 0.68, size: 1.1, colors: [5, 1] },
  { at: 1360, x: 1.75, y: -0.3, size: 0.9, colors: [3, 2] },
  { at: 1500, page: true, x: 0.38, y: 0.24, size: 1.15, colors: [4, 3] },
  { at: 1640, x: -0.8, y: -1.5, size: 1, colors: [5, 4] },
  { at: 1760, page: true, x: 0.83, y: 0.55, size: 1.25, colors: [1, 0] },
  { at: 1880, page: true, x: 0.17, y: 0.45, size: 1.25, colors: [2, 3] },
  { at: 2000, x: 0.95, y: -1.5, size: 1, colors: [0, 1] },
  { at: 2140, page: true, x: 0.62, y: 0.2, size: 1.1, colors: [3, 5] },
  { at: 2260, page: true, x: 0.05, y: 0.26, size: 1.1, colors: [4, 1] },
  { at: 2380, x: -1.5, y: -0.8, size: 1, colors: [1, 3] },
  { at: 2480, page: true, x: 0.93, y: 0.28, size: 1.2, colors: [5, 2] },
  { at: 2580, x: 1.5, y: -0.8, size: 1, colors: [2, 5] },
  { at: 2700, page: true, x: 0.3, y: 0.42, size: 1.3, colors: [0, 4] },
  { at: 2800, page: true, x: 0.72, y: 0.45, size: 1.3, colors: [3, 1] },
  { at: 2920, x: 0, y: -1.5, size: 1.2, colors: [4, 0] },
];

/** New Year's Eve: between the others. */
const MORE_BURSTS: readonly Burst[] = BURSTS.filter((b) => b.page).map((b, i) => ({ ...b, at: b.at + 70, x: (b.x + 0.37) % 1, y: 0.15 + ((b.y + 0.21) % 0.6), size: b.size * 1.15, colors: [i % 6, (i + 3) % 6] as const }));

/** Champagne: the corks go, then it sprays this long. */
const POP_MS = 450;
const CORK_MS = 1350;
const SPRAY_MS = 2100;
const DROPS = 210;
const DROP_MS = 1050;

/** Uneven, but the same every time: 0–1 from a number. */
const uneven = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;
const easeInOut = (x: number) => (1 - Math.cos(Math.PI * clamp(x))) / 2;

interface SolveFinishProps {
  /** A new best: what the banner says (the time, and what it beat). */
  best?: { result: string; what: string } | null;
  /** The six sticker colours. */
  colors: readonly string[];
  /** Two cubes side by side: the ring goes round the left one. */
  sideBySide?: boolean;
  renderer: () => CubeRenderer | null;
}

/** The cube as drawn now, to keep the gleam on it. Null: no 3D view. */
function silhouette(renderer: CubeRenderer | null): HTMLCanvasElement | null {
  if (!renderer || !renderer.canvas.width) return null;
  renderer.snapshot("image/jpeg"); // draws it: the WebGL canvas can be read until this task ends
  const copy = document.createElement("canvas");
  copy.width = renderer.canvas.width;
  copy.height = renderer.canvas.height;
  copy.getContext("2d")?.drawImage(renderer.canvas, 0, 0);
  return copy;
}

export function SolveFinish({ best = null, colors, sideBySide = false, renderer }: SolveFinishProps) {
  const spotRef = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(false);
  // The banner within the page on both sides of the cube: no sideways scroll for it.
  const [bannerWidth, setBannerWidth] = useState(0);
  useLayoutEffect(() => {
    const box = spotRef.current?.parentElement?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + box.width * (sideBySide ? 0.25 : 0.5);
    setBannerWidth(2 * Math.min(cx, document.documentElement.clientWidth - cx) * 0.98);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const cell = spotRef.current?.parentElement;
    if (!cell) return;
    const box = cell.getBoundingClientRect();
    // The page may be wider than the window's visible part by a scrollbar.
    const page = { w: document.documentElement.clientWidth, h: window.innerHeight };
    const cx = box.left + (sideBySide ? box.width / 4 : box.width / 2);
    const cy = box.top + box.height / 2;
    const unit = box.height * CUBE_RADIUS;
    /** A canvas over this part of the window, drawn in the cube's own coordinates (its centre 0, 0). */
    const layer = (left: number, top: number, right: number, bottom: number, z: string) => {
      const w = Math.max(1, right - left);
      const h = Math.max(1, bottom - top);
      const ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.solveFinish = "";
      canvas.style.cssText = `position:fixed;pointer-events:none;transition:none;left:${left}px;top:${top}px;width:${w}px;height:${h}px;z-index:${z}`;
      document.body.append(canvas);
      const context = canvas.getContext("2d")!;
      context.lineCap = "round";
      const ready = () => {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.setTransform(ratio, 0, 0, ratio, (cx - left) * ratio, (cy - top) * ratio);
      };
      return { canvas, context, ready };
    };
    const half = (box.height * REACH) / 2;
    const around = [Math.max(0, cx - half), Math.max(0, cy - half), Math.min(page.w, cx + half), Math.min(page.h, cy + half)] as const;
    const behind = best ? layer(0, 0, page.w, page.h, "-1") : layer(...around, "-1");
    const near = layer(...around, "10");
    const back = behind.context;
    const front = near.context;
    /** What's round the cube goes with it: the page scrolled, or something above it changed height. False: the cube itself changed size. */
    const follow = () => {
      const now = cell.getBoundingClientRect();
      if (Math.abs(now.width - box.width) > 1 || Math.abs(now.height - box.height) > 1) return false;
      if (document.documentElement.clientWidth !== page.w) return false;
      const move = `translate(${now.left - box.left}px, ${now.top - box.top}px)`;
      for (const l of best ? [near] : [near, behind]) if (l.canvas.style.transform !== move) l.canvas.style.transform = move;
      return true;
    };
    const light = document.documentElement.getAttribute("data-theme") === "light";
    const season = seasonNow();
    const bursts = season === "newyear" ? [...BURSTS, ...MORE_BURSTS] : BURSTS;
    const cube = renderer();
    const mask = silhouette(cube);
    const shine = mask && document.createElement("canvas");
    if (shine && mask) {
      shine.width = mask.width;
      shine.height = mask.height;
    }

    /** A line with a soft glow. */
    const glow = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, w: number, alpha: number) => {
      c.strokeStyle = color;
      for (const [k, a] of [[3.2, 0.22], [1, 1]] as const) {
        c.globalAlpha = alpha * a;
        c.lineWidth = w * k;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      }
      c.globalAlpha = 1;
    };

    const streaks = (ms: number) => {
      for (let i = 0; i < STREAKS; i++) {
        const jitter = uneven(i);
        const t = (ms - jitter * 140) / 620;
        if (t <= 0 || t >= 1) continue;
        const angle = (i / STREAKS) * Math.PI * 2;
        const head = unit * (0.75 + (0.75 + jitter * 0.35) * easeOut(t));
        const length = unit * (0.1 + 0.22 * Math.sin(Math.PI * t));
        back.globalAlpha = Math.sin(Math.PI * t) * 0.9;
        back.strokeStyle = colors[i % colors.length];
        back.lineWidth = unit * 0.028;
        back.beginPath();
        back.moveTo(Math.cos(angle) * (head - length), Math.sin(angle) * (head - length));
        back.lineTo(Math.cos(angle) * head, Math.sin(angle) * head);
        back.stroke();
      }
      back.globalAlpha = 1;
    };

    /** Stickers out of the cube, round it (in front and behind) and back in. */
    const flying = (ms: number) => {
      for (let i = 0; i < STICKERS; i++) {
        const jitter = uneven(i + 0.4);
        const t = (ms - PART_AT_MS + 60 - jitter * 100) / (SOLVE_MS - PART_AT_MS - 60);
        if (t <= 0 || t >= 1) continue;
        const away = t < 0.32 ? easeOut(t / 0.32) : t > 0.66 ? 1 - easeInOut((t - 0.66) / 0.34) : 1;
        const radius = unit * (0.7 + (0.75 + 0.3 * jitter) * away);
        const angle = (i / STICKERS) * Math.PI * 2 + easeInOut(t) * Math.PI * 1.3;
        // Two rings, tilted opposite ways and seen from a little above.
        const tilt = (i % 2 ? 1 : -1) * 0.42;
        const x = Math.cos(angle) * radius;
        const depth = Math.sin(angle);
        const y = depth * radius * 0.4;
        const size = unit * 0.19 * (1 + 0.28 * depth) * Math.min(1, away * 1.6);
        const c = depth > 0 ? front : back;
        c.save();
        c.translate(x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt));
        c.rotate(tilt + angle * 0.5);
        c.scale(0.35 + 0.65 * Math.abs(Math.cos(angle * 2 + i)), 1);
        c.globalAlpha = Math.min(1, away * 2) * (0.85 + 0.15 * depth);
        c.fillStyle = colors[i % colors.length];
        c.beginPath();
        c.roundRect(-size / 2, -size / 2, size, size, size * 0.2);
        c.fill();
        if (light) {
          c.strokeStyle = "rgba(0,0,0,0.25)";
          c.lineWidth = 1;
          c.stroke();
        }
        c.restore();
      }
    };

    /** Six arms with two pairs of twigs each, turning slowly as it opens and goes. */
    const snowflake = (x: number, y: number, r: number, t: number, n: number) => {
      const color = light ? ["#5b8fc7", "#c2410c", "#15803d"][n % 3] : ["#e8f3ff", "#93c5fd", "#fca5a5"][n % 3];
      const alpha = (1 - t) ** 0.8;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + n + t * 0.7;
        const at = (d: number, turn = 0, twig = 0): [number, number] => [x + Math.cos(a) * d + Math.cos(a + turn) * twig, y + Math.sin(a) * d + Math.sin(a + turn) * twig + unit * 0.3 * t * t];
        const line = (p: [number, number], q: [number, number]) => glow(back, ...p, ...q, color, unit * 0.02, alpha);
        line(at(r * 0.08), at(r));
        for (const [d, twig] of [[0.5, 0.26], [0.76, 0.18]] as const) for (const turn of [0.9, -0.9]) line(at(r * d), at(r * d, turn, r * twig));
      }
    };

    const fireworks = (ms: number) => {
      bursts.forEach((b, n) => {
        const x = b.page ? b.x * page.w - cx : b.x * unit;
        const y = b.page ? b.y * page.h - cy : b.y * unit;
        const rise = (ms - b.at + RISE_MS) / RISE_MS;
        if (rise > 0 && rise < 1) {
          const from = y + 2 * unit;
          const at = (t: number) => from + (y - from) * easeOut(t);
          glow(back, x, at(rise - 0.12), x, at(rise), colors[b.colors[0]], unit * 0.016, 0.7);
          return;
        }
        const t = (ms - b.at) / SPARK_MS;
        if (t < 0 || t >= 1) return;
        const flash = 1 - t * 7;
        if (flash > 0) {
          back.globalAlpha = flash * 0.8;
          back.fillStyle = "#fff";
          back.beginPath();
          back.arc(x, y, unit * 0.12 * (1.4 - flash), 0, Math.PI * 2);
          back.fill();
        }
        if (season === "christmas") return snowflake(x, y, b.size * unit * 0.62 * easeOut(t * 1.3), t, n);
        for (let i = 0; i < SPARKS; i++) {
          const seed = n * 100 + i;
          const angle = ((i + uneven(seed) * 0.7) / SPARKS) * Math.PI * 2;
          const reach = b.size * unit * (0.35 + 0.65 * uneven(seed + 0.5));
          // Thrown out, slowed by the air, falling a little.
          const place = (at: number): [number, number] => {
            const out = reach * easeOut(at * 1.15);
            return [x + Math.cos(angle) * out, y + Math.sin(angle) * out + unit * 0.38 * at * at];
          };
          const [x1, y1] = place(t);
          const [x0, y0] = place(Math.max(0, t - 0.05 - 0.1 * t));
          const twinkle = t > 0.55 ? 0.55 + 0.45 * Math.sin(ms / 28 + seed) : 1;
          glow(back, x0, y0, x1, y1, colors[b.colors[i % 2]], unit * 0.024 * (1.1 - 0.6 * t), (1 - t) ** 0.7 * twinkle);
        }
      });
    };

    /** A champagne cork, its middle at 0, 0: the wide head with its metal cap over a narrower foot. */
    const cork = (size: number) => {
      front.fillStyle = "#c4935a";
      front.beginPath();
      front.roundRect(-size * 0.52, -size * 0.1, size * 1.04, size * 1.05, size * 0.16);
      front.fill();
      front.fillStyle = "#d9ab70";
      front.beginPath();
      front.roundRect(-size * 0.78, -size * 0.85, size * 1.56, size * 0.95, size * 0.4);
      front.fill();
      front.fillStyle = "#e7b93f";
      front.beginPath();
      front.roundRect(-size * 0.6, -size * 1.02, size * 1.2, size * 0.32, size * 0.14);
      front.fill();
    };

    /** A champagne bottle standing on 0, 0: a wide body, long sloping shoulders, foil down the neck. */
    const bottle = (h: number) => {
      const w = h * 0.158; // half the body
      const neck = h * 0.05;
      const outline = () => {
        front.beginPath();
        front.moveTo(-w * 0.94, 0);
        front.quadraticCurveTo(-w, -h * 0.005, -w, -h * 0.04);
        front.lineTo(-w, -h * 0.36);
        front.bezierCurveTo(-w, -h * 0.58, -neck * 1.35, -h * 0.64, -neck, -h * 0.86);
        front.lineTo(-neck, -h);
        front.lineTo(neck, -h);
        front.lineTo(neck, -h * 0.86);
        front.bezierCurveTo(neck * 1.35, -h * 0.64, w, -h * 0.58, w, -h * 0.36);
        front.lineTo(w, -h * 0.04);
        front.quadraticCurveTo(w, -h * 0.005, w * 0.94, 0);
        front.closePath();
      };
      const across = (half: number, stops: readonly (readonly [number, string])[]) => {
        const g = front.createLinearGradient(-half, 0, half, 0);
        for (const [at, color] of stops) g.addColorStop(at, color);
        return g;
      };
      const gold = [[0, "#8f6114"], [0.22, "#e9bd4e"], [0.38, "#fff0b5"], [0.6, "#dba637"], [1, "#8a5c12"]] as const;
      front.save();
      outline();
      front.fillStyle = across(w, [[0, "#06180f"], [0.14, "#1d5a39"], [0.24, "#4f9d70"], [0.36, "#17492e"], [0.75, "#0c2c1b"], [1, "#04120b"]]);
      front.fill();
      front.clip();
      // The foil: down over the shoulders, ending in a dip.
      front.fillStyle = across(w * 0.75, gold);
      front.beginPath();
      front.moveTo(-w, -h * 1.01);
      front.lineTo(w, -h * 1.01);
      front.lineTo(w, -h * 0.64);
      front.quadraticCurveTo(0, -h * 0.555, -w, -h * 0.64);
      front.fill();
      front.strokeStyle = "rgba(110,72,10,0.55)";
      front.lineWidth = h * 0.006;
      for (const y of [0.85, 0.83]) {
        front.beginPath();
        front.moveTo(-w, -h * y);
        front.quadraticCurveTo(0, -h * (y - 0.015), w, -h * y);
        front.stroke();
      }
      // The label, with a face of a cube on it.
      front.fillStyle = across(w, [[0, "#b9ad8c"], [0.3, "#fffaea"], [0.7, "#f2e8cc"], [1, "#a3966f"]]);
      front.beginPath();
      front.moveTo(-w, -h * 0.36);
      front.quadraticCurveTo(0, -h * 0.335, w, -h * 0.36);
      front.lineTo(w, -h * 0.1);
      front.quadraticCurveTo(0, -h * 0.075, -w, -h * 0.1);
      front.fill();
      front.strokeStyle = "#c08f2c";
      front.lineWidth = h * 0.01;
      for (const y of [0.34, 0.12]) {
        front.beginPath();
        front.moveTo(-w, -h * y);
        front.quadraticCurveTo(0, -h * (y - 0.025), w, -h * y);
        front.stroke();
      }
      const tile = h * 0.045;
      for (let i = 0; i < 9; i++) {
        front.fillStyle = ["#d9a62e", ...colors.slice(1)][(i * 4 + 1) % 6];
        front.beginPath();
        front.roundRect(((i % 3) - 1.5) * tile + tile * 0.07, -h * 0.215 + (Math.floor(i / 3) - 1.5) * tile + tile * 0.07, tile * 0.86, tile * 0.86, tile * 0.18);
        front.fill();
      }
      front.restore();
      // The ring round the mouth.
      front.fillStyle = across(neck * 1.3, gold);
      front.beginPath();
      front.roundRect(-neck * 1.28, -h * 0.985, neck * 2.56, h * 0.04, h * 0.012);
      front.fill();
    };

    /** Bottles left and right, leaning over the cube. `side`: -1 left, 1 right. */
    const champagne = (ms: number, side: -1 | 1) => {
      const inn = easeOut(ms / 380);
      const alpha = Math.min(inn, 1 - clamp((ms - 3300) / 500));
      if (alpha <= 0) return;
      const popped = ms - POP_MS - (side > 0 ? 130 : 0);
      const shake = popped < 0 ? Math.sin(ms / 16) * 0.05 * inn : Math.sin(ms / 40) * 0.015 * Math.max(0, 1 - popped / SPRAY_MS);
      const lean = -side * 0.38 + shake;
      const h = unit * 1.6;
      // Clear of the banner — on a phone, partly out of the picture.
      const baseX = side * Math.min(unit * 2.2, page.w / 2 + unit * 0.1);
      const baseY = unit * (1.72 + 0.6 * (1 - inn));
      const up = (d: number, across = 0): [number, number] => [baseX + Math.sin(lean) * d + Math.cos(lean) * across, baseY - Math.cos(lean) * d + Math.sin(lean) * across];
      const [mouthX, mouthY] = up(h);

      if (popped > 0) {
        // A puff out of the neck, and the cork: up over the cube, turning, and down.
        const puff = popped / 520;
        if (puff < 1) {
          for (let i = 0; i < 9; i++) {
            const a = lean + (uneven(i + 0.2) - 0.5) * 1.5;
            const d = unit * (0.08 + 0.5 * uneven(i + 0.6)) * easeOut(puff);
            const [px, py] = [mouthX + Math.sin(a) * d, mouthY - Math.cos(a) * d];
            const size = unit * (0.1 + 0.2 * puff);
            const soft = front.createRadialGradient(px, py, 0, px, py, size);
            soft.addColorStop(0, light ? "rgba(190,180,160,0.5)" : "rgba(255,255,255,0.4)");
            soft.addColorStop(1, light ? "rgba(190,180,160,0)" : "rgba(255,255,255,0)");
            front.globalAlpha = 1 - puff;
            front.fillStyle = soft;
            front.beginPath();
            front.arc(px, py, size, 0, Math.PI * 2);
            front.fill();
          }
        }
        const c = popped / CORK_MS;
        if (c < 1) {
          front.save();
          front.globalAlpha = Math.min(1, (1 - c) * 4);
          front.translate(mouthX + Math.sin(lean) * unit * 3.4 * c, mouthY - Math.cos(lean) * unit * 5.2 * c + unit * 5.4 * c * c);
          front.rotate(lean - side * c * 13);
          cork(h * 0.075);
          front.restore();
        }
        // The spray: drops thrown up along the neck, falling in an arc.
        for (let i = 0; i < DROPS; i++) {
          const out = (i / DROPS) * SPRAY_MS;
          const t = (popped - out) / DROP_MS;
          if (t <= 0 || t >= 1) continue;
          const seed = i + (side > 0 ? 500 : 0);
          // It comes in gushes, and weaker towards the end.
          const force = (1 - 0.55 * (out / SPRAY_MS)) * (0.8 + 0.2 * Math.sin(out / 90)) * (0.7 + 0.3 * uneven(seed));
          const angle = lean + (uneven(seed + 0.3) - 0.5) * 0.42;
          const place = (at: number): [number, number] => [mouthX + Math.sin(angle) * force * unit * 3.7 * at, mouthY - Math.cos(angle) * force * unit * 3.7 * at + unit * 3.1 * at * at];
          const [x1, y1] = place(t);
          const [x0, y0] = place(Math.max(0, t - 0.035));
          front.globalAlpha = Math.min(1, (1 - t) * 1.8) * 0.9 * alpha;
          front.strokeStyle = uneven(seed + 0.7) > 0.45 ? "#f3cf72" : light ? "#e0ae3c" : "#fff4cf";
          front.lineWidth = unit * (0.018 + 0.028 * uneven(seed + 0.9));
          front.beginPath();
          front.moveTo(x0, y0);
          front.lineTo(x1, y1);
          front.stroke();
        }
      }

      front.save();
      front.globalAlpha = alpha;
      front.translate(baseX, baseY);
      front.rotate(lean);
      bottle(h);
      if (popped < 0) {
        front.translate(0, -h);
        cork(h * 0.075);
      }
      front.restore();
      front.globalAlpha = 1;
    };

    /** A present left or right of the cube: it shakes, its lid flies off and stickers and snow spray out. */
    const present = (ms: number, side: -1 | 1) => {
      const inn = easeOut(ms / 380);
      const alpha = Math.min(inn, 1 - clamp((ms - 3300) / 500));
      if (alpha <= 0) return;
      const popped = ms - POP_MS - (side > 0 ? 130 : 0);
      const size = unit * 0.95;
      const x = side * Math.min(unit * 2.1, page.w / 2 - size * 0.3);
      const floor = unit * (1.7 + 0.6 * (1 - inn));
      if (popped > 0) {
        for (let i = 0; i < DROPS; i++) {
          const out = (i / DROPS) * SPRAY_MS;
          const t = (popped - out) / DROP_MS;
          if (t <= 0 || t >= 1) continue;
          const seed = i + (side > 0 ? 500 : 0);
          const force = (1 - 0.45 * (out / SPRAY_MS)) * (0.65 + 0.35 * uneven(seed));
          const angle = -side * 0.16 + (uneven(seed + 0.3) - 0.5) * 0.85;
          const px = x + (uneven(seed + 0.1) - 0.5) * size * 0.6 + Math.sin(angle) * force * unit * 3.7 * t;
          const py = floor - size * 0.8 - Math.cos(angle) * force * unit * 3.7 * t + unit * 3.1 * t * t;
          front.globalAlpha = Math.min(1, (1 - t) * 1.8) * alpha;
          if (i % 3) {
            front.fillStyle = light ? "#9db7d3" : "#f1f6fc";
            front.beginPath();
            front.arc(px, py, unit * (0.014 + 0.026 * uneven(seed + 0.9)), 0, Math.PI * 2);
            front.fill();
          } else {
            const s = unit * 0.11;
            front.save();
            front.translate(px, py);
            front.rotate(seed + t * 7);
            front.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * 9 + seed)));
            front.fillStyle = colors[(i / 3) % colors.length];
            front.beginPath();
            front.roundRect(-s / 2, -s / 2, s, s, s * 0.2);
            front.fill();
            front.restore();
          }
        }
      }
      const paper = side < 0 ? "#dc2626" : "#15803d";
      const shade = side < 0 ? "#a81b1b" : "#0f5f2d";
      const ribbon = "#facc15";
      front.save();
      front.globalAlpha = alpha;
      front.translate(x + (popped < 0 ? Math.sin(ms / 16) * size * 0.03 : 0), floor);
      front.fillStyle = paper;
      front.fillRect(-size * 0.42, -size * 0.72, size * 0.84, size * 0.72);
      front.fillStyle = shade;
      front.fillRect(size * 0.2, -size * 0.72, size * 0.22, size * 0.72);
      front.fillStyle = ribbon;
      front.fillRect(-size * 0.08, -size * 0.72, size * 0.16, size * 0.72);
      front.restore();
      // The lid: off, up and turning.
      const up = Math.max(0, popped) / CORK_MS;
      if (up < 1) {
        front.save();
        front.globalAlpha = alpha * Math.min(1, (1 - up) * 4);
        front.translate(x + side * unit * 1.3 * up, floor - size * 0.72 - unit * 4 * up + unit * 4 * up * up);
        front.rotate(side * up * 5);
        front.fillStyle = paper;
        front.beginPath();
        front.roundRect(-size * 0.48, -size * 0.2, size * 0.96, size * 0.22, size * 0.03);
        front.fill();
        front.fillStyle = ribbon;
        front.fillRect(-size * 0.08, -size * 0.2, size * 0.16, size * 0.22);
        front.strokeStyle = ribbon;
        front.lineWidth = size * 0.07;
        for (const k of [-1, 1]) {
          front.beginPath();
          front.ellipse(k * size * 0.15, -size * 0.29, size * 0.14, size * 0.08, k * -0.5, 0, Math.PI * 2);
          front.stroke();
        }
        front.restore();
      }
      front.globalAlpha = 1;
    };

    const gleam = (ms: number) => {
      const t = (ms - 20) / (best ? 560 : 380);
      const c = shine?.getContext("2d");
      if (!mask || !shine || !c || t <= 0 || t >= 1) return;
      const { width: w, height: h } = shine;
      c.globalCompositeOperation = "copy";
      c.drawImage(mask, 0, 0);
      c.globalCompositeOperation = "source-in";
      // A diagonal band, from the top left to the bottom right.
      const at = -0.35 + 1.7 * easeInOut(t);
      const band = c.createLinearGradient((at - 0.18) * h, (at - 0.18) * h * 0.6, (at + 0.18) * h, (at + 0.18) * h * 0.6);
      band.addColorStop(0, "rgba(255,255,255,0)");
      band.addColorStop(0.5, "rgba(255,255,255,0.75)");
      band.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = band;
      c.fillRect(0, 0, w, h);
      // The picture fills the cell.
      front.drawImage(shine, box.left - cx, box.top - cy, box.width, box.height);
    };

    const total = best ? BEST_MS : SOLVE_MS;
    let startedAt: number | null = null;
    let raf = 0;
    const end = () => {
      cancelAnimationFrame(raf);
      if (!best) cube?.setExplode(0);
      behind.canvas.remove();
      near.canvas.remove();
    };
    const frame = (now: number) => {
      startedAt ??= now;
      const ms = now - startedAt;
      if (ms >= total || !follow()) {
        end();
        setOver(true);
        return;
      }
      behind.ready();
      near.ready();
      gleam(ms);
      if (best) {
        fireworks(ms);
        for (const side of [-1, 1] as const) (season === "christmas" ? present : champagne)(ms, side);
      } else {
        streaks(ms);
        flying(ms);
        cube?.setExplode(PART * (ms < 850 ? easeOut((ms - PART_AT_MS) / 320) : 1 - easeInOut((ms - 850) / 500)));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return end;
    // Plays once, as it was when the solve ended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <span ref={spotRef} hidden />
      {best && !over && (
        <BestBanner {...best} maxWidth={bannerWidth} left={sideBySide ? "25%" : "50%"} />
      )}
    </>
  );
}
