/**
 * The seasonal look in the header: a hat on the logo's cube (SeasonalHat; at Easter a rabbit's ears), and
 * at Christmas a string of lights along the header's lower edge. The lights
 * change twice a second at most, and stand still while a timer runs.
 */

import { useEffect, useRef } from "react";
import type { Season } from "../logic/season";
import { isTiming } from "../services/timing";

export function SeasonalHat({ season }: { season: Season }) {
  return season === "christmas" ? (
    <svg viewBox="0 0 40 30" className="absolute -top-0.5 left-1.5 w-9 pointer-events-none" aria-hidden="true">
      <path d="M7 24C8 8 20 1 32 9C36 12 37 16 37 19C32 14 29 15 31 24Z" fill="#dc2626" />
      <path d="M29 9C32 13 32 17 31 24H26C28 17 28 12 24 7Z" fill="#a81b1b" />
      <circle cx="37" cy="20" r="3" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
      <rect x="4" y="21.5" width="30" height="6" rx="3" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
    </svg>
  ) : season === "easter" ? (
    <svg viewBox="0 0 40 34" className="absolute -top-2.5 left-2 w-8 pointer-events-none" aria-hidden="true">
      <g transform="rotate(-14 13 30)">
        <ellipse cx="13" cy="15" rx="5.5" ry="15" fill="#f5efe6" stroke="#bfb29f" strokeWidth="0.8" />
        <ellipse cx="13" cy="16" rx="2.6" ry="11" fill="#f4a8b8" />
      </g>
      <g transform="rotate(16 27 30)">
        <ellipse cx="27" cy="15" rx="5.5" ry="15" fill="#f5efe6" stroke="#bfb29f" strokeWidth="0.8" />
        <ellipse cx="27" cy="16" rx="2.6" ry="11" fill="#f4a8b8" />
      </g>
    </svg>
  ) : (
    <svg viewBox="0 0 30 34" className="absolute -top-1 left-3 w-6 pointer-events-none" aria-hidden="true">
      <path d="M15 5L25 29C19 32 11 32 5 29Z" fill="#7c3aed" />
      <path d="M12 12L20.5 17M8.5 20.5L23.5 25" stroke="#facc15" strokeWidth="2.6" />
      <circle cx="15" cy="5" r="3.6" fill="#facc15" />
      <circle cx="13" cy="27" r="1.5" fill="#f472b6" />
      <circle cx="17" cy="11" r="1.2" fill="#22d3ee" />
    </svg>
  );
}

const COLOURS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#f97316"];
const HEIGHT = 20;

export function HeaderLights() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let step = 0;
    const draw = () => {
      const w = canvas.clientWidth;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = HEIGHT * ratio;
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, w, HEIGHT);
      const bows = Math.max(3, Math.round(w / 150));
      const bow = w / bows;
      const y = (x: number) => 1 + 7 * Math.sin((Math.PI * (x % bow)) / bow);
      c.strokeStyle = "#3f6b4d";
      c.lineWidth = 1.2;
      c.beginPath();
      for (let x = 0; x <= w; x += 6) c.lineTo(x, y(x));
      c.stroke();
      const n = bows * 5;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * w) / n;
        const lit = (i + step) % 3 !== 0;
        c.fillStyle = COLOURS[i % COLOURS.length];
        if (lit) {
          c.globalAlpha = 0.22;
          c.beginPath();
          c.arc(x, y(x) + 4, 6.5, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = lit ? 1 : 0.35;
        c.beginPath();
        c.ellipse(x, y(x) + 4, 2.1, 3.1, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    };
    draw();
    const timer = setInterval(() => {
      if (calm.matches || isTiming() || document.hidden) return;
      step++;
      draw();
    }, 700);
    const size = new ResizeObserver(draw);
    size.observe(canvas);
    return () => {
      clearInterval(timer);
      size.disconnect();
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="absolute left-0 top-full w-full pointer-events-none" style={{ height: HEIGHT }} />;
}
