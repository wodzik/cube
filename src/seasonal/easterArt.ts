/** The Easter look's pictures, as SVG: drawn for the app, no files to load. Everything faces right. */

const FUR = "#f5efe6";
const SHADE = "#e6dccd";
const LINE = "#bfb29f";
const PINK = "#f4a8b8";
const DARK = "#1f2937";
const YELLOW = "#fde047";
const DEEP_YELLOW = "#f5c518";
const ORANGE = "#f97316";

const ear = (x: number, y: number, turn: number, far = false) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><ellipse cx="0" cy="-19" rx="7" ry="21" fill="${far ? SHADE : FUR}" stroke="${LINE}" stroke-width="1"/>${far ? "" : `<ellipse cx="0" cy="-18" rx="3.2" ry="15" fill="${PINK}"/>`}</g>`;

const face = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="17" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  <circle cx="${x + 7}" cy="${y + 6}" r="8.5" fill="#fbf7f1"/>
  <circle cx="${x + 6}" cy="${y - 4}" r="2.7" fill="${DARK}"/><circle cx="${x + 6.9}" cy="${y - 4.9}" r="0.9" fill="#fff"/>
  <path d="M${x + 14.5} ${y + 1.5}l4 0l-2 3z" fill="${PINK}"/>
  <path d="M${x + 16.5} ${y + 4.5}q-2.5 4 -6 2.5" fill="none" stroke="${LINE}" stroke-width="1" stroke-linecap="round"/>
  <path d="M${x + 12} ${y + 5}l-13 -2M${x + 12} ${y + 7}l-12 3" stroke="${LINE}" stroke-width="0.6" stroke-linecap="round"/>`;

/** A rabbit sitting up. */
export const bunny = `<svg viewBox="0 0 92 112">
  ${ear(50, 36, 14, true)}
  <circle cx="13" cy="90" r="8.5" fill="#ffffff" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="40" cy="80" rx="26" ry="28" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="31" cy="90" rx="17" ry="15" fill="${SHADE}"/>
  <ellipse cx="34" cy="105" rx="15" ry="5" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="60" cy="103" rx="8" ry="4.5" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  ${face(52, 50)}
  ${ear(42, 36, -8)}
</svg>`;

/** A rabbit on its way: in the air (0), landed (1). */
export function hopper(step: 0 | 1): string {
  if (step === 0)
    return `<svg viewBox="0 0 128 84">
  <g transform="translate(92 34) rotate(-58)">${ear(4, 0, 14, true)}</g>
  <circle cx="20" cy="46" r="7.5" fill="#ffffff" stroke="${LINE}" stroke-width="1"/>
  <path d="M26 54l-20 12" stroke="${FUR}" stroke-width="9" stroke-linecap="round"/>
  <g transform="rotate(-12 58 46)"><ellipse cx="58" cy="46" rx="33" ry="16" fill="${FUR}" stroke="${LINE}" stroke-width="1"/></g>
  <path d="M82 50l22 12" stroke="${FUR}" stroke-width="7" stroke-linecap="round"/>
  ${face(92, 34)}
  <g transform="translate(92 34) rotate(-58)">${ear(-4, 0, -6)}</g>
</svg>`;
  return `<svg viewBox="0 0 128 84">
  ${ear(88, 30, 20, true)}
  <circle cx="24" cy="60" r="7.5" fill="#ffffff" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="54" cy="56" rx="27" ry="21" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="42" cy="66" rx="16" ry="12" fill="${SHADE}"/>
  <ellipse cx="46" cy="78" rx="16" ry="4.5" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  <ellipse cx="80" cy="77" rx="8" ry="4" fill="${FUR}" stroke="${LINE}" stroke-width="1"/>
  ${face(88, 44)}
  ${ear(80, 30, -2)}
</svg>`;
}

/** A duckling, one of two steps of its waddle. */
export function duckling(step: 0 | 1): string {
  const feet = step === 0 ? [[17, 0], [27, -3]] : [[19, -3], [25, 0]];
  return `<svg viewBox="0 0 52 50">
  ${feet.map(([x, up]) => `<path d="M${x} 36l0 ${9 + up}" stroke="${ORANGE}" stroke-width="2" stroke-linecap="round"/><path d="M${x - 1} ${45 + up}l7 0l-2 -3z" fill="${ORANGE}"/>`).join("")}
  <path d="M8 26l-7 -8l10 3z" fill="${DEEP_YELLOW}"/>
  <ellipse cx="22" cy="30" rx="15" ry="11" fill="${YELLOW}" stroke="${DEEP_YELLOW}" stroke-width="1"/>
  <ellipse cx="18" cy="30" rx="8" ry="5.5" fill="${DEEP_YELLOW}"/>
  <circle cx="35" cy="16" r="9.5" fill="${YELLOW}" stroke="${DEEP_YELLOW}" stroke-width="1"/>
  <path d="M43 13.5l8.5 3.5l-8.5 3.5z" fill="${ORANGE}"/>
  <circle cx="38" cy="13.5" r="1.6" fill="${DARK}"/><circle cx="38.5" cy="13" r="0.5" fill="#fff"/>
  <path d="M31 7q2 -5 5 -3" fill="none" stroke="${DEEP_YELLOW}" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;
}
