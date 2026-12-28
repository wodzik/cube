/**
 * The one measure of a **detour** (GLOSSARY: Step tag): far more turns than the way it is
 * measured against — this many times its turns, and this many over it. What it is measured
 * against is the caller's: the shortest way through a step (a step the next pair went in with:
 * that and what the pair is worth — logic/stepTags), a 2x2 case's algorithm, the drilled one.
 */
export const DETOUR_RATIO = 1.6;
export const DETOUR_MIN_OVER = 4;

/** Whether `made` turns are a detour against a way of `against` turns. */
export const isDetour = (made: number, against: number): boolean => made >= against * DETOUR_RATIO && made - against >= DETOUR_MIN_OVER;
