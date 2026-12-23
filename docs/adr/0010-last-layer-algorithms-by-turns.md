# 10. A last-layer algorithm is recognised by its turns

**Status:** accepted (2026-12-23)

## Context
Which algorithm a stage was done with was read from its effect (cubecore's `AlgMatcher`): the longest ending of the stage that does what one of the case's algorithms does. All of a case's algorithms do nearly the same thing: 1361 of the 1372 PLL algorithms share their effect with another one, and the first in the list won. That's too weak to count uses or to offer another default.

## Decision
For OLL, PLL and CMLL the stage's face turns are compared turn by turn with each algorithm's (`logic/algorithmTurns.ts`), leaving out the notation, the hold, the AUF at either end and anything taken back. Algorithms with the same turns count as one. F2L is different, as there the slot and the hold decide what an algorithm looks like: ADR 11.

## Consequences
- Old solves are read this way too. Some stages that counted as an algorithm are now "own way", such as an algorithm after a setup, or one missing from the set.
- No two cases of a set share turns, so what's recognised is certain.
- A real slip put right in another way than by turning it back is "own way".
