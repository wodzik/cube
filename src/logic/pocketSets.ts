/**
 * A 2x2's algorithm sets (GLOSSARY: Puzzle): their ids — the groups' own — and the short names
 * they go by on its pages. Declared here once; what a page does with them (which it drills,
 * quizzes or deals) is its own.
 */
export const POCKET_SETS = [
  { id: "2x2-ortega-oll", label: "OLL" },
  { id: "2x2-ortega-pbl", label: "PBL" },
  { id: "2x2-cll", label: "CLL" },
  { id: "2x2-eg1", label: "EG-1" },
  { id: "2x2-eg2", label: "EG-2" },
] as const;
export type PocketSet = (typeof POCKET_SETS)[number]["id"];

export const isPocketSet = (v: unknown): v is PocketSet => POCKET_SETS.some((s) => s.id === v);
export const pocketSetLabel = (set: PocketSet): string => POCKET_SETS.find((s) => s.id === set)!.label;
