/**
 * The Christmas look: snow that falls, settles on the window's bottom edge
 * and is brushed off by the mouse or a finger; a tree whose lights change
 * their pattern when clicked; a snowman in the other corner, who hops when
 * clicked; and now and then Santa — over the page in his
 * sleigh, losing presents, or on foot through the snow. While a timer runs
 * the snow keeps falling, and Santa stays away.
 */

import { TREE_LIGHTS, cube, sleigh, snowman, tree, walker } from "./christmasArt";
import { type Scene, type Stage, between, sprite } from "./stage";

const COLOURS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#f97316", "#f8fafc"];
/** The snow's surface, in columns this wide. */
const COLUMN = 6;
const BRUSH = 34;
/** Santa comes this soon after the start, then this often (s). */
const FIRST_VISIT: [number, number] = [12, 25];
const NEXT_VISIT: [number, number] = [100, 200];

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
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
interface Present {
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  landed: number;
}
interface Visit {
  kind: "sleigh" | "walk";
  dir: 1 | -1;
  t: number;
  x: number;
  y: number;
  /** Fades out when a timer starts. */
  alpha: number;
  drops: number;
  stepped: number;
}

/** 0–1: how lit light `i` is at `t` (s). A click goes to the next. */
const PATTERNS: readonly ((i: number, t: number) => number)[] = [
  (i, t) => 0.55 + 0.45 * Math.sin(t * 1.8 + i * 2.4),
  (i, t) => (Math.floor(t * 1.4) % 2 === i % 2 ? 1 : 0.18),
  (i, t) => Math.max(0.15, 1 - (((t * 9 - i) % TREE_LIGHTS.length) + TREE_LIGHTS.length) % TREE_LIGHTS.length / 7),
  () => 1,
];

