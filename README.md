# (ANOTHER) Cube trainer

A speedcubing training app built around **Bluetooth smart cubes**: every
physical turn of your cube is tracked live, so scrambles verify themselves,
timers start and stop on their own, method stages and algorithm cases are
recognised as you solve, and the trainers can tell you — exactly — how many
moves you used versus the optimal solution.

Runs entirely in the browser at **[cubetrainer.cc](https://cubetrainer.cc)**.
No backend, no accounts — everything is stored locally in your browser.

## Pages

| Page | What it does |
|---|---|
| **Solve** | Timed speedsolves: random-state scrambles (one is always ready), live scramble tracking with wrong-move repair and turn arrows, automatic start / stop, CFOP / Roux / LBL stage detection, a per-stage recognition / execution breakdown with a 3D replay — the **case** each stage started from (F2L pair, OLL, PLL, CMLL), one click from its algorithms, and your cross against the optimal one — one click from practising that exact cross. Sessions, statistics, share links. The chart shows the last 25, 50, 100 or all solves with their averages and each new PB; a click on a solve opens it. A short animation on the cube ends each solve; a **new best** single, ao5 or ao12 of the session gets fireworks and a banner (Settings → Solve animation). |
| **Practice → Algorithms** | Algorithm sets (F2L, OLL, PLL, CMLL, COLL, ZBLL, VLS, … and your own): execute cases on the cube, times per algorithm, learning status. Built-in sets are fixed — add your own algorithms to their cases, pick the default, hide cases you don't use, or duplicate a set as your own (fully editable). The *Weakest* filter picks the cases to practise today, asked from memory and brought back after 1, 3, 7, 16 and 35 days. *Set up on cube* (F2L, OLL, PLL, CMLL) gives the moves that put the case on your cube first; the attempt ends when the step is done, with any algorithm. The app notices when you keep using another algorithm than your default (4 of the last 5 times) and offers it as the default. In F2L that goes for each slot as you see it: with a gyroscope (and rotation counting on) right away, without one after 8 solves done alike; a slot you have not used yet gets the mirror of what you do in another. |
| **Practice → Steps** | Step trainers with **known-optimal scrambles** (below), in *Scramble* mode (the case scrambled on your cube) or *Recognize* mode (the case on the screen, the time to your first turn measured). |
| **Practice → Blindfolded** | Old Pochmann blindfolded: letter schemes (Speffz, ruwix), memo from the cube, execution followed letter by letter, letters read aloud. |
| **Practice → Time Attack** | Every case of a set in one timed run. |
| **Versus** | Two smart cubes, one scramble, 3-2-1 and race. |
| **Analyze → Analyze a scramble** | A scramble through CFOP, Roux and ZZ, step by step (optimal cross / blocks, pairs, last-layer cases), each playable on the 3D cube — also opened from any of your solves. |
| **Analyze → Stats** | Per case: how often it came up in your solves and how fast you solved it, your drill times, your recognition times. Each case opens its algorithms with their stats — ⚡ the fastest, 🏆 the most consistent — and a Drill button. |
| **Analyze → Insights** | Your last 50 full CFOP or Roux solves (from 12 up): the average time of each stage against a goal, the one stage to work on with a link to its training, and your turning speed along the solve. The goal is 10% under your average until you type your own. |
| **Academy** | **Your first solve**, then guides and drills in three sections: layer by layer (a lesson a layer, each drill naming the step of the first solve it's for), more advanced algs (Zeta Slotting, F2L), blindfolded. Your first solve is a line of seven steps, from the white cross to the last edges, with the algorithms each takes (nine in all): a step gives a random case, and is ticked off when it's done there with a smart cube, or by hand on your own cube. A tour shows the page and opens the first guide on the first visit (and from the *Tour* button). The cube is held white down in the first two sections, in the pictures and on a smart cube alike; blindfolded, white up. |
| **Settings** | Theme and seasonal look (Christmas from 6 December, New Year from 29 December to 1 January; can be kept on or turned off), cube look (skins, stickers, finish, a logo of your own), your smart cubes each with its own settings, turn arrows, backup (export / import). |

The smart cube and the timer connect from the header, on any page, and stay connected across pages; the timer times Speed Solve.

**On a phone** the header is one row with the pages in a menu, and Solve follows what you're doing: while you mix, the whole scramble and the cube; during a solve only its stages with the timer (or the cube — the phone button on the page's bar); after it a card with the time and the stages, put away by your next turn. Held on its side, the scramble sits beside the cube. Back closes whatever is open — a window, a menu, a guide — before it leaves the app.

### Steps — the step trainers

Every scramble is generated so that the trained target has an **exactly
known optimal solution length**. You solve on the physical cube; the app
detects completion the instant the target is reached, stops the timer, and
tells you `your moves / optimal` — with a hint (the first move of an optimal
solution from where you are now) and the optimal solutions afterwards.

In **F2L · Slots** the solution is shown several ways: the pairs **together**,
as short as R, U, L and F turns get them (and with R, U, L alone where that
works), and **pair by pair** with your own algorithms. Any-face solutions are
added only when they're shorter still. All pairs at once: with up to three
pairs out.

| Family | Steps | Optimal lengths |
|---|---|---|
| **Cross+** | Cross · XCross · XXCross · Pair | 1–8 · 2–10 · 3–10 · 1–9 |
| **F2L** | Slots (random F2L, the other slots solved or free) | — |
| **LL** | OLL · PLL (by case group, random AUF) | — |
| **Roux** | FS · FB · FB+DR · SS · SB last slot · CMLL · EOLR · LSE | 2–6 · 3–8 · 2–7 · 3–10 · 2–9 · — · 3–10 · 3–12 |
| **ZZ** | EOLine · EOCross · Block | 2–9 · 3–10 · 3–10 |

Any colour down (colour neutral), retry of the exact same case, and
**Ladder**: after each attempt, if at least 80% of your last 10 at this
length were optimal, the next ones get one move longer.

The next scramble is generated **from wherever your cube is** — there is
no re-solving between attempts. *Cube options → Mark as solved* (under the cube)
recovers from any tracking drift.

## Requirements

- A browser with **Web Bluetooth**: Chrome, Edge or Opera (desktop or
  Android). Firefox and Safari don't support Web Bluetooth.
- A supported smart cube: **GAN, MoYu, QiYi, GoCube / Rubik's Connected,
  Giiker** and compatible (see smartcube-web-bluetooth below).

The app also works without a cube — browsing and drilling algorithms on the
screen, Recognize mode, analysing scrambles — but the live tracking is the
point.

## Running

With [Bun](https://bun.sh):

```sh
bun install
bun run dev        # dev server at http://localhost:5173
bun test           # unit tests
bun run build      # type-check + production build into dist/
bun run preview    # serve the production build
```

Pushes to `main` are tested, built and deployed to GitHub Pages
(`.github/workflows/ci.yml`).

First use: open the app in Chrome / Edge, press **Cube** (top right), pick
your cube in the Bluetooth chooser, and make sure the cube is **solved**
(or press *Cube options → Mark as solved* under the cube). The solver builds its tables on first use (in a
worker; the trainers' tables are kept in IndexedDB) — the first case of a
kind can take a few seconds.

## Credits & prior art

- **[cubecore](https://github.com/wodzik/cubecore)**
  ([`@wodzik/cubecore`](https://www.npmjs.com/package/@wodzik/cubecore),
  MPL-2.0) — the cube library the app is built on: state and notation,
  method stages and case recognition, the solvers behind scrambles,
  trainers and analysis, smart-cube sessions, the 3D cube, skins and
  pictures, the player.
- **[smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth)**
  by Pau Oliva and Andy Fedotov (MIT) — the Bluetooth protocols of the
  supported cubes (inside cubecore) and the GAN smart timer.
- **[cubing.js](https://js.cubing.net/)** by Lucas Garron and Tom Rokicki —
  earlier versions ran the 3D cube, the notation and the solve-stage
  detection on it; all of that is cubecore's now.
- **[RubiksSolverDemo](https://github.com/or18/RubiksSolverDemo)** by or18
  and **[roux-trainers](https://github.com/onionhoney/roux-trainers)** by
  onionhoney — the ideas of the CFOP and Roux case trainers (exact-depth
  scrambles). Earlier versions bundled their GPL-3.0 engines; the trainers
  now run on cubecore's own solver.
- **[speedcubedb.com](https://speedcubedb.com)** — the case numbering,
  names and groups (F2L, OLL, PLL, CMLL).
- **[csTimer](https://cstimer.net/)** — long-time inspiration for timer UX
  and statistics conventions.
- Also: React, Vite, Tailwind CSS, Recharts, lucide icons, dnd kit.

## License

**GPL-3.0** — see [LICENSE](./LICENSE). If you change the app and share it
(a fork, a hosted copy), share its source under the same licence.

That's a choice, not something a dependency requires: the GPL-3.0 engines
earlier versions bundled are gone, and everything the app uses now is
MIT / ISC / Apache-2.0 / MPL-2.0 (cubecore).

"Rubik's Cube" is a trademark of its respective owner, as are the smart
cube brands named here; this project is not affiliated with or endorsed by
any of them.
