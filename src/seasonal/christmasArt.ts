/** The Christmas look's pictures, as SVG: drawn for the app, no files to load. Everything faces right. */

const RED = "#dc2626";
const DARK_RED = "#a81b1b";
const FUR = "#f8fafc";
const SKIN = "#f2c09a";

/** A solved cube seen from its corner, its middle at x, y. */
export function cube(x: number, y: number, r: number): string {
  const p = (a: number, k = 1): [number, number] => [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
  const d = Math.PI / 6;
  const face = (a: number, b: number, color: string) => {
    const [ax, ay] = [Math.cos(a) * r, Math.sin(a) * r];
    const [bx, by] = [Math.cos(b) * r, Math.sin(b) * r];
    let out = "";
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const at = (u: number, v: number) => `${(x + (ax * u + bx * v) / 3).toFixed(2)},${(y + (ay * u + by * v) / 3).toFixed(2)}`;
        out += `<polygon points="${at(i + 0.08, j + 0.08)} ${at(i + 0.92, j + 0.08)} ${at(i + 0.92, j + 0.92)} ${at(i + 0.08, j + 0.92)}" fill="${color}"/>`;
      }
    return out;
  };
  const outline = [0, 1, 2, 3, 4, 5].map((i) => p(d + (i * Math.PI) / 3).map((v) => v.toFixed(2)).join(",")).join(" ");
  return `<polygon points="${outline}" fill="#0b0f19" stroke="#0b0f19" stroke-width="${(r * 0.1).toFixed(2)}" stroke-linejoin="round"/>${face(-Math.PI + d, -d, "#f8fafc")}${face(Math.PI / 2, -Math.PI + d, "#22c55e")}${face(Math.PI / 2, -d, "#ef4444")}`;
}

/** Santa from the waist up, his middle at 0, 0. */
const bust = `
  <path d="M-13 14C-14 0 -8 -7 0 -7C9 -7 14 1 13 14Z" fill="${RED}"/>
  <circle cx="2" cy="-14" r="8.5" fill="${SKIN}"/>
  <path d="M-6.5 -14C-7 -2 2 3 9 -2C12 -5 12 -10 10.5 -12.5C7 -9 1 -9.5 -2 -14Z" fill="${FUR}"/>
  <circle cx="10" cy="-13.5" r="2" fill="#e8927c"/>
  <circle cx="6" cy="-16.5" r="1.1" fill="#1f2937"/>
  <path d="M-7 -18C-6 -30 6 -31 10 -19Z" fill="${RED}"/>
  <path d="M-1 -27C-9 -30 -14 -25 -15 -18" fill="none" stroke="${RED}" stroke-width="5" stroke-linecap="round"/>
  <circle cx="-15" cy="-16.5" r="3.6" fill="${FUR}"/>
  <rect x="-9" y="-21.5" width="21" height="5" rx="2.5" fill="${FUR}"/>`;

