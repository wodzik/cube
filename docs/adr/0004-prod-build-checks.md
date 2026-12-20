# 4. Check builds in preview; `modulePreload: false`

**Status:** accepted

## Context
The Vite dev server masks breakage in the production build: workers (the solver) and module preloading broke in production while dev worked.

## Decision
- `build.modulePreload` stays `false` in `vite.config.ts`.
- A change to workers, chunking or dependencies is verified with `bun run build && bun run preview`, not only `bun run dev`.
- A dependency change is verified in a clean worktree with `bun install --frozen-lockfile`, as CI does.

## Consequences
"Works in dev" is not done for those changes.
