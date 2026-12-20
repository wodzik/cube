# 1. cubecore owns the cube logic; act owns the display

**Status:** accepted (2026-09-28)

## Context
act used to carry cubing.js, a vendored Roux engine and its own smart-cube protocols. The stage detection and Bluetooth code was bundled twice and drifted.

## Decision
Cube state, smart-cube Bluetooth (protocols, GAN timer, MAC cache), stage detection (MethodTracker), the solver and the 3D player live in `@wodzik/cubecore` (npm, MPL-2.0). act imports them and keeps only presentation and app state.

## Consequences
- A stage-detection or protocol bug is fixed in cubecore, released, and picked up via the lockfile. Don't patch it in act.
- act does not depend on cubing.js. Don't bring it back for convenience.
- `three` is a direct dependency of act (cubecore's optional peer).
