# 6. One page layout and a flat theme

**Status:** accepted (2026-09-19)

## Context
Pages had drifted into different layouts (stacked vs side-by-side), and a gradient-heavy theme was replaced.

## Decision
Every page uses `TrainLayout` in its "side" arrangement (cube and panel side by side, stacked on phones), with a flat black/gray theme and `OverlayModal` for dialogs.

## Consequences
- A new page starts from TrainLayout. Don't build a bespoke shell. Every page, also one without TrainLayout, starts with a `PageBar` (2026-12-23): name, main choice, options on the right.
- The smart cube and the timer are the app's, not a page's: their buttons are in the header only (a window that covers it may have its own).
- Visual changes stay within the flat theme unless this ADR is revisited.
- On a phone a page may follow its phase instead of the plain stack: ADR 14.
- Settings is not a page: it's an `OverlayModal` panel (placement "right", full screen on phones) opened by the gear at the right end of the header, on every page, so a change shows on the cube behind it. Back closes it. The theme (dark / light / system) is chosen there. Session settings use a sliders icon, so there is only one gear.
