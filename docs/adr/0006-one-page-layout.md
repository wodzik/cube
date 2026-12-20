# 6. One page layout and a flat theme

**Status:** accepted (2026-09-19)

## Context
Pages had drifted into different layouts (stacked vs side-by-side), and a gradient-heavy theme was replaced.

## Decision
Every page uses `TrainLayout` in its "side" arrangement (cube and panel side by side, stacked on phones), with a flat black/gray theme and `OverlayModal` for dialogs.

## Consequences
- A new page starts from TrainLayout. Don't build a bespoke shell.
- Visual changes stay within the flat theme unless this ADR is revisited.
