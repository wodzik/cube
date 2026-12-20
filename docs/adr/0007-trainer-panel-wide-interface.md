# 7. TrainerPanel keeps its wide interface

**Status:** accepted (2026-12-20)

## Context
The 2026-12-20 architecture review flagged `TrainerPanel` (about 68 props, eight pages use it) as a shallow module. Most of its props are layout slots: header, title, bottom, asides, controls, summary, the sequence area's extras. The rest are the cube view's options, passed straight through to `CubeVisualisation`. The logic its callers really did repeat, mapping the phase to the timer state, moved to `logic/timerState.ts`.

## Decision
`TrainerPanel` stays a layout module with one prop per slot and per view option. Its props are not grouped into objects or split into sub-components to make the interface look smaller.

## Consequences
- Bundling the slots into objects would move the same choices into eight pages and give the panel no extra depth (deletion test: nothing gets concentrated).
- New behaviour that pages would otherwise each derive belongs in a module like `timerState`, not in more panel props that hold logic.
- Revisit this only if pages start passing the same group of props in lockstep, which would point to a real seam.
