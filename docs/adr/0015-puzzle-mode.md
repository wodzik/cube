# 15. The app is on one puzzle at a time; a 2x2 is a 3x3 without edges

**Status:** accepted (2026-12-24)

## Context
2x2 smart cubes exist (GAN 251 UI, MoYu Weipo V5; cubecore's Bluetooth layer reads both from 0.2.0). A 2x2 needs its own scrambles, algorithm sets, sessions and records, and most 3x3 pages (CFOP, Roux and ZZ trainers, Academy, Blind, F2L, Insights) mean nothing on it. The alternatives were a 2x2 section beside the 3x3 pages, or a puzzle choice on every page.

## Decision
- **Puzzle mode.** The whole app is on one puzzle (`3x3` or `2x2`, key `nact_puzzle`): a switch in the header, and a smart cube's size sets it when it connects (the switch is off while one is connected). The menu, the Solve page's sessions, the algorithm groups and the cube views all follow it. Pages that don't apply are not in the 2x2 menu at all, not greyed. The 2x2 has Solve, Algorithms, Time Attack (each of its sets in one run), Recognition (a mode per set: the page shows a case it knows, so it needs no case recognition), Steps (its own trainers — a face, a layer, the whole cube — on cubecore's 2x2 goals, which know the distance of every position; no solver worker) and Versus (a race is on cubes of one puzzle; its Cases are of CLL, EG-1, EG-2 and Ortega PBL, the sets whose case is done when the cube is solved).
- **One state model.** A 2x2 is a cubecore `State` whose corners are the cube; edges and centres are ignored (drawn away by `cube-size="2"`). It has no centres, so solved, and "the same position", are whichever way the cube is turned (`logic/puzzle.ts`, cubecore's `pocket*`). All 2x2 cube logic (state, scramble, solver, render, Bluetooth) is cubecore's (ADR 1).
- **Data is the puzzle's own.** A session and a solve carry `puzzle`; without it they are a 3x3's (everything saved before). 2x2 solves have no method and no stages, are left out of the 3x3's statistics, and their sessions, averages and bests are separate because a session is of one puzzle. A share link marks a 2x2 with a flag bit.
- **Algorithm groups by folder.** The 2x2's groups are those in the "2x2" category: the only one in 2x2 mode, absent in 3x3. Built-in sets (Ortega OLL and PBL, CLL, EG-1, EG-2) come from speedcubedb (`scripts/scrape-2x2.ts`) and are read-only like the rest (ADR 5).

## Consequences
- Nothing 3x3 is reachable in 2x2 mode and the other way round; switching is one click, or connecting the other cube.
- An app version from before this refuses a 2x2 share link (unknown flag) and would show 2x2 sessions as 3x3 ones.
- Not yet for the 2x2: Insights, a step's cost and easiest algorithm, detours and To learn, cases set up on the cube, rotations from a gyroscope.
- Steps of a 2x2 solve came later (cubecore 0.2.5, `pocketSteps`): told from the solve's moves, with no method asked for and nothing stored — a solve keeps `cfop`, `roux` and `lbl` empty, and its steps and cases are worked out when shown (`logic/pocketSolveSteps`), so solves made before have them too. A case is the one whose default algorithm does the step's start position, from any hold: no recogniser per set. Stats on a 2x2 is a page of its own over them.
- How real 2x2 cubes report turns (the Weipo reports only R, U and F) is untested on hardware: following an algorithm written with L, D or B turns may not match what the cube says.
- Blindfolded came to the 2x2 later, as a page of its own: whole solves, corners only, the letters read in the hold the cube has when the memo starts (it has no centres to name one). Letter pairs, setups and following the letters turn by turn stay 3x3's.
- The Academy came to the 2x2 later, as a page of its own: two guides and a first solve of three stages. A stage is done on the user's own cube — the app looks at what the cube has become (a layer made, the top one colour, solved), whichever way it is held — and not on a case on the screen as a 3x3's is: a smart 2x2 has no centres and doesn't feel being turned as a whole, so a cube on the screen moved by its turns stops matching the hands at the first regrip. Its pictures hold white down, as ADR 12 says for the 3x3.
