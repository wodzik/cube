# 16. Execution cost is worked out when shown, never stored, and never chooses the default

**Status:** accepted (2026-12-25)

## Context
The shortest algorithm for a case is often not the easiest to turn. cubecore's `executionCost` (0.2.2; a port of Trangium's Movecount Coefficient, MIT) gives an algorithm a number from its notation: fingering, regrips, rotations. It was measured at about 0.01 ms an algorithm; all ~12,000 built-in ones take under 0.2 s on a laptop. Its weights are one author's, for one way of fingering, and it favours S and wide turns more than most people do.

Considered: costs written into the set JSON at build time and into each user algorithm when saved (with a check that they are current, and a recount with a progress bar when weights change).

## Decision
- **Worked out on demand.** `logic/algCost` asks cubecore when a cost is shown and remembers the answer for the session. Nothing is stored with an algorithm, built-in or the user's, so there is nothing to keep current when the model or its weights change.
- **The cost orders; it does not choose.** A case's default is the user's choice, else the Used algorithm, else the set's default. Cost only orders the other algorithms under it, where a case's algorithms are edited (the case's statistics keep their own order, by use, and show the number). The set's defaults are changed by hand, with `scripts/execution-cost-report.ts` as the list to go through.
- **Turning hand** (Settings → Algorithms, `nact_turning_hand`): the left hand's cost is the cost of the algorithm mirrored left for right. It changes costs and order only.
- **An AUF isn't the algorithm's.** In the built-in sets of the whole last layer a U at either end, and a y before the first turn, are left out; elsewhere (F2L, last slot) they count. A rotation after the last turn never counts.
- **No cost** for the 2x2's sets (other grips; no model) and the blind ones, copies of them included (asked of the group's folder, not its id): shown without one, listed last. A set of the user's counts every turn: nothing says it is of the whole last layer.
- F2L pairs solved together (Steps) pick among the shortest lines by this cost, in place of the hand-made "effort".

## Consequences
- A cubecore change to the model changes every cost shown, with no migration.
- Costs are only as good as the model: they are a hint beside the algorithm, and the reason they may not pick for the user.
- Custom weights and solver lines longer than the shortest (to trade turns for ease) are not built yet; neither needs stored data.
