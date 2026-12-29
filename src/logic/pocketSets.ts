/**
 * A 2x2's algorithm sets (GLOSSARY: Puzzle): their ids — the groups' own — and the short names
 * they go by on its pages. Declared here once; what a page does with them (which it drills,
 * quizzes or deals) is its own.
 */
export const POCKET_SETS = [
  { id: "2x2-ortega-oll", label: "OLL" },
  { id: "2x2-ortega-pbl", label: "PBL" },
  { id: "2x2-ortega-oll-angles", label: "OLL angles" },
  { id: "2x2-ortega-pbl-angles", label: "PBL angles" },
  { id: "2x2-cll", label: "CLL" },
  { id: "2x2-eg1", label: "EG-1" },
  { id: "2x2-eg2", label: "EG-2" },
  { id: "2x2-leg1", label: "LEG-1", source: "best2x2algs.com" },
  { id: "2x2-tcll-plus", label: "TCLL+", source: "best2x2algs.com" },
  { id: "2x2-tcll-minus", label: "TCLL−", source: "best2x2algs.com" },
  { id: "2x2-ls1", label: "LS-1", source: "best2x2algs.com" },
  { id: "2x2-ls2", label: "LS-2", source: "best2x2algs.com" },
  { id: "2x2-ls3", label: "LS-3", source: "best2x2algs.com" },
  { id: "2x2-ls4", label: "LS-4", source: "best2x2algs.com" },
  { id: "2x2-ls5", label: "LS-5", source: "best2x2algs.com" },
  { id: "2x2-ls6", label: "LS-6", source: "best2x2algs.com" },
  { id: "2x2-ls7", label: "LS-7", source: "best2x2algs.com" },
  { id: "2x2-ls8", label: "LS-8", source: "best2x2algs.com" },
  { id: "2x2-ls9", label: "LS-9", source: "best2x2algs.com" },
] as const;
export type PocketSet = (typeof POCKET_SETS)[number]["id"];

export const isPocketSet = (v: unknown): v is PocketSet => POCKET_SETS.some((s) => s.id === v);
export const pocketSetLabel = (set: PocketSet): string => POCKET_SETS.find((s) => s.id === set)!.label;
/** Ortega by angle (GLOSSARY): the sets whose case is a case as it is seen — its algorithm begins from that, no turn of the top before it that is not its own. */
export const isAngleSet = (set: string): boolean => set === "2x2-ortega-oll-angles" || set === "2x2-ortega-pbl-angles";
/** The sets whose algorithms make the top one colour and no more: Ortega's OLL, as it is and by angle. */
export const isOrientSet = (set: string): boolean => set === "2x2-ortega-oll" || set === "2x2-ortega-oll-angles";
/** The sets whose cases begin from a layer with a corner twisted where it sits, not a side of one colour: TCLL's. */
export const isTwistedLayerSet = (set: string): boolean => set === "2x2-tcll-plus" || set === "2x2-tcll-minus";
/** The sets whose cases begin from a layer with one corner not in it — that one somewhere on top, a corner of the top in its place: LS-1 to LS-9. */
export const isLastSlotSet = (set: string): boolean => /^2x2-ls[1-9]$/.test(set);
/** The sets whose cases begin from no side of one colour: three corners of the layer's colour down (TCLL's, LS's). */
export const isShortLayerSet = (set: string): boolean => isTwistedLayerSet(set) || isLastSlotSet(set);
/** Where a set's algorithms are from, where its page says so: the community sheet some of them were taken from. */
export const pocketSetSource = (set: string): string | null => {
  const found = POCKET_SETS.find((s) => s.id === set);
  return found && "source" in found ? found.source : null;
};
