/**
 * The banner of a new best (SolveFinish): a satin ribbon bowed across the cube,
 * its ends folded behind it. As wide as the cube's view; unrolls and fades in
 * CSS (.best-banner).
 */

import { useId } from "react";

/** A line bowed as the ribbon is, `y` at its ends. */
const bow = (y: number, from = 62, to = 418) => `M${from} ${y} Q240 ${y - 34} ${to} ${y}`;
const BAND = "M62 50 Q240 16 418 50 L418 148 Q240 114 62 148 Z";
/** The left end, behind the band and lower; the right one is its mirror image. */
const TAIL = "M4 76 Q50 64 104 62 L104 160 Q50 162 4 174 L27 124 Z";
const FOLD = "M62 148 L104 139 L104 160 Z";
const MIRROR = "matrix(-1 0 0 1 480 0)";

export function BestBanner({ result, what, left, maxWidth }: { result: string; what: string; left: string; maxWidth: number }) {
  const id = useId();
  const ref = (name: string) => `url(#${id}${name})`;
  /** Printed into the cloth: a light edge under dark letters. */
  const line = (path: string, size: number, text: string, extra: { letterSpacing?: number; mono?: boolean; weight: number }) =>
    [
      { fill: "#fff3c4", opacity: 0.75, dy: 1.3 },
      { fill: "#3a2403", opacity: 1, dy: 0 },
    ].map(({ fill, opacity, dy }) => (
      <text
        key={dy}
        fill={fill}
        opacity={opacity}
        transform={`translate(0 ${dy})`}
        fontSize={size}
        fontWeight={extra.weight}
        letterSpacing={extra.letterSpacing}
        textAnchor="middle"
        style={extra.mono ? { fontFamily: "var(--font-mono, monospace)" } : undefined}
      >
        <textPath href={`#${id}${path}`} startOffset="50%">
          {text}
        </textPath>
      </text>
    ));

  return (
    <div role="status" className="best-banner" style={{ left, maxWidth }}>
      <span className="sr-only">
        New best: {result}, {what}
      </span>
      <svg viewBox="0 0 480 190" className="block w-full" aria-hidden>
        <defs>
          {/* Satin: light caught on the folds across the ribbon. */}
          <linearGradient id={`${id}satin`} x1="0" x2="1" y1="0" y2="0.12">
            <stop offset="0" stopColor="#a86c10" />
            <stop offset="0.07" stopColor="#e3a62c" />
            <stop offset="0.17" stopColor="#ffe49a" />
            <stop offset="0.27" stopColor="#efb83f" />
            <stop offset="0.38" stopColor="#dd9f2a" />
            <stop offset="0.5" stopColor="#ffdf8c" />
            <stop offset="0.62" stopColor="#f0ba44" />
            <stop offset="0.73" stopColor="#d99a26" />
            <stop offset="0.84" stopColor="#ffe08e" />
            <stop offset="0.94" stopColor="#dd9d28" />
            <stop offset="1" stopColor="#9f640d" />
          </linearGradient>
          <linearGradient id={`${id}tail`} x1="0" x2="1">
            <stop offset="0" stopColor="#d3922a" />
            <stop offset="0.35" stopColor="#f0c05a" />
            <stop offset="0.6" stopColor="#b97a1b" />
            <stop offset="1" stopColor="#6d420a" />
          </linearGradient>
          {/* Rounded over its height: lit from above, darker under. */}
          <linearGradient id={`${id}round`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
            <stop offset="0.3" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="0.6" stopColor="#5a3300" stopOpacity="0" />
            <stop offset="1" stopColor="#5a3300" stopOpacity="0.42" />
          </linearGradient>
          <pattern id={`${id}weave`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
            <path d="M0 0H3" stroke="#6b3f00" strokeOpacity="0.13" />
          </pattern>
          <path id={`${id}title`} d={bow(77)} />
          <path id={`${id}result`} d={bow(114)} />
          <path id={`${id}what`} d={bow(134)} />
        </defs>

        {["", MIRROR].map((side) => (
          <g key={side} transform={side || undefined}>
            <path d={TAIL} transform="translate(2 7)" fill="#000" opacity="0.28" />
            <path d={TAIL} fill={ref("tail")} />
            <path d={TAIL} fill={ref("round")} />
            <path d={TAIL} fill={ref("weave")} />
            <path d="M14 84 Q56 73 104 71 M14 165 Q56 154 104 151" fill="none" stroke="#fff0bd" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="5 3.5" />
            <path d={FOLD} fill="#4c2c04" />
          </g>
        ))}

        <path d={BAND} transform="translate(0 7)" fill="#000" opacity="0.3" />
        <path d={BAND} fill={ref("satin")} />
        <path d={BAND} fill={ref("round")} />
        <path d={BAND} fill={ref("weave")} />
        {/* The hems, stitched. */}
        <path d={bow(50.8)} fill="none" stroke="#fff6d5" strokeOpacity="0.85" strokeWidth="1.6" />
        <path d={bow(147.2)} fill="none" stroke="#7d4a08" strokeOpacity="0.8" strokeWidth="1.6" />
        <path d={bow(57)} fill="none" stroke="#8a560c" strokeOpacity="0.7" strokeWidth="1.3" strokeDasharray="6 4" />
        <path d={bow(141)} fill="none" stroke="#8a560c" strokeOpacity="0.7" strokeWidth="1.3" strokeDasharray="6 4" />

        {line("title", 15, "★ NEW BEST ★", { letterSpacing: 3.5, weight: 800 })}
        {line("result", 39, result, { mono: true, weight: 800 })}
        {line("what", 14.5, what, { weight: 700 })}
      </svg>
    </div>
  );
}
