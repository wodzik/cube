# 12. The Academy's cube is held white down

**Status:** accepted (2026-12-23)

## Context
A beginner's method builds the white layer first and finishes on top, so the guides say "white on the bottom". The rest of the app shows and names a cube white up, green in front, and a smart cube reports turns by centre colour, not by where the face is held. With both in one page, a case called "White right" showed yellow, and `R` on the screen was another face than `R` in the hands.

## Decision
- In the Academy's layer by layer and more advanced sections the cube is held white down, green in front (`WHITE_DOWN`, `logic/heldAs.ts`): pictures, case names, algorithms and the drill all use that hold. Blindfolded stays white up, as its letter schemes are.
- Algorithms are written as the hands do them. What a smart cube reports is converted at the edge (`cubeAlg`, `view`, `unreframe`); nothing in cubecore changes (ADR 1).

## Consequences
- An Academy algorithm can't be passed to code that expects white up without converting it.
- Someone who holds the cube another way sees other faces turn than the ones named: the hold is said on the page, not detected.
