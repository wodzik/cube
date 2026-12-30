/**
 * The Easter look: a meadow along the window's bottom edge — grass that sways
 * and bends under the mouse or a finger, daffodils and tulips in it, painted
 * eggs half hidden (a click makes one jump and repaints it), a rabbit sitting
 * in one corner (who hops when clicked) and a bunch of pussy willow in the
 * other (which lets go of some fluff when clicked). Butterflies wander over
 * the page; now and then a row of ducklings waddles through the grass, or a
 * rabbit hops across and leaves an egg or two. While a timer runs the meadow
 * stands almost still, and nobody comes.
 */

import { bunny, duckling, hopper } from "./easterArt";
import { type Scene, type Stage, between, sprite } from "./stage";

const EGG_COLOURS = ["#f472b6", "#60a5fa", "#facc15", "#a78bfa", "#fb923c", "#34d399", "#f87171", "#22d3ee"];
const TULIPS = ["#ef4444", "#ec4899", "#a855f7", "#f97316"];
const WINGS = ["#f472b6", "#fbbf24", "#60a5fa", "#a78bfa", "#fb7185"];
/** How far the pointer bends the grass (px). */
const BRUSH = 46;
/** Somebody comes this soon after the start, then this often (s). */
const FIRST_VISIT: [number, number] = [10, 20];
const NEXT_VISIT: [number, number] = [70, 150];
/** An egg the rabbit left lies this long (s). */
const LAID_FOR = 70;

interface Blade {
  x: number;
  /** Its foot, above the window's edge, and its height. */
  foot: number;
  h: number;
  lean: number;
  phase: number;
  shade: 0 | 1 | 2;
  /** Pushed aside by the pointer; springs back. */
  bend: number;
}
interface Egg {
  x: number;
  size: number;
  tilt: number;
  colour: number;
  pattern: number;
  /** Since it was clicked (s): it jumps for a moment. */
  jumped: number;
  /** Left by the rabbit: how long it has lain; 0: it grew here. */
  laid: number;
}
interface Flower {
  x: number;
  h: number;
  kind: "daffodil" | "tulip";
  colour: string;
  phase: number;
}
interface Twig {
  /** Its foot, from the bunch's middle (px), how far its tip leans and how tall it is (0–1 of the bunch). */
  foot: number;
  lean: number;
  tall: number;
  curl: number;
  buds: number;
}
interface Butterfly {
  x: number;
  y: number;
  heading: number;
  turn: number;
  speed: number;
  size: number;
  colour: string;
  phase: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
}
interface Visit {
  kind: "ducks" | "rabbit";
  dir: 1 | -1;
  t: number;
  x: number;
  /** Fades out when a timer starts. */
  alpha: number;
  count: number;
  laid: number;
}

/** An egg's outline, standing, its middle at 0, 0. */
function eggPath(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.beginPath();
  c.moveTo(0, -h * 0.56);
  c.bezierCurveTo(w * 0.42, -h * 0.56, w * 0.6, h * 0.06, w * 0.5, h * 0.2);
  c.bezierCurveTo(w * 0.42, h * 0.5, -w * 0.42, h * 0.5, -w * 0.5, h * 0.2);
  c.bezierCurveTo(-w * 0.6, h * 0.06, -w * 0.42, -h * 0.56, 0, -h * 0.56);
  c.closePath();
}

