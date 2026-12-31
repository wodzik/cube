/**
 * The New Year look: a city at night along the window's bottom edge with
 * fireworks far over it — one more where an empty place of the page is
 * clicked —, champagne that pops when clicked, and on 31 December a clock
 * counting down to midnight, with a big show then. While a timer runs nothing
 * new goes up; a midnight that comes meanwhile is celebrated after it.
 */

import { cube } from "./christmasArt";
import { type Scene, type Stage, between, sprite } from "./stage";

const COLOURS = ["#ef4444", "#facc15", "#22c55e", "#60a5fa", "#f97316", "#f8fafc", "#e879f9"];
const SHOW_S = 22;

interface Rocket {
  x: number;
  y: number;
  from: number;
  t: number;
  rise: number;
  size: number;
  colours: [string, string];
  strength: number;
  seed: number;
}
interface House {
  x: number;
  w: number;
  h: number;
  roof: 0 | 1 | 2 | 3;
  windows: { x: number; y: number; on: boolean }[];
}
interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  cork?: true;
}

const champagne = `<svg viewBox="0 0 150 170">
  <defs><linearGradient id="b" x1="0" x2="1"><stop offset="0" stop-color="#0a2417"/><stop offset=".3" stop-color="#3b8159"/><stop offset=".55" stop-color="#143f28"/><stop offset="1" stop-color="#071a10"/></linearGradient>
  <linearGradient id="f" x1="0" x2="1"><stop offset="0" stop-color="#9a6a17"/><stop offset=".35" stop-color="#ffe9a6"/><stop offset="1" stop-color="#94631a"/></linearGradient></defs>
  <path d="M10 168V96C10 72 24 66 25 44V24H39V44C40 66 54 72 54 96V168Q32 172 10 168Z" fill="url(#b)"/>
  <path d="M25 22H39V46C40 58 46 66 50 76Q32 86 14 76C18 66 24 58 25 46Z" fill="url(#f)"/><rect x="23" y="22" width="18" height="5" rx="2" fill="#e2b04a"/>
  <rect x="10" y="104" width="44" height="42" fill="#fbf3dc"/>${cube(32, 125, 15)}
  <g id="glasses">${[82, 122].map((x) => `<path d="M${x - 10} 74C${x - 11} 108 ${x - 6} 122 ${x} 124C${x + 6} 122 ${x + 11} 108 ${x + 10} 74Z" fill="#e5eefb" fill-opacity=".22" stroke="#e5eefb" stroke-width="1.6"/><path d="M${x - 10} 88C${x - 10} 110 ${x - 5} 120 ${x} 121C${x + 5} 120 ${x + 10} 110 ${x + 10} 88Z" fill="#f6c453" fill-opacity=".85"/><path d="M${x} 124V164M${x - 11} 166H${x + 11}" stroke="#e5eefb" stroke-width="2.4" stroke-linecap="round"/>`).join("")}</g>
</svg>`;
/** In the picture's 150 × 170: the bottle's mouth, the glasses' middles. */
const MOUTH = [32, 21];
const GLASSES = [82, 122];

const uneven = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const easeOut = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