export function christmas(): Scene {
  let flakes: Flake[] = [];
  let snow = new Float32Array(0);
  let deepest = 30;
  let bits: Bit[] = [];
  let presents: Present[] = [];
  let visit: Visit | null = null;
  let untilVisit = between(...FIRST_VISIT);
  let visits = 0;
  let time = 0;
  let pattern = 0;
  let wind = 0;
  let stage: Stage | null = null;
  let pine = sprite(tree, 200);
  let frosty = sprite(snowman, 110);
  /** Since the snowman was clicked (s): he hops for a moment. */
  let hopped = 9;
  const fly = [sprite(sleigh(0), 92), sprite(sleigh(1), 92)];
  const walk = [sprite(walker(0), 84), sprite(walker(1), 84)];
  const gift = sprite(`<svg viewBox="0 0 24 24">${cube(12, 12, 11)}</svg>`, 20);

  const flake = (s: Stage, anywhere: boolean): Flake => {
    const near = Math.random() ** 2;
    return { x: between(-20, s.w + 20), y: anywhere ? between(-10, s.h) : between(-40, -6), r: 0.9 + near * 2.6, speed: 22 + near * 46, sway: between(6, 22), phase: between(0, 6.3) };
  };
  const top = (x: number) => {
    const i = x / COLUMN;
    const k = Math.max(0, Math.min(snow.length - 1, Math.floor(i)));
    const next = Math.min(snow.length - 1, k + 1);
    return stage!.h - (snow[k] + (snow[next] - snow[k]) * Math.min(1, Math.max(0, i - k)));
  };
  const settle = (x: number, amount: number) => {
    const k = Math.round(x / COLUMN);
    for (let d = -3; d <= 3; d++) {
      const i = k + d;
      if (i < 0 || i >= snow.length) continue;
      // The deeper it is, the slower it grows.
      snow[i] += amount * (1 - Math.abs(d) / 4) * Math.max(0, 1 - snow[i] / deepest);
    }
  };
  const treeAt = (s: Stage) => ({ x: s.w - pine.w - (s.small ? 4 : 28), y: s.h - pine.h - 2 });

  const drawSnow = (c: CanvasRenderingContext2D, s: Stage) => {
    c.globalAlpha = s.ground;
    const fill = c.createLinearGradient(0, s.h - deepest, 0, s.h);
    fill.addColorStop(0, s.light ? "#d3e2f2" : "#eef4fb");
    fill.addColorStop(1, s.light ? "#b9cfe6" : "#a9bdd6");
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(0, s.h);
    for (let i = 0; i < snow.length; i++) c.lineTo(i * COLUMN, s.h - snow[i]);
    c.lineTo(s.w, s.h);
    c.fill();
    c.globalAlpha = 1;
  };

  // In the corner the tree isn't in, standing on the snow: beside a list that has that corner (a phone has no room to choose).
  /** Where he stands now (px from the left); he slides to where he belongs rather than jump. */
  let stood: number | null = null;
  /** Since the scene began (s). */
  let settled = 0;
  const snowmanAt = (s: Stage) => {
    const x = stood ?? (s.small ? 6 : s.taken ? s.taken + 8 : 34);
    return { x, y: top(x + frosty.w / 2) - frosty.h + 7 };
  };
  const drawSnowman = (c: CanvasRenderingContext2D, s: Stage, dt: number) => {
    if (!frosty.image.complete) return;
    hopped += dt;
    const belongs = s.small ? 6 : s.taken ? s.taken + 8 : 34;
    // (At once while the page is still being laid out: he arrives where he belongs, and slides only after.)
    settled += dt;
    stood = stood === null || settled < 1.5 || s.still || !dt || Math.abs(belongs - stood) < 0.5 ? belongs : stood + (belongs - stood) * Math.min(1, dt * 5);
    const at = snowmanAt(s);
    const hop = hopped < 0.9 && !s.still ? Math.abs(Math.sin(hopped * 10.5)) * 12 * (1 - hopped / 0.9) : 0;
    c.save();
    c.globalAlpha = s.ground;
    c.translate(at.x + frosty.w / 2, at.y + frosty.h - hop);
    if (hop) c.rotate(Math.sin(hopped * 10.5) * 0.06);
    c.drawImage(frosty.image, -frosty.w / 2, -frosty.h, frosty.w, frosty.h);
    c.restore();
  };

  const drawTree = (c: CanvasRenderingContext2D, s: Stage) => {
    const at = treeAt(s);
    if (!pine.image.complete) return;
    c.globalAlpha = s.ground;
    c.drawImage(pine.image, at.x, at.y, pine.w, pine.h);
    const k = pine.h / 290;
    TREE_LIGHTS.forEach(([lx, ly], i) => {
      const lit = s.still || s.timing ? 0.7 : PATTERNS[pattern](i, time);
      const [x, y] = [at.x + lx * k, at.y + ly * k];
      c.fillStyle = COLOURS[i % COLOURS.length];
      for (const [r, a] of [[11, 0.12], [6.5, 0.25], [3.4, 1]] as const) {
        c.globalAlpha = s.ground * a * (r < 4 ? 0.35 + 0.65 * lit : lit);
        c.beginPath();
        c.arc(x, y, r * k * 1.15, 0, Math.PI * 2);
        c.fill();
      }
    });
    c.globalAlpha = 1;
  };

  const startVisit = (s: Stage) => {
    visits++;
    const dir = Math.random() < 0.5 ? 1 : -1;
    // Every third time on foot.
    const kind = visits % 3 === 0 ? "walk" : "sleigh";
    const w = kind === "walk" ? walk[0].w : fly[0].w;
    visit = { kind, dir, t: 0, x: dir > 0 ? -w : s.w + w, y: between(0.5, 0.64) * s.h, alpha: 1, drops: 0, stepped: 0 };
  };

  const drawVisit = (c: CanvasRenderingContext2D, s: Stage, dt: number) => {
    if (!visit) return;
    const v = visit;
    v.t += dt;
    if (s.timing) v.alpha -= dt * 2;
    const flying = v.kind === "sleigh";
    const size = s.small ? 0.62 : 1;
    v.x += v.dir * dt * (flying ? Math.max(95, s.w / 13) : 46 * size);
    const pictures = flying ? fly : walk;
    const p = pictures[Math.floor(v.t * (flying ? 5 : 3)) % 2];
    const [w, h] = [p.w * size, p.h * size];
    if (v.alpha <= 0 || (v.dir > 0 ? v.x > s.w + w : v.x < -w)) {
      visit = null;
      return;
    }
    const y = flying ? v.y + Math.sin(v.t * 1.5) * 10 - h / 2 : top(v.x) - h + 5 + Math.abs(Math.sin(v.t * 9.4)) * -2;
    c.save();
    c.globalAlpha = v.alpha * (flying ? 0.95 : s.ground);
    c.translate(v.x, y);
    if (flying) c.rotate(v.dir * Math.cos(v.t * 1.5) * 0.05);
    c.scale(v.dir, 1);
    if (p.image.complete) c.drawImage(p.image, -w / 2, 0, w, h);
    c.restore();
    if (flying) {
      // A present falls out of the sack three times on the way.
      const way = v.dir > 0 ? v.x / s.w : 1 - v.x / s.w;
      if (v.drops < 3 && way > 0.22 + v.drops * 0.26) {
        v.drops++;
        presents.push({ x: v.x - v.dir * w * 0.42, y: y + h * 0.3, vx: v.dir * 30, vy: -20, turn: 0, landed: 0 });
      }
      // A trail of sparkling snow.
      if (Math.random() < dt * 30) bits.push({ x: v.x - v.dir * w * 0.48, y: y + h * 0.85, vx: -v.dir * between(4, 18), vy: between(2, 16), r: between(0.6, 1.7), life: 1.3 });
    } else if (v.t - v.stepped > 0.34) {
      v.stepped = v.t;
      const k = Math.round(v.x / COLUMN);
      if (k >= 0 && k < snow.length) snow[k] *= 0.55;
    }
  };

  return {
    resize(s) {
      stage = s;
      pine = sprite(tree, Math.round(Math.min(s.small ? 130 : 230, s.h * 0.3)));
      frosty = sprite(snowman, Math.round(Math.min(s.small ? 64 : 112, s.h * 0.15)));
      deepest = s.small ? 20 : 34;
      const columns = Math.ceil(s.w / COLUMN) + 1;
      if (columns !== snow.length) {
        const before = snow;
        // Some has fallen already.
        snow = Float32Array.from({ length: columns }, (_, i) => before[i] ?? deepest * (0.34 + 0.12 * Math.sin(i / 19) + 0.07 * Math.sin(i / 7 + 2)));
      }
      const count = Math.round(Math.min(170, (s.w * s.h) / 8000));
      flakes = Array.from({ length: count }, (_, i) => (flakes[i] && flakes[i].x < s.w ? flakes[i] : flake(s, true)));
    },
    click(x, y) {
      if (!stage || stage.ground < 0.5) return;
      const at = treeAt(stage);
      if (x > at.x && x < at.x + pine.w && y > at.y && y < at.y + pine.h) pattern = (pattern + 1) % PATTERNS.length;
      const man = snowmanAt(stage);
      if (x > man.x && x < man.x + frosty.w && y > man.y && y < man.y + frosty.h) hopped = 0;
    },
    move(x, y) {
      if (!stage || stage.ground < 0.5 || y < top(x) - 16) return;
      const k = Math.round(x / COLUMN);
      const reach = Math.round(BRUSH / COLUMN);
      for (let d = -reach; d <= reach; d++) {
        const i = k + d;
        if (i < 0 || i >= snow.length || snow[i] < 1) continue;
        const gone = snow[i] * 0.45 * (1 - (d / (reach + 1)) ** 2);
        snow[i] -= gone;
        if (gone > 1.5 && bits.length < 160) bits.push({ x: i * COLUMN, y: stage.h - snow[i] - gone / 2, vx: between(-50, 50), vy: between(-110, -30), r: between(0.8, 2.2), life: 0.9 });
      }
    },
    frame(c, s, dt) {
      stage = s;
      time += dt;
      wind = Math.sin(time * 0.13) * 12 + Math.sin(time * 0.047) * 9;

      c.fillStyle = s.light ? "#9db7d3" : "#f1f6fc";
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt * 0.9;
        f.x += (wind * (f.speed / 60) + Math.cos(f.phase) * f.sway * 0.6) * dt;
        if (f.y > top(f.x)) {
          settle(f.x, f.r * 1.1);
          Object.assign(f, flake(s, false));
        } else if (f.x < -24) f.x = s.w + 20;
        else if (f.x > s.w + 24) f.x = -20;
        c.globalAlpha = Math.min(0.85, 0.2 + f.r * 0.17) * (s.timing ? 0.6 : 1);
        c.beginPath();
        c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;

      if (!visit && !s.timing && !s.still) {
        untilVisit -= dt;
        if (untilVisit <= 0) {
          startVisit(s);
          untilVisit = between(...NEXT_VISIT);
        }
      }
      drawTree(c, s);
      drawSnowman(c, s, dt);
      drawVisit(c, s, dt);

      presents = presents.filter((p) => p.landed < 45);
      for (const p of presents) {
        if (p.landed) p.landed += dt;
        else {
          p.vy += 210 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.turn += dt * 4;
          if (p.y > top(p.x) - 6) {
            p.landed = dt || 0.01;
            settle(p.x, -3);
          }
        }
        c.save();
        c.globalAlpha = Math.min(1, (45 - p.landed) / 2) * (p.landed ? s.ground : 1);
        c.translate(p.x, p.landed ? top(p.x) - 5 : p.y);
        c.rotate(p.turn);
        if (gift.image.complete) c.drawImage(gift.image, -10, -10, 20, 20);
        c.restore();
      }

      // The surface evens out.
      for (let i = 1; i < snow.length - 1; i++) snow[i] = Math.max(0, snow[i] + ((snow[i - 1] + snow[i + 1]) / 2 - snow[i]) * Math.min(0.5, dt * 0.5));
      drawSnow(c, s);

      bits = bits.filter((b) => (b.life -= dt) > 0);
      c.fillStyle = s.light ? "#a9c1da" : "#ffffff";
      for (const b of bits) {
        b.vy += 230 * dt * (b.r > 1.7 ? 1 : 0.5);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        c.globalAlpha = Math.min(1, b.life * 1.6) * 0.9;
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    },
  };
}
