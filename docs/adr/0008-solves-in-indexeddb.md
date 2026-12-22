# 8. Solves live in IndexedDB, all of them in memory

**Status:** accepted (2026-12-22)

## Context
Solves were one JSON array under `nact_solves_v2` in localStorage. A heavy user had 648 solves = 1 M characters, the site's localStorage half full (limit ~5 M, Safari ~2.5 M). Recording the gyro for replays would add ~1–3 k per solve. Every save rewrote the whole array synchronously, on the UI thread, right after a solve. A stale tab could overwrite another tab's solves.

## Decision
- **Where:** solves live in IndexedDB (database `nact`, store `solves`), one record per solve, in the same compact shape as before, plus an `order` field (oldest first).
- **Reading:** `initSolveStore()` loads them all into memory before the first render, so `getSolves()` and the rest of solveStore's API stay synchronous.
- **Writing:** changes go to memory at once and to IndexedDB in the background, one record at a time. Other tabs hear about them on a BroadcastChannel and reload.
- **Moving them:** on first start the localStorage solves are copied, read back and checked. Only then is `nact_solves_in_idb` set.
  - The copy and a record of it (a `meta` store: when, and which ids it took) go in one transaction. That record, not the localStorage key, says the move is complete. The key only decides what to do when IndexedDB fails, and the app starts even when localStorage is too full to hold the key.
  - The localStorage keys are left as they were: a frozen copy, to be removed in a later release.
  - Solves that appear in the copy after the move are taken into IndexedDB on the next start, once. They come from a tab of an older build still open, or from a save during the move. They're found by id, against the record's list.
  - No record and no solves (the database was wiped): the copy is moved again rather than starting empty. Solves but no record (only a database from a build before records): kept as they are.
  - A database deleted while the app is open: its next use creates it again and first writes back everything in memory, with the record, before doing anything else.
  - A move that finishes after the start timed out (the app went on with localStorage) is taken back, so the next start moves afresh.
  - Before the move: if IndexedDB can't be used (the whole start has a 5 s timeout) or the copy doesn't check out, solves stay in localStorage (the old code path), and the move is tried again next start.
  - After the move IndexedDB is the only copy. If it can't be opened, the app shows a "couldn't be loaded" screen rather than run on the stale localStorage copy, whose new solves would be lost.
- **Failures:** a background write that fails stays marked and is tried again: on a timer (2 s up to 60 s), with the next change, and when the page is hidden. SolvePage says so. Imports and clearing write to IndexedDB first and change memory only after it succeeds. Solves saved meanwhile are kept. An import puts the solves back if the rest of the backup fails.
- **Tabs:** only writes are announced; a tab reloading on another's message stays quiet.
- **Backup:** the backup file still carries solves under `nact_solves_v2` in the same shape, so old and new builds read each other's backups. Importing one with solves writes them straight to IndexedDB (replacing its solves), so a history bigger than localStorage still imports.
- **Other data** (sessions, settings, algorithm progress, trainer attempts) stays in localStorage.

## Consequences
- The 5 MB limit no longer caps solve history, and the gyro can be stored next to solves: gyro tracks (GLOSSARY) are their own store (`gyro`, database version 3), read only for a replay, removed with their solve, carried by the backup as their own entry (`nact_gyro_tracks`).
- The app's start waits for IndexedDB (tens of ms for ~1 MB).
- An older build opened after the move sees the frozen copy, and its saves are not picked up.
- Going back to localStorage for solves would bring the quota problem back. Don't.
