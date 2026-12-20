# 5. Built-in algorithm sets are read-only; user data is an overlay

**Status:** accepted

## Context
Users edited bundled cases in place. Progress was keyed by list position and broke whenever the bundled data changed.

## Decision
- Built-in groups come from bundled JSON and are never written.
- The user's part (times, learning status, selection, default variant, own variants, hidden cases, a case's look) is a sparse **overlay** keyed by stable variant ids derived from the case and the algorithm.
- Built-in cases are hidden, not deleted. To edit a set freely, the user duplicates it as their own group.

## Consequences
- Updating bundled data never loses progress.
- Storage changes go through the overlay and a migration that backs up the old data first (`nact_alg_storage_v1_backup`).
