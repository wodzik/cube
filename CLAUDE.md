# act

- Domain words: `GLOSSARY.md`. Use its terms in code and commits; add a term when you name a new concept.
- Decisions not to re-litigate: `docs/adr/`. Read the relevant ADR before proposing a change in its area; record a new one when a decision would otherwise be undone later.
- Tests: `bun test`, run from this folder. Before calling worker, chunking or dependency changes done, run `bun run build && bun run preview` (ADR 4).
- Cube logic bugs (stages, Bluetooth, solver) belong in cubecore, not here (ADR 1).
