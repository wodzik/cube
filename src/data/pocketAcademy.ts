/**
 * The first solve of a 2x2 (GLOSSARY: First solve): three stages, layer by
 * layer — the first layer by thinking, then the 3x3's two corner algorithms
 * of the last layer, which is all a 2x2 has.
 */

export type PocketStageId = "layer" | "top" | "corners";

export interface PocketStage {
  id: PocketStageId;
  title: string;
  /** What to do, said to someone holding the cube. */
  goal: string;
  /** Where the cube has to be for the stage to begin, said the same way. */
  from: string;
  /** Its one algorithm: what the rule calls it, and its moves. */
  algorithm?: { name: string; alg: string };
  /** How its algorithm gets there from every case: the rule, a line a count. */
  rule?: string[];
  /** Where it's explained. */
  guide: { id: string; section: string };
}

export const POCKET_GUIDE = "2x2-first-solve";
export const SUNE = "R U R' U R U2 R'";
/** The 3x3 lesson's A + B (data/academy): two corners on the right change places. */
export const SWAP = "(R U R' U') R' F R2 U' R' U' R U R' F'";

export const POCKET_FIRST_SOLVE: readonly PocketStage[] = [
  {
    id: "layer",
    title: "First layer",
    goal: "Make one layer: four corners with white together, their side colours matching in pairs.",
    from: "Scramble your cube.",
    guide: { id: POCKET_GUIDE, section: "first-layer" },
  },
  {
    id: "top",
    title: "Top one colour",
    goal: "The first layer is done. Turn the four top corners yellow side up — with Sune, up to three times.",
    from: "Scramble your cube and make the first layer.",
    algorithm: { name: "Sune", alg: SUNE },
    rule: [
      "Count the top corners with yellow up, turn the top to match the line, do Sune, count again.",
      "**One** — put it at the front-left.",
      "**None** — the front-left corner shows its yellow on the **left** side.",
      "**Two** — the front-left corner shows its yellow at the **front**, facing you.",
    ],
    guide: { id: POCKET_GUIDE, section: "top" },
  },
  {
    id: "corners",
    title: "Corners home",
    goal: "The top is yellow. Get the four top corners into their places — and the cube is solved.",
    from: "Scramble your cube, make the first layer and turn the top yellow.",
    algorithm: { name: "A + B", alg: SWAP },
    rule: [
      "Look for headlights: two top corners showing the same colour on one side.",
      "**On one side** — hold them on the left and do A + B.",
      "**On no side** — do A + B from any angle; headlights appear, and a second go finishes.",
      "**On all four** — the corners are home already.",
      "Then turn the top until the sides match the first layer.",
    ],
    guide: { id: POCKET_GUIDE, section: "corners" },
  },
];

export const pocketStage = (id: string): PocketStage | undefined => POCKET_FIRST_SOLVE.find((s) => s.id === id);
