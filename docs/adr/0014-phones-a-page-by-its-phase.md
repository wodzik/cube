# 14. On a phone a page is laid out by its phase

**Status:** accepted (2026-12-24)

## Context
ADR 6 gives every page one layout, stacked on phones. Stacked, Solve showed a timer at 0.000 while the cube was being mixed, and the cube half off the screen; the header took two rows. What a phone has room for depends on what's going on: mixing needs the moves and the cube, solving needs the time and the stages.

## Decision
- A page may give `TrainLayout` its phase (`phone`: mixing or solving). On a phone, upright or on its side, the layout follows it (style.css, "Phones: a page by its phase"): mixing shows the scramble and the cube, with no timer (the scramble stays one line scrolled along as it's done: the whole of it wrapped was tried on 2026-12-23 and read worse); a solve shows its stages with the timer or the cube (the user's choice) and nothing else, the app's header and the page's bar put away. Solve does this, and Steps: there the cube is what's read, so a solve keeps it with a small timer under it, and Recognize is a third phase (`case`) — the case on the cube from one attempt's end to the next one's, the bars staying. Other pages stay stacked until they give a phase.
- The solve just done comes up as a card (`SolveSheet`), not as the analysis window; the cube's next turn puts it away. It can be switched off.
- A step just done (Steps) is a strip above the cube, where the scramble goes (`StepResult`), never over the cube; the running clock is in that same place, and the session's figures are one line under the cube: in Recognize the next case is already on it.
- It is all CSS on one tree: wider screens are as ADR 6 has them, and nothing is mounted twice.
- The header is one row on a phone: the pages are in a menu behind a button, not a strip to scroll.
- The card that comes up by itself is the one exception below: it has no history entry, as a browser may skip on Back a page that added one with no touch (a solve ends on the cube, not the screen).
- Everything opened over a page — a window, a menu, a guide — is a layer the phone's Back closes (`services/backStack.ts`), one history entry each. A window that doesn't go through `useModalLayer`, or a view that doesn't use `useBackLayer`, is left by Back with the whole app.

## Consequences
- A phone's solve has no way to the menu until it ends or is cancelled.
- A short, narrow desktop window (under 950 × 500) gets the phone's layout on its side.
- The app has no URL for a page; history holds layers only.