export function newYear(now: () => Date = () => new Date()): Scene & { end: () => void } {
  let houses: House[] = [];
  let rockets: Rocket[] = [];
  let drops: Drop[] = [];
  let next = 1;
  let time = 0;
  let stage: Stage | null = null;
  let bottle = sprite(champagne, 120);
  /** Since the cork went (s); null: it's in. */
  let popped: number | null = null;
  const year = now().getFullYear();
  let show: number | null = null;
  let celebrated = false;
  let sign: HTMLElement | null = null;

  const launch = (s: Stage, x: number, y: number, size: number, strength: number, from = s.h - 40) => {
    const a = Math.floor(Math.random() * COLOURS.length);
    rockets.push({ x, y, from, t: 0, rise: between(0.6, 0.9), size, strength, colours: [COLOURS[a], COLOURS[(a + 1 + Math.floor(Math.random() * 5)) % COLOURS.length]], seed: Math.random() * 1000 });
  };
  const bottleAt = (s: Stage) => ({ x: s.w - bottle.w - (s.small ? 2 : 24), y: s.h - bottle.h - 4 });
  const pop = () => {
    popped = 0;
    if (!stage) return;
    const at = bottleAt(stage);
    const k = bottle.h / 170;
    drops.push({ x: at.x + MOUTH[0] * k, y: at.y + MOUTH[1] * k, vx: -90, vy: -620, r: 5 * k + 1, life: 2.2, cork: true });
  };

  const drawCity = (c: CanvasRenderingContext2D, s: Stage) => {
    c.globalAlpha = s.ground;
    for (const b of houses) {
      const y = s.h - b.h;
      c.fillStyle = s.light ? "#cfd6e2" : "#171b26";
      c.beginPath();
      if (b.roof === 1) c.moveTo(b.x, y), c.lineTo(b.x + b.w / 2, y - b.w * 0.45), c.lineTo(b.x + b.w, y);
      else if (b.roof === 2) c.arc(b.x + b.w / 2, y, b.w / 2, Math.PI, 0);
      else c.rect(b.x, y - 1, b.w, 2);
      c.fill();
      c.fillRect(b.x, y, b.w, b.h);
      if (b.roof === 3) c.fillRect(b.x + b.w / 2 - 1, y - 20, 2, 20);
      for (const w of b.windows) {
        c.fillStyle = w.on ? (s.light ? "#f2b632" : "#f7cf72") : s.light ? "#bcc5d4" : "#222838";
        c.fillRect(b.x + w.x, y + w.y, 4, 5);
      }
    }
    c.globalAlpha = 1;
  };

  const drawRocket = (c: CanvasRenderingContext2D, s: Stage, r: Rocket) => {
    c.lineCap = "round";
    if (r.t < r.rise) {
      const y = (t: number) => r.from + (r.y - r.from) * easeOut(t / r.rise);
      c.strokeStyle = r.colours[0];
      c.globalAlpha = 0.6 * r.strength;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(r.x, y(Math.max(0, r.t - 0.12)));
      c.lineTo(r.x, y(r.t));
      c.stroke();
      return;
    }
    const t = (r.t - r.rise) / 1.7;
    const sparks = Math.round(s.small ? 26 : 38);
    for (let i = 0; i < sparks; i++) {
      const angle = ((i + uneven(r.seed + i) * 0.7) / sparks) * Math.PI * 2;
      const reach = r.size * (0.4 + 0.6 * uneven(r.seed + i + 0.5));
      const at = (k: number): [number, number] => [r.x + Math.cos(angle) * reach * easeOut(k * 1.1), r.y + Math.sin(angle) * reach * easeOut(k * 1.1) + r.size * 0.42 * k * k];
      const twinkle = t > 0.5 ? 0.5 + 0.5 * Math.sin(r.t * 34 + i * 7) : 1;
      c.strokeStyle = r.colours[i % 2];
      const line = (width: number, alpha: number) => {
        c.globalAlpha = alpha * (1 - t) ** 0.8 * twinkle * r.strength;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(...at(Math.max(0, t - 0.05 - 0.09 * t)));
        c.lineTo(...at(t));
        c.stroke();
      };
      line(5, 0.2);
      line(1.8, 1);
    }
  };

  const drawClock = (c: CanvasRenderingContext2D, s: Stage) => {
    const d = now();
    if (d.getMonth() !== 11 || d.getDate() !== 31) return;
    const left = Math.max(0, Math.ceil((new Date(d.getFullYear() + 1, 0, 1).getTime() - d.getTime()) / 1000));
    const two = (n: number) => String(n).padStart(2, "0");
    c.globalAlpha = s.ground * 0.9;
    // Beside the bottle, at the bottom right: the bottom left is under the list of solves.
    c.textAlign = "right";
    c.textBaseline = "alphabetic";
    const x = bottleAt(s).x - (s.small ? 6 : 14);
    const y = s.h - (s.small ? 14 : 22);
    const size = s.small ? 24 : 34;
    const time = `${two(Math.floor(left / 3600))}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
    c.font = `700 ${size}px 'JetBrains Mono', ui-monospace, monospace`;
    // A plate under it: the skyline's lit windows are behind.
    const wide = c.measureText(time).width;
    c.fillStyle = s.light ? "rgba(255,255,255,.82)" : "rgba(10,10,10,.78)";
    c.beginPath();
    c.roundRect(x - wide - 10, y - size - 22, wide + 20, size + 32, 10);
    c.fill();
    c.fillStyle = s.light ? "#b45309" : "#facc15";
    c.fillText(time, x, y);
    c.fillStyle = s.light ? "#525252" : "#a3a3a3";
    c.font = `600 ${s.small ? 12 : 14}px Inter, system-ui, sans-serif`;
    c.fillText(`${d.getFullYear() + 1} in`, x, y - size - 2);
    c.globalAlpha = 1;
  };

  const celebrate = () => {
    celebrated = true;
    show = 0;
    pop();
    sign = document.createElement("div");
    sign.setAttribute("role", "status");
    sign.className = "new-year-sign";
    sign.textContent = `Happy New Year ${now().getFullYear()}!`;
    document.body.append(sign);
  };

  return {
    end: () => sign?.remove(),
    resize(s) {
      stage = s;
      bottle = sprite(champagne, Math.round(Math.min(s.small ? 84 : 130, s.h * 0.2)));
      houses = [];
      const tall = s.small ? 62 : 100;
      for (let x = -6, i = 0; x < s.w; i++) {
        const w = 26 + Math.floor(uneven(i + 3.3) * 34);
        const h = Math.round(tall * (0.3 + 0.7 * uneven(i + 0.7)));
        const windows: House["windows"] = [];
        for (let wy = 8; wy < h - 6; wy += 11) for (let wx = 5; wx < w - 6; wx += 9) windows.push({ x: wx, y: wy, on: uneven(i * 31 + wx * 7 + wy) > 0.62 });
        houses.push({ x, w, h, roof: Math.floor(uneven(i + 9.1) * 4) as House["roof"], windows });
        x += w + (uneven(i + 5) > 0.7 ? 5 : 0);
      }
    },
    click(x, y) {
      if (!stage) return;
      const at = bottleAt(stage);
      if (stage.ground > 0.5 && x > at.x && y > at.y && x < at.x + bottle.w) {
        if (popped === null || popped > 3) pop();
        return;
      }
      if (rockets.length < 14) launch(stage, x, y, stage.small ? 90 : 150, 0.95);
    },
    frame(c, s, dt) {
      stage = s;
      time += dt;
      const today = now();
      if (!celebrated && !s.timing && !s.still && today.getFullYear() > year && today.getMonth() === 0 && today.getDate() === 1) celebrate();
      if (show !== null) {
        show += dt;
        // Over, or a solve begins under it.
        if (show > SHOW_S || s.timing) {
          show = null;
          sign?.remove();
          sign = null;
        }
      }

      // Far away and pale; at midnight many, and near.
      next -= dt;
      if (next <= 0 && !s.timing && !s.still && rockets.length < 14) {
        const big = show !== null;
        launch(s, between(0.05, 0.95) * s.w, between(big ? 0.15 : 0.3, big ? 0.6 : 0.72) * s.h, between(0.6, 1.1) * (s.small ? 60 : 95) * (big ? 1.6 : 1), big ? 0.95 : 0.5);
        next = big ? between(0.12, 0.35) : between(1.6, 4);
      }
      rockets = rockets.filter((r) => r.t < r.rise + 1.7);
      for (const r of rockets) {
        r.t += dt;
        if (s.timing) r.strength *= 1 - Math.min(1, dt * 3);
        if (r.t < r.rise + 1.7) drawRocket(c, s, r);
      }
      c.globalAlpha = 1;

      if (!s.still && !s.timing && Math.random() < dt * 1.5) {
        const b = houses[Math.floor(Math.random() * houses.length)];
        const w = b?.windows[Math.floor(Math.random() * b.windows.length)];
        if (w) w.on = !w.on;
      }
      drawCity(c, s);
      drawClock(c, s);

      const at = bottleAt(s);
      const k = bottle.h / 170;
      c.globalAlpha = s.ground;
      if (bottle.image.complete) c.drawImage(bottle.image, at.x, at.y, bottle.w, bottle.h);
      const [mx, my] = [at.x + MOUTH[0] * k, at.y + MOUTH[1] * k];
      if (popped === null || popped > 6) {
        popped = null;
        c.fillStyle = "#d9ab70";
        c.beginPath();
        c.roundRect(mx - 7 * k, my - 13 * k, 14 * k, 14 * k, 4 * k);
        c.fill();
      } else {
        popped += dt;
        if (popped < 1.8) {
          const force = 1 - popped / 2.4;
          for (let i = 0; i < 5; i++) if (drops.length < 260) drops.push({ x: mx, y: my, vx: between(-70, 60) * force, vy: -between(230, 430) * force, r: between(0.9, 2.4), life: 1.5 });
        }
      }
      // Bubbles in the glasses.
      c.fillStyle = "#fff7db";
      for (let i = 0; i < 10; i++) {
        const up = (time * 0.35 + uneven(i)) % 1;
        c.globalAlpha = s.ground * 0.8 * (1 - up);
        c.beginPath();
        c.arc(at.x + (GLASSES[i % 2] + (uneven(i + 0.3) - 0.5) * 9) * k, at.y + (118 - up * 29) * k, 1.1 * k + 0.3, 0, Math.PI * 2);
        c.fill();
      }
      drops = drops.filter((d) => (d.life -= dt) > 0 && d.y < s.h);
      for (const d of drops) {
        d.vy += 620 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        c.globalAlpha = s.ground * Math.min(1, d.life * 1.5);
        c.fillStyle = d.cork ? "#d9ab70" : "#f6d27a";
        c.beginPath();
        c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    },
  };
}