/** One of two steps of a gallop. */
function reindeer(x: number, step: 0 | 1, nose: string): string {
  const legs = step
    ? ["M-14 4L-24 14L-30 12", "M-11 5L-16 17L-23 20", "M11 4L23 9L31 5", "M8 5L17 16L25 17"]
    : ["M-14 4L-15 15L-22 21", "M-11 5L-7 16L-11 23", "M11 4L15 15L10 22", "M8 5L5 15L-1 20"];
  return `<g transform="translate(${x} 48)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${legs.map((d, i) => `<path d="${d}" stroke="${i % 2 ? "#7c4a21" : "#8f5a2b"}" stroke-width="3.4"/>`).join("")}
    <path d="M-15 1C-20 -1 -20 -5 -18 -7" stroke="#f1e4d3" stroke-width="3.5"/>
    <ellipse cx="-1" cy="0" rx="16" ry="8" fill="#a0662f"/>
    <path d="M10 -2L18 -17" stroke="#a0662f" stroke-width="8"/>
    <path d="M17 -19L27 -16" stroke="#a0662f" stroke-width="7.5"/>
    <path d="M15 -22L10 -26" stroke="#8f5a2b" stroke-width="3"/>
    <path d="M17 -23L13 -36M15 -30L7 -34M14 -34L18 -41M20 -23L24 -35M22 -29L30 -33M23.5 -33L20 -40" stroke="#d9b98c" stroke-width="2"/>
    <circle cx="20" cy="-20" r="1.2" fill="#111827"/>
    <circle cx="30.5" cy="-15.5" r="2.6" fill="${nose}"/>
    <path d="M7 -8L14 6" stroke="${RED}" stroke-width="2.6"/><circle cx="11" cy="0" r="1.7" fill="#facc15"/>
  </g>`;
}

/** Santa in his sleigh behind three reindeer. */
export const sleigh = (step: 0 | 1): string => `<svg viewBox="0 0 300 92">
  <path d="M84 47C120 40 190 40 262 45" fill="none" stroke="#c89b3c" stroke-width="1.4"/>
  ${reindeer(140, step, "#3b2413")}${reindeer(196, step ? 0 : 1, "#3b2413")}${reindeer(252, step, "#ef4444")}
  <path d="M8 34C2 20 14 12 24 20C34 28 30 44 22 50Z" fill="#8b5e34"/>
  <path d="M12 22C16 16 24 18 26 24" fill="none" stroke="#6b4423" stroke-width="2"/>
  ${cube(17, 15, 7)}${cube(29, 21, 6)}
  <g transform="translate(56 44)">${bust}<path d="M4 3L24 2" stroke="${DARK_RED}" stroke-width="6.5" stroke-linecap="round"/><circle cx="26" cy="2" r="3.6" fill="#14532d"/></g>
  <path d="M6 40C4 62 18 70 34 70H76C92 70 98 58 94 44C92 38 86 40 87 45C88 52 84 54 76 52C62 48 40 54 30 46C22 40 14 30 6 40Z" fill="${RED}"/>
  <path d="M8 44C8 60 20 66 34 66H76C88 66 94 58 92 46" fill="none" stroke="#facc15" stroke-width="2"/>
  <path d="M28 70L26 80M70 70L72 80" stroke="#c89b3c" stroke-width="3"/>
  <path d="M10 81H86C98 81 104 74 102 66" fill="none" stroke="#e2b04a" stroke-width="3.6" stroke-linecap="round"/>
</svg>`;

/** Santa on foot with his sack, one of two steps. */
export const walker = (step: 0 | 1): string => `<svg viewBox="0 0 76 100">
  <path d="M8 42C0 22 18 10 30 24C38 34 34 54 24 58C14 60 10 52 8 42Z" fill="#8b5e34"/>
  <path d="M26 24L31 16" stroke="#6b4423" stroke-width="4" stroke-linecap="round"/>
  ${cube(17, 36, 8)}
  ${step ? `<path d="M36 72L26 92M44 72L54 91" stroke="${DARK_RED}" stroke-width="10" stroke-linecap="round"/><path d="M25 95H33M54 95H62" stroke="#111827" stroke-width="8" stroke-linecap="round"/>` : `<path d="M38 72L37 92M43 72L44 91" stroke="${DARK_RED}" stroke-width="10" stroke-linecap="round"/><path d="M36 95H44M44 95H52" stroke="#111827" stroke-width="8" stroke-linecap="round"/>`}
  <path d="M22 76C22 54 28 40 40 40C53 40 58 56 58 76Z" fill="${RED}"/>
  <rect x="21" y="73" width="38" height="6" rx="3" fill="${FUR}"/>
  <path d="M23.5 62H57" stroke="#111827" stroke-width="5"/><rect x="38" y="58.5" width="8" height="7" rx="1.5" fill="none" stroke="#facc15" stroke-width="2"/>
  <g transform="translate(40 45)">${bust.slice(bust.indexOf("<circle"))}</g>
  <path d="M44 50L36 40L31 28" fill="none" stroke="${DARK_RED}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="31" cy="26" r="4" fill="#14532d"/>
</svg>`;

/** A snowman: three balls, a top hat, a carrot, a scarf, stick arms — one holding a cube. */
export const snowman = `<svg viewBox="0 0 120 150">
  <defs>
    <radialGradient id="s" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#e6eef8"/><stop offset="1" stop-color="#b9cbe0"/></radialGradient>
  </defs>
  <g stroke="#6b4423" stroke-width="3.5" stroke-linecap="round" fill="none"><path d="M40 80L14 62M20 66L12 74"/><path d="M80 80L104 60M98 65L108 70"/></g>
  <circle cx="60" cy="116" r="32" fill="url(#s)"/>
  <circle cx="60" cy="76" r="23" fill="url(#s)"/>
  <circle cx="60" cy="44" r="17" fill="url(#s)"/>
  <path d="M43 56C54 63 66 63 77 56L78 63C66 70 54 70 42 63Z" fill="${RED}"/>
  <path d="M70 62L76 84L67 86L64 65Z" fill="${DARK_RED}"/>
  <rect x="45" y="8" width="30" height="21" rx="2" fill="#1f2937"/><rect x="39" y="27" width="42" height="5" rx="2.5" fill="#1f2937"/><rect x="45" y="22" width="30" height="5" fill="${RED}"/>
  <circle cx="54" cy="40" r="2.3" fill="#1f2937"/><circle cx="66" cy="40" r="2.3" fill="#1f2937"/>
  <path d="M60 44L78 48L60 50Z" fill="#f97316"/>
  <path d="M52 53C57 57 63 57 68 53" stroke="#1f2937" stroke-width="1.8" stroke-linecap="round" stroke-dasharray=".1 4" fill="none"/>
  <circle cx="60" cy="72" r="2.4" fill="#1f2937"/><circle cx="60" cy="84" r="2.4" fill="#1f2937"/><circle cx="60" cy="110" r="2.4" fill="#1f2937"/>
  ${cube(106, 54, 10)}
</svg>`;

/** The tree without its lights (they're drawn over it, by the scene). */
export const tree = `<svg viewBox="0 0 200 290">
  <defs>
    <linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#0f5132"/><stop offset=".55" stop-color="#1c7a48"/><stop offset="1" stop-color="#0c4129"/></linearGradient>
  </defs>
  <rect x="88" y="240" width="24" height="34" fill="#6b4423"/>
  <path d="M100 118C122 168 152 206 186 238C172 252 156 240 146 248C132 258 118 246 100 254C82 246 68 258 54 248C44 240 28 252 14 238C48 206 78 168 100 118Z" fill="url(#g)"/>
  <path d="M100 72C118 116 142 150 168 178C156 190 144 180 134 187C122 196 112 186 100 193C88 186 78 196 66 187C56 180 44 190 32 178C58 150 82 116 100 72Z" fill="url(#g)"/>
  <path d="M100 26C112 66 130 96 150 118C140 129 130 121 122 127C114 134 108 127 100 132C92 127 86 134 78 127C70 121 60 129 50 118C70 96 88 66 100 26Z" fill="url(#g)"/>
  <g fill="${FUR}" opacity=".92">
    <path d="M150 118C142 124 134 116 126 120C134 112 138 106 139 105Z"/><path d="M50 118C58 122 64 116 72 118C66 110 62 106 61 105Z"/>
    <path d="M168 178C158 185 150 176 140 180C148 171 153 164 154 163Z"/><path d="M32 178C42 183 50 176 58 178C52 170 47 164 46 163Z"/>
    <path d="M186 238C174 247 164 236 152 241C162 231 169 223 170 222Z"/><path d="M14 238C26 246 36 237 46 240C38 231 31 223 30 222Z"/>
    <path d="M100 26C94 46 90 54 87 60C94 56 98 60 104 55C109 60 112 57 113 60C108 50 104 40 100 26Z"/>
  </g>
  <g fill="none" stroke="#f0c75e" stroke-width="2.4" opacity=".85"><path d="M66 98C84 112 116 112 134 98"/><path d="M52 154C78 174 124 174 148 154"/><path d="M38 212C72 236 130 236 162 212"/></g>
  ${cube(100, 20, 16)}
  <g transform="translate(26 250)"><rect width="40" height="32" rx="3" fill="#2563eb"/><path d="M20 0V32M0 12H40" stroke="#facc15" stroke-width="5"/><path d="M20 0C8 -14 4 0 20 0C36 0 32 -14 20 0Z" fill="none" stroke="#facc15" stroke-width="3.5"/></g>
  <g transform="translate(132 258)"><rect width="46" height="24" rx="3" fill="#dc2626"/><path d="M23 0V24M0 10H46" stroke="${FUR}" stroke-width="5"/><path d="M23 0C11 -13 7 0 23 0C39 0 35 -13 23 0Z" fill="none" stroke="${FUR}" stroke-width="3.5"/></g>
  <g transform="translate(74 266)"><rect width="26" height="18" rx="2.5" fill="#f97316"/><path d="M13 0V18M0 8H26" stroke="${FUR}" stroke-width="3.5"/></g>
</svg>`;

/** The lights' places on the tree (in its 200 × 290). */
export const TREE_LIGHTS: readonly (readonly [number, number])[] = [
  [100, 62], [88, 84], [113, 86], [76, 107], [100, 109], [125, 107],
  [97, 143], [77, 150], [121, 148], [58, 164], [86, 170], [113, 171], [142, 164],
  [100, 205], [73, 208], [128, 207], [47, 222], [66, 230], [96, 234], [128, 231], [154, 222],
];
