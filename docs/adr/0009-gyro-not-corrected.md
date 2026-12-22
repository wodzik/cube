# 9. The gyro isn't corrected on its own

**Status:** accepted (2026-12-22)

## Context
The gyroscope's turn about the vertical drifts by a few degrees over a solve. act used to snap the cube to the nearest grip at every solve's start, taking it to be held square. It's held at a tilt (25° measured), and that tilt then stayed in the shown cube.

## Decision
The calibration changes only on connecting and with "Reset gyro". Correcting just the turn about the vertical, judged by a whole solve, was built and dropped: solving in the hands without putting the cube down, drift can't be told from the way it's held, and people line the cube up with the picture themselves.

## Consequences
- After many solves without a reset the shown cube is turned a little.
- Turned far enough (tilt and drift together over about 35°), rotations are counted wrong. "Reset gyro" puts both right.
