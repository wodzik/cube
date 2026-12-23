/**
 * The app's name as a picture: "(another)" scribbled in by hand over CUBE
 * TRAINER, a letter on each sticker. Drawn as strokes (no font to load). The
 * versions not used are in docs/logo.
 */

const W = "#f8fafc";
const Y = "#facc15";
const G = "#22c55e";
const B = "#3b82f6";
const R = "#ef4444";
const O = "#f97316";

/** Letters 20 high: width, strokes. */
const GLYPHS: Record<string, [number, string]> = {
  A: [14, "M1.5 18L7 2L12.5 18M3.8 12.5H10.2"],
  B: [12, "M2 2V18M2 2H6.5A3.9 3.9 0 0 1 6.5 9.8H2M6.5 9.8A4.1 4.1 0 0 1 6.5 18H2"],
  C: [13, "M12 4.6A7.6 7.6 0 1 0 12 15.4"],
  E: [11, "M10 2H2V18H10M2 10H8.5"],
  I: [4, "M2 2V18"],
  N: [13, "M2 18V2L11 18V2"],
  R: [13, "M2 18V2H7A4.2 4.2 0 0 1 7 10.4H2M6.5 10.4L11.5 18"],
  T: [13, "M1.5 2H11.5M6.5 2V18"],
  U: [13, "M2 2V11.5A4.6 4.6 0 0 0 11 11.5V2"],
};

const LETTERS: [string, string, number][] = [
  ["C", R, -5],
  ["U", W, 3],
  ["B", B, -2],
  ["E", Y, 4],
  ["T", G, -4],
  ["R", O, 3],
  ["A", W, -3],
  ["I", R, 5],
  ["N", B, -3],
  ["E", G, 3],
  ["R", Y, -5],
];

/** A sticker, and the way to the next. */
const TILE = 19;
const STEP = 20.5;
const WORD_GAP = 6;

/** "(another)" by hand, about 7 high to the x-height. */
const SCRIBBLE =
  "M4 -4C0 0 0 9 4 13 M13 3C9 1 6.5 4 7.5 7.5C8.5 10 12.5 8 13 3.5C12.8 6 13 8.5 15 8.5 M18 3L18 8.8M18 5.5C19.5 2.5 23 2.5 23 5.5L23 8.8 M29 3C25.5 3 25.8 8.8 29 8.8C32.3 8.8 32.3 3 29 3 M36.5 -2.5L36 7C36 9 38 9 39 8M33.8 2.3L39 1.8 M42 -4L42 8.8M42 5.5C43.5 2.5 47 2.5 47 5.5L47 8.8 M50 6C53 6 55 5 54 3.5C52.5 2 49.5 3.5 50 6.5C50.5 9.3 53.5 9 55 7.8 M58 3L58 8.8M58 5.5C59 3.5 60.5 2.7 62 3.3 M64.5 -4C68.5 0 68.5 9 64.5 13";

const PLACES = LETTERS.map((_, i) => 3 + i * STEP + (i > 3 ? WORD_GAP : 0));
const WIDTH = PLACES[PLACES.length - 1] + TILE + 3;

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox={`0 -2 ${WIDTH} 44`} className={className} role="img" aria-label="(another) Cube trainer" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={SCRIBBLE} transform="translate(6 7.5) rotate(-5)" stroke="currentColor" strokeWidth="1.7" />
      {LETTERS.map(([letter, colour, tilt], i) => {
        const [width, strokes] = GLYPHS[letter];
        return (
          <g key={i} transform={`translate(${PLACES[i]} 18) rotate(${tilt} ${TILE / 2} 10)`}>
            {/* The edge: for the white sticker on the light theme. */}
            <rect width={TILE} height="20" rx="4" fill={colour} stroke="#0a0a0a" strokeOpacity="0.2" strokeWidth="0.6" />
            <path d={strokes} transform={`translate(${TILE / 2 - width * 0.31} 3.8) scale(0.62)`} stroke="#0a0a0a" strokeWidth="5" />
          </g>
        );
      })}
    </svg>
  );
}
