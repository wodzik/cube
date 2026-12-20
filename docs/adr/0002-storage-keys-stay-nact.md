# 2. localStorage keys keep the `nact_` prefix

**Status:** accepted (2026-08-05)

## Context
The app was renamed from nact to act. All user data (solves, sessions, algorithm overlays, settings) is in the browser's localStorage under `nact_*` keys; there is no account or backend.

## Decision
Keys keep their `nact_` names (and `alg_group_*`, `alg_subgroup_*`, `attack_sessions_*`). No rename migration.

## Consequences
- New keys also start with `nact_`.
- A renaming migration buys nothing and risks users' only copy of their data.
