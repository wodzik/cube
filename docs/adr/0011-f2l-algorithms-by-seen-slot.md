# 11. An F2L algorithm is counted for the slot it's seen in

**Status:** accepted (2026-12-23)

## Context
ADR 10 recognises last-layer algorithms by their turns, the same from every side. An F2L algorithm belongs to a slot: `R U R'` is a front-right one, and the same turns after a `y` are again front right for the hands, though the pair is elsewhere on the cube. The cube reports only its own faces. Without the hold, half of the default algorithms (81 of 164) fit all four slots; with it, no two slots or cases share turns. The gyro's idea of "front" can be turned from the start.

## Decision
- The slot is the one seen when the pair's first turn comes, after any rotation. An algorithm that starts with a rotation is another algorithm than the same turns without it.
- With a gyro, the grip the scramble was mostly made in is taken as white on top, green in front, and saved with the solve (`scrambleGrip`). It's used for slots only; what's shown keeps the gyro's own reference. Older solves don't have it and count as solves without a gyro.
- Without the hold, only a habit tells: at least 8 solves of a case, with the pair in at least 2 slots of the cube, 80% done with the same turns. The slot is then the first the turns fit: front right, front left, back left, back right. A default chosen by hand isn't argued with this way, nor by a mirror; one that isn't the set's own and wasn't offered counts as chosen.
- A slot without uses of its own is offered the mirror of what's done in another. What's detected there later comes first.

## Consequences
- Someone without a gyro who always solves a case in one place on the cube gets no offer.
- Someone who holds the cube another way for scrambles gets the slots turned by as much.
- The list of a solve's stages still says what F2L was done with by effect (setups allowed), so it can name an algorithm that isn't a use.
