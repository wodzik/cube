# 5. Built-in algorithm sets are read-only; user data is an overlay

**Status:** accepted

## Context
Users edited bundled cases in place. Progress was keyed by list position and broke whenever the bundled data changed.

## Decision
- Built-in groups come from bundled JSON and are never written.
- The user's part (times, learning status, selection, default variant, own variants, hidden cases, a case's look) is a sparse **overlay** keyed by stable variant ids derived from the case and the algorithm.
- Built-in cases are hidden, not deleted. To edit a set freely, the user duplicates it as their own group.

## Consequences
- Updating bundled data never loses progress — while an algorithm's text is the same. Where a bundled text is changed for the same algorithm (the 2x2 sets lost the turns of the top and the y before an algorithm's first turn of its own), the text it had stays beside it in the data (`was`), and what is stored under the id of that text is read as the algorithm's own (`formerIds`), then saved under its id. Two that became one text are one algorithm with the times of both.
- Storage changes go through the overlay and a migration that backs up the old data first (`nact_alg_storage_v1_backup`).
