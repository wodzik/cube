# 13. A first-solve step counts when it's done on a case

**Status:** accepted (2026-12-23)

## Context
The first solve (GLOSSARY) counts what a beginner has to get. Its last-layer steps were first counted by algorithm: Sune done three times in the drill ticked off "Sune". The drill always sets up the one case the algorithm solves in a single go, so it showed that the turns were known, not that the corners could be turned from any case, which takes the algorithm up to three times, held by a rule.

## Decision
- Every step is a stage: a random case with all before it done, ticked off when the stage is done on it (`logic/academyPath.ts`), whatever turns got there. Drills teach the algorithms and count nothing.
- A last-layer stage gives its one required algorithm and the rule for holding it. The rule is tested to finish every case (`data/firstSolve.test.ts`, `logic/academyPath.test.ts`).
- Without a smart cube the step is ticked off by hand; nothing checks it.
- The case on the screen isn't the cube in the hands, and isn't made to be: the user is told once and turns their own cube by colour (ADR 12).

## Consequences
- The count of algorithms beside a step is what its drill marks required, not what was practised.
- Progress saved under the earlier ids (an algorithm ticked off, or drilled three times) is read as its stage done.
- A step can be passed by luck or by other algorithms; that's accepted.