export function easter(): Scene {
  let stage: Stage | null = null;
  let time = 0;
  let wind = 0;
  let blades: Blade[] = [];
  let eggs: Egg[] = [];
  let flowers: Flower[] = [];
  let twigs: Twig[] = [];
  let butterflies: Butterfly[] = [];
  let bits: Bit[] = [];
  let visit: Visit | null = null;
  let untilVisit = between(...FIRST_VISIT);
  let visits = 0;
  /** The grass: how deep the green at the window's edge is, and how tall a blade may be. */
  let turf = 22;
  let tallest = 46;
  let rabbit = sprite(bunny, 110);
  /** Since the rabbit was clicked (s): it hops for a moment. */
  let hopped = 9;
  /** Since the willow was clicked (s): it shakes for a moment. */
  let shaken = 9;
  let willowHeight = 240;
  const hop = [sprite(hopper(0), 64), sprite(hopper(1), 64)];
  const duck = [sprite(duckling(0), 34), sprite(duckling(1), 34)];
  /** The window's width the meadow was planted for. */
  let plantedFor: { w: number; small: boolean } = { w: -1, small: false };

  const ground = (s: Stage) => s.h - turf * 0.55;
  // In the corner the willow isn't in — beside a list that has that corner (a phone has no room to choose), and
  // away while a list takes the whole foot of the window, where it would sit on it.
  const rabbitAway = (s: Stage) => !s.small && s.taken >= s.w;
  const rabbitAt = (s: Stage) => ({ x: s.small ? 6 : s.taken ? s.taken + 10 : 36, y: ground(s) - rabbit.h + 6 });
  const willowAt = (s: Stage) => ({ x: s.w - (s.small ? 44 : 92), y: ground(s) + 4 });

  const plant = (s: Stage) => {
    turf = s.small ? 15 : 22;
    tallest = s.small ? 30 : 46;
    const count = Math.min(460, Math.round(s.w / (s.small ? 4.2 : 3.4)));
    blades = Array.from({ length: count }, (_, i) => {
      const near = Math.random();
      return { x: ((i + Math.random()) * s.w) / count, foot: between(0, turf * 0.5), h: tallest * (0.42 + 0.58 * near ** 1.6), lean: between(-0.5, 0.5), phase: between(0, 6.3), shade: (near > 0.66 ? 2 : near > 0.3 ? 1 : 0) as 0 | 1 | 2, bend: 0 };
    });
    // Not where the rabbit sits or the willow stands.
    const from = s.small ? 6 + rabbit.w + 8 : 36 + rabbit.w + 26;
    const to = s.w - (s.small ? 70 : 150);
    const room = Math.max(0, to - from);
    const eggCount = Math.max(2, Math.round(room / (s.small ? 95 : 170)));
    eggs = Array.from({ length: eggCount }, (_, i) => ({
      x: from + ((i + between(0.2, 0.8)) * room) / eggCount,
      size: (s.small ? 18 : 27) * between(0.85, 1.15),
      tilt: between(-0.35, 0.35),
      colour: Math.floor(Math.random() * EGG_COLOURS.length),
      pattern: Math.floor(Math.random() * 4),
      jumped: 9,
      laid: 0,
    }));
    const flowerCount = Math.max(2, Math.round(room / (s.small ? 120 : 210)));
    flowers = Array.from({ length: flowerCount }, (_, i) => {
      const kind = Math.random() < 0.55 ? "daffodil" : "tulip";
      return { x: from + ((i + between(0.1, 0.9)) * room) / flowerCount, h: tallest * between(1.0, 1.55), kind, colour: kind === "tulip" ? TULIPS[Math.floor(Math.random() * TULIPS.length)] : "#fde047", phase: between(0, 6.3) };
    });
    const twigCount = s.small ? 5 : 7;
    twigs = Array.from({ length: twigCount }, (_, i) => {
      const k = i / (twigCount - 1) - 0.5;
      return { foot: k * 14, lean: k * (s.small ? 70 : 120) + between(-10, 10), tall: between(0.72, 1), curl: between(-0.25, 0.25), buds: s.small ? 6 : 9 };
    });
  };

  const butterfly = (s: Stage): Butterfly => ({
    x: between(0, s.w),
    y: between(s.h * 0.2, s.h * 0.78),
    heading: between(0, 6.3),
    turn: 0,
    speed: between(26, 48),
    size: s.small ? between(7, 9) : between(10, 14),
    colour: WINGS[Math.floor(Math.random() * WINGS.length)],
    phase: between(0, 6.3),
  });

  /** How far a blade's tip is from over its foot now. */
  const tipOf = (b: Blade, s: Stage) => (s.still ? b.lean * 5 : (b.lean * 5 + Math.sin(time * 1.3 + b.phase) * 2.2 + wind * (b.h / tallest) * 0.55) * (s.timing ? 0.35 : 1) + b.bend);

  const GRASS = { dark: ["#2f7d32", "#3f9a3a", "#5cb84a"], light: ["#2c8a34", "#41a73f", "#63c253"] };
  const drawBlades = (c: CanvasRenderingContext2D, s: Stage, front: boolean) => {
    const colours = s.light ? GRASS.light : GRASS.dark;
    c.lineCap = "round";
    for (const shade of [0, 1, 2] as const) {
      // The lightest, tallest ones stand in front of what lies in the grass.
      if ((shade === 2) !== front) continue;
      c.strokeStyle = colours[shade];
      c.lineWidth = s.small ? 1.6 : 2.1;
      c.beginPath();
      for (const b of blades) {
        if (b.shade !== shade) continue;
        const y = s.h - b.foot;
        const tip = tipOf(b, s);
        // (In front, a blade is cut short: what lies in the grass is half hidden, not buried.)
        const h = front ? b.h * 0.45 : b.h;
        c.moveTo(b.x, y);
        c.quadraticCurveTo(b.x + tip * 0.25, y - h * 0.6, b.x + tip, y - h);
      }
      c.stroke();
    }
  };

  const drawTurf = (c: CanvasRenderingContext2D, s: Stage) => {
    const fill = c.createLinearGradient(0, s.h - turf, 0, s.h);
    fill.addColorStop(0, s.light ? "rgba(76,175,80,0)" : "rgba(46,125,50,0)");
    fill.addColorStop(0.45, s.light ? "#4caf50" : "#2e7d32");
    fill.addColorStop(1, s.light ? "#3d9443" : "#1f5f27");
    c.fillStyle = fill;
    c.fillRect(0, s.h - turf, s.w, turf);
  };

  const drawEgg = (c: CanvasRenderingContext2D, s: Stage, e: Egg, dt: number) => {
    e.jumped += dt;
    if (e.laid) e.laid += dt;
    const up = e.jumped < 0.8 && !s.still ? Math.sin((e.jumped / 0.8) * Math.PI) * e.size * 1.5 : 0;
    const spin = e.jumped < 0.8 && !s.still ? (e.jumped / 0.8) * Math.PI * 2 : 0;
    const [w, h] = [e.size, e.size * 1.3];
    c.save();
    c.globalAlpha = s.ground * (e.laid ? Math.max(0, Math.min(1, e.laid * 3, (LAID_FOR - e.laid) / 2)) : 1);
    c.translate(e.x, ground(s) - h * 0.32 - up);
    c.rotate(e.tilt + spin);
    eggPath(c, w, h);
    const colour = EGG_COLOURS[e.colour % EGG_COLOURS.length];
    const other = EGG_COLOURS[(e.colour + 3) % EGG_COLOURS.length];
    c.fillStyle = colour;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = other;
    c.strokeStyle = "#ffffff";
    c.lineWidth = Math.max(1.2, w * 0.09);
    if (e.pattern === 0) {
      // Bands.
      c.fillRect(-w, -h * 0.16, w * 2, h * 0.2);
      c.beginPath();
      for (const y of [-h * 0.3, h * 0.2]) {
        c.moveTo(-w, y);
        c.lineTo(w, y);
      }
      c.stroke();
    } else if (e.pattern === 1) {
      // A zigzag.
      c.beginPath();
      for (let i = -4; i <= 4; i++) c.lineTo((i * w) / 6, (i % 2 ? -1 : 1) * h * 0.08);
      c.stroke();
      c.fillRect(-w, h * 0.22, w * 2, h * 0.1);
    } else if (e.pattern === 2) {
      // Dots.
      for (const [x, y] of [[-0.22, -0.26], [0.2, -0.2], [0, 0.02], [-0.26, 0.2], [0.24, 0.24], [0.02, -0.42]]) {
        c.beginPath();
        c.arc(x * w, y * h, w * 0.09, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // A wave between two lines.
      c.beginPath();
      for (let i = -6; i <= 6; i++) c.lineTo((i * w) / 10, Math.sin(i * 1.3) * h * 0.07);
      c.stroke();
      c.fillRect(-w, -h * 0.36, w * 2, h * 0.08);
      c.fillRect(-w, h * 0.26, w * 2, h * 0.08);
    }
    // Its round side catches the light.
    c.fillStyle = "rgba(255,255,255,0.3)";
    c.beginPath();
    c.ellipse(-w * 0.2, -h * 0.22, w * 0.11, h * 0.16, -0.4, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.strokeStyle = "rgba(0,0,0,0.18)";
    c.lineWidth = 1;
    eggPath(c, w, h);
    c.stroke();
    c.restore();
  };

  const drawFlower = (c: CanvasRenderingContext2D, s: Stage, f: Flower) => {
    const sway = s.still ? 0 : (Math.sin(time * 1.1 + f.phase) * 2.5 + wind * 0.6) * (s.timing ? 0.35 : 1);
    const k = (s.small ? 0.72 : 1) * (f.h / (tallest * 1.3));
    const [x0, y0] = [f.x, s.h - turf * 0.3];
    const [x1, y1] = [f.x + sway, y0 - f.h];
    c.strokeStyle = s.light ? "#2c8a34" : "#3f9a3a";
    c.lineWidth = 2.2 * k;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(x0, y0 - f.h * 0.5, x1, y1);
    // A leaf.
    c.moveTo(x0, y0 - f.h * 0.12);
    c.quadraticCurveTo(x0 + 9 * k, y0 - f.h * 0.42, x0 + 5 * k + sway * 0.4, y0 - f.h * 0.62);
    c.stroke();
    c.save();
    c.translate(x1, y1);
    c.rotate(sway * 0.03);
    if (f.kind === "tulip") {
      c.fillStyle = f.colour;
      c.beginPath();
      c.moveTo(-7 * k, -9 * k);
      c.quadraticCurveTo(-9 * k, 6 * k, 0, 7 * k);
      c.quadraticCurveTo(9 * k, 6 * k, 7 * k, -9 * k);
      c.lineTo(3.5 * k, -4 * k);
      c.lineTo(0, -11 * k);
      c.lineTo(-3.5 * k, -4 * k);
      c.closePath();
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.22)";
      c.beginPath();
      c.ellipse(-3 * k, -1 * k, 1.6 * k, 5 * k, 0.15, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = "#fef08a";
      for (let i = 0; i < 6; i++) {
        c.save();
        c.rotate((i * Math.PI) / 3 + 0.2);
        c.beginPath();
        c.ellipse(0, -7.5 * k, 3.4 * k, 6.5 * k, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      c.fillStyle = "#f59e0b";
      c.beginPath();
      c.arc(0, 0, 4.4 * k, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fbbf24";
      c.beginPath();
      c.arc(0, 0, 2.6 * k, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  };

  /** A twig's line now: its foot, the point it bows through, its tip. */
  const twigLine = (t: Twig, s: Stage) => {
    const at = willowAt(s);
    const shake = shaken < 1 && !s.still ? Math.sin(shaken * 26) * 7 * (1 - shaken) : 0;
    const sway = s.still ? 0 : (Math.sin(time * 0.9 + t.foot) * 3 + wind * 0.9) * (s.timing ? 0.35 : 1) + shake;
    const h = willowHeight * t.tall;
    const [x0, y0] = [at.x + t.foot, at.y];
    const [x2, y2] = [x0 + t.lean + sway, y0 - h];
    return { x0, y0, x1: x0 + t.lean * 0.15 + t.curl * h * 0.3, y1: y0 - h * 0.55, x2, y2 };
  };
  const drawWillow = (c: CanvasRenderingContext2D, s: Stage) => {
    c.globalAlpha = s.ground;
    c.lineCap = "round";
    for (const t of twigs) {
      const { x0, y0, x1, y1, x2, y2 } = twigLine(t, s);
      c.strokeStyle = s.light ? "#7a4a2a" : "#8b5a34";
      c.lineWidth = s.small ? 2 : 2.6;
      c.beginPath();
      c.moveTo(x0, y0);
      c.quadraticCurveTo(x1, y1, x2, y2);
      c.stroke();
      const r = s.small ? 3.1 : 4.2;
      for (let i = 0; i < t.buds; i++) {
        // From a third of the way up to the tip, on alternate sides.
        const u = 0.3 + (0.7 * (i + 0.5)) / t.buds;
        const v = 1 - u;
        const x = v * v * x0 + 2 * v * u * x1 + u * u * x2;
        const y = v * v * y0 + 2 * v * u * y1 + u * u * y2;
        const dx = 2 * v * (x1 - x0) + 2 * u * (x2 - x1);
        const dy = 2 * v * (y1 - y0) + 2 * u * (y2 - y1);
        const angle = Math.atan2(dy, dx);
        const side = i % 2 ? 1 : -1;
        c.save();
        c.translate(x, y);
        c.rotate(angle + side * 0.5);
        // The bud's scale, then the catkin: soft and grey-white.
        c.fillStyle = s.light ? "#5b3620" : "#6b4226";
        c.beginPath();
        c.ellipse(r * 0.2, side * r * 0.5, r * 0.75, r * 0.55, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = s.light ? "#c9ced6" : "#d9dde3";
        c.beginPath();
        c.ellipse(r * 1.25, side * r * 0.75, r * 1.45, r * 0.9, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = s.light ? "#eef0f3" : "#f8fafc";
        c.beginPath();
        c.ellipse(r * 1.35, side * r * 0.55, r * 1.0, r * 0.5, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
    c.globalAlpha = 1;
  };

  const drawRabbit = (c: CanvasRenderingContext2D, s: Stage, dt: number) => {
    if (!rabbit.image.complete || rabbitAway(s)) return;
    hopped += dt;
    const at = rabbitAt(s);
    const up = hopped < 0.9 && !s.still ? Math.abs(Math.sin(hopped * 10.5)) * 14 * (1 - hopped / 0.9) : 0;
    c.save();
    c.globalAlpha = s.ground;
    c.translate(at.x + rabbit.w / 2, at.y + rabbit.h - up);
    if (up) c.rotate(Math.sin(hopped * 10.5) * 0.05);
    c.drawImage(rabbit.image, -rabbit.w / 2, -rabbit.h, rabbit.w, rabbit.h);
    c.restore();
  };

  const drawButterflies = (c: CanvasRenderingContext2D, s: Stage, dt: number) => {
    for (const b of butterflies) {
      if (!s.still) {
        // It wanders: the heading drifts, and it turns back from the edges and from the grass.
        b.turn += between(-3, 3) * dt;
        b.turn *= 1 - Math.min(1, dt * 1.5);
        b.heading += b.turn * dt * 2.2;
        const [cx, cy] = [s.w / 2, s.h * 0.48];
        if (b.x < 30 || b.x > s.w - 30 || b.y < s.h * 0.12 || b.y > s.h - tallest * 2.2) b.heading += Math.sin(Math.atan2(cy - b.y, cx - b.x) - b.heading) * dt * 3;
        const speed = b.speed * (s.timing ? 0.5 : 1);
        b.x += Math.cos(b.heading) * speed * dt;
        b.y += (Math.sin(b.heading) * speed + Math.sin(time * 5 + b.phase) * 14) * dt;
        b.phase += dt * 15;
      }
      const flap = s.still ? 0.8 : 0.25 + 0.75 * Math.abs(Math.sin(b.phase));
      c.save();
      c.globalAlpha = s.timing ? 0.3 : 0.9;
      c.translate(b.x, b.y);
      c.rotate(Math.cos(b.heading) * 0.35);
      c.fillStyle = b.colour;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(side * b.size * 0.55 * flap, -b.size * 0.3, b.size * 0.6 * flap, b.size * 0.75, side * 0.5, 0, Math.PI * 2);
        c.ellipse(side * b.size * 0.42 * flap, b.size * 0.4, b.size * 0.42 * flap, b.size * 0.5, side * -0.4, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = "rgba(255,255,255,0.55)";
      for (const side of [-1, 1]) {
        c.beginPath();
        c.arc(side * b.size * 0.6 * flap, -b.size * 0.35, b.size * 0.2 * flap, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = "#374151";
      c.lineWidth = Math.max(1, b.size * 0.16);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(0, -b.size * 0.6);
      c.lineTo(0, b.size * 0.6);
      c.stroke();
      c.restore();
    }
    c.globalAlpha = 1;
  };

  const startVisit = (s: Stage) => {
    visits++;
    const dir = Math.random() < 0.5 ? 1 : -1;
    // Every third time the rabbit; else the ducklings.
    const kind = visits % 3 === 0 ? "rabbit" : "ducks";
    visit = { kind, dir, t: 0, x: dir > 0 ? -80 : s.w + 80, alpha: 1, count: kind === "ducks" ? (s.small ? 3 : 3 + Math.floor(Math.random() * 3)) : 1, laid: 0 };
  };

  const drawVisit = (c: CanvasRenderingContext2D, s: Stage, dt: number) => {
    if (!visit) return;
    const v = visit;
    v.t += dt;
    if (s.timing) v.alpha -= dt * 2;
    const size = s.small ? 0.7 : 1;
    if (v.kind === "ducks") {
      const gap = duck[0].w * size * 1.15;
      v.x += v.dir * dt * 34 * size;
      const tail = v.x - v.dir * gap * (v.count - 1);
      if (v.alpha <= 0 || (v.dir > 0 ? tail > s.w + 60 : tail < -60)) {
        visit = null;
        return;
      }
      for (let i = v.count - 1; i >= 0; i--) {
        const t = v.t * 5.2 + i * 1.7;
        const p = duck[Math.floor(t) % 2];
        if (!p.image.complete) continue;
        // The first is a little bigger: the others follow it.
        const k = size * (i === 0 ? 1.12 : 1);
        const [w, h] = [p.w * k, p.h * k];
        c.save();
        c.globalAlpha = Math.max(0, v.alpha) * s.ground;
        c.translate(v.x - v.dir * gap * i, ground(s) + 5 - Math.abs(Math.sin(t * Math.PI)) * 2);
        c.rotate(Math.sin(t * Math.PI) * 0.06);
        c.scale(v.dir, 1);
        c.drawImage(p.image, -w / 2, -h, w, h);
        c.restore();
      }
      return;
    }
    // The rabbit: a hop every 0.75 s — two thirds of it in the air.
    const period = 0.75;
    const within = (v.t % period) / period;
    const flying = within < 0.66;
    if (flying) v.x += v.dir * dt * 170 * size;
    if (v.alpha <= 0 || (v.dir > 0 ? v.x > s.w + 90 : v.x < -90)) {
      visit = null;
      return;
    }
    const p = hop[flying ? 0 : 1];
    const [w, h] = [p.w * size, p.h * size];
    const up = flying ? Math.sin((within / 0.66) * Math.PI) * 26 * size : 0;
    if (p.image.complete) {
      c.save();
      c.globalAlpha = Math.max(0, v.alpha) * s.ground;
      c.translate(v.x, ground(s) + 6 - up);
      c.scale(v.dir, 1);
      c.drawImage(p.image, -w / 2, -h, w, h);
      c.restore();
    }
    // An egg is left on the way, twice — where it has just landed.
    const way = v.dir > 0 ? v.x / s.w : 1 - v.x / s.w;
    if (!flying && v.laid < 2 && way > 0.25 + v.laid * 0.38 && way < 0.95) {
      v.laid++;
      eggs.push({ x: v.x - v.dir * w * 0.35, size: (s.small ? 18 : 27) * between(0.85, 1.1), tilt: between(-0.4, 0.4), colour: Math.floor(Math.random() * EGG_COLOURS.length), pattern: Math.floor(Math.random() * 4), jumped: 9, laid: dt || 0.01 });
    }
  };

  return {
    resize(s) {
      stage = s;
      rabbit = sprite(bunny, Math.round(Math.min(s.small ? 66 : 112, s.h * 0.15)));
      willowHeight = Math.round(Math.min(s.small ? 150 : 250, s.h * 0.34));
      // (A window made only taller or shorter keeps its meadow: the phone's address bar comes and goes.)
      // (The stage is one object, changed in place: what was planted for is kept here.)
      if (Math.abs(plantedFor.w - s.w) > 1 || plantedFor.small !== s.small) {
        plantedFor = { w: s.w, small: s.small };
        plant(s);
      }
      const count = s.small ? 2 : Math.min(5, Math.max(3, Math.round(s.w / 420)));
      butterflies = Array.from({ length: count }, (_, i) => (butterflies[i] && butterflies[i].x < s.w ? butterflies[i] : butterfly(s)));
    },
    click(x, y) {
      if (!stage || stage.ground < 0.5) return;
      const s = stage;
      const at = rabbitAt(s);
      if (!rabbitAway(s) && x > at.x && x < at.x + rabbit.w && y > at.y && y < at.y + rabbit.h) {
        hopped = 0;
        return;
      }
      for (const e of eggs) {
        if (Math.abs(x - e.x) < e.size * 0.8 && Math.abs(y - (ground(s) - e.size * 0.42)) < e.size) {
          e.jumped = 0;
          e.colour = (e.colour + 1 + Math.floor(Math.random() * (EGG_COLOURS.length - 1))) % EGG_COLOURS.length;
          e.pattern = (e.pattern + 1) % 4;
          return;
        }
      }
      const tree = willowAt(s);
      const reach = s.small ? 60 : 110;
      if (Math.abs(x - tree.x) < reach && y < tree.y && y > tree.y - willowHeight - 10) {
        shaken = 0;
        // Fluff comes off the catkins.
        for (const t of twigs) {
          const { x2, y2 } = twigLine(t, s);
          for (let i = 0; i < 3 && bits.length < 90; i++) bits.push({ x: x2 + between(-14, 14), y: y2 + between(0, willowHeight * 0.4), vx: between(-26, 26), vy: between(-30, 4), r: between(1.2, 2.6), life: between(1.6, 2.8) });
        }
      }
    },
    move(x, y) {
      if (!stage || stage.ground < 0.5 || y < stage.h - tallest - 30) return;
      for (const b of blades) {
        const d = b.x - x;
        if (Math.abs(d) > BRUSH) continue;
        // Away from the pointer, most right beside it.
        b.bend += (d < 0 ? -1 : 1) * (1 - Math.abs(d) / BRUSH) * 5;
        b.bend = Math.max(-b.h * 0.7, Math.min(b.h * 0.7, b.bend));
      }
    },
    frame(c, s, dt) {
      stage = s;
      time += dt;
      wind = Math.sin(time * 0.31) * 5 + Math.sin(time * 0.113) * 4;
      const spring = Math.exp(-dt * 2.6);
      for (const b of blades) b.bend *= spring;
      shaken += dt;

      drawButterflies(c, s, dt);

      if (!visit && !s.timing && !s.still) {
        untilVisit -= dt;
        if (untilVisit <= 0) {
          startVisit(s);
          untilVisit = between(...NEXT_VISIT);
        }
      }

      drawWillow(c, s);
      c.globalAlpha = s.ground;
      drawTurf(c, s);
      drawBlades(c, s, false);
      for (const f of flowers) drawFlower(c, s, f);
      c.globalAlpha = 1;
      drawRabbit(c, s, dt);
      drawVisit(c, s, dt);
      eggs = eggs.filter((e) => e.laid < LAID_FOR);
      for (const e of eggs) drawEgg(c, s, e, dt);
      c.globalAlpha = s.ground;
      drawBlades(c, s, true);
      c.globalAlpha = 1;

      bits = bits.filter((b) => (b.life -= dt) > 0);
      c.fillStyle = s.light ? "#c2c8d1" : "#f1f5f9";
      for (const b of bits) {
        // Fluff: it floats more than it falls.
        b.vy += 16 * dt;
        b.vx += (wind * 3 - b.vx) * dt * 0.8;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        c.globalAlpha = Math.min(1, b.life) * 0.85;
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    },
  };
}
