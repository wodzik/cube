# 3. GPL-3.0 by choice, with no GPL dependency

**Status:** accepted

## Context
Earlier versions bundled GPL-3.0 trainer engines. They are gone: the trainers run on cubecore (MPL-2.0).

## Decision
act stays GPL-3.0 because its author chose that licence, not because any dependency requires it. Dependencies stay GPL-free so the cube logic (cubecore) can remain permissively licensed.

## Consequences
- Before adding a dependency, check its licence; vendored GPL code needs an explicit decision first.
- Don't propose relicensing act on the grounds that "no dependency requires GPL".
