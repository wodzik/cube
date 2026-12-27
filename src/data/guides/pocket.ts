/**
 * The 2x2's guides (its Academy: pages/PocketAcademyPage). White held down,
 * as every 3x3 guide says (ADR 12) — on a 2x2 a matter of the pictures only:
 * it has no centres to say which colour a side is.
 *
 * The first solve's two algorithms are the 3x3 lesson's (data/pocketAcademy);
 * Ortega's are the app's own sets' default ones (algs/2x2), so the guide and
 * Practice → Algorithms can't drift apart.
 */

import ortegaOll from "../../algs/2x2/ortega-oll.json";
import ortegaPbl from "../../algs/2x2/ortega-pbl.json";
import type { GuideMaskKind } from "../../logic/guideMasks";
import { SUNE, SWAP } from "../pocketAcademy";
import { SOLVED_SETUP, algTokens, guideSetup, previewOf } from "./helpers";
import type { Guide, GuideCase } from "./types";

/** A case card: the scene is white down, then the algorithm undone. (No "Try on your cube": a smart 2x2 is followed in its own hold, not the picture's.) */
function pocketCase(id: string, name: string, recognise: string, hold: string | undefined, alg: string, mask: GuideMaskKind, extra: Partial<GuideCase> & { setup?: string } = {}): GuideCase {
  const { setup, ...rest } = extra;
  return { id, name, recognise, hold, alg, demo: { setup: setup ?? guideSetup(alg), alg: algTokens(alg).join(" "), mask }, ...rest };
}

type SetCase = { name: string; algList: { alg: string; isDefault?: boolean }[] };
/** A set's own default algorithm for a case. */
export function ortegaAlg(set: "oll" | "pbl", name: string): string {
  const kase = ((set === "oll" ? ortegaOll : ortegaPbl) as SetCase[]).find((c) => c.name === name);
  const alg = kase && (kase.algList.find((a) => a.isDefault) ?? kase.algList[0])?.alg;
  if (!alg) throw new Error(`2x2 set algorithm not found: ${set}/${name}`);
  return alg;
}

const INSERT_RIGHT = "R U R'";
const INSERT_FRONT = "F' U' F";
const INSERT_UP = "R U2 R' U' R U R'";

export const POCKET_FIRST_SOLVE_GUIDE: Guide = {
  id: "2x2-first-solve",
  title: "Your first 2x2 solve",
  tagline: "Layer by layer: one layer by thinking, then two algorithms.",
  category: "pocket",
  readingTime: "~15 min",
  intro: [
    "A 2x2 is eight corners and nothing else. If you can solve a 3x3 layer by layer you already know everything here: the corners of the first layer, then the two corner algorithms of the last one. If you can't yet, this is the gentlest place to start.",
    "Three steps: the **first layer**, the **top one colour**, the **corners home**. The pictures hold white down and yellow up.",
  ],
  hero: { setup: guideSetup(SUNE), alg: SUNE, mask: "full", loop: true, repeat: 1 },
  preview: previewOf(SUNE, "ll-corners-orient"),
  sections: [
    {
      id: "the-cube",
      title: "The cube and its moves",
      blocks: [
        { kind: "p", text: "Every piece is a corner with three colours. There are no centres, so no side has a colour of its own: a side is right when its four stickers match **each other**, and the cube is solved when all six are." },
        { kind: "p", text: "Moves are written as on a 3x3: `R` is the right side turned clockwise (as you look at that side), `U` the top, `F` the front. `R'` is the same turn the other way, `R2` a half turn. Those three sides are all you need: turning the left side is the same as turning the right one and then the whole cube." },
        { kind: "demoGrid", columns: 3, demos: [
          { setup: SOLVED_SETUP, alg: "R", label: "R", loop: true },
          { setup: SOLVED_SETUP, alg: "U", label: "U", loop: true },
          { setup: SOLVED_SETUP, alg: "F", label: "F", loop: true },
        ] },
        { kind: "callout", tone: "note", title: "With a smart 2x2", text: ["The steps here are ticked off on your own cube: the app looks at what it has become, however you hold it. Mark it as solved once, when it is, so the app knows where it starts."] },
      ],
    },
    {
      id: "first-layer",
      title: "The first layer",
      eyebrow: "Step 1",
      blocks: [
        { kind: "p", text: "**Goal:** four corners with white, white sides together, and the colours round them matching in pairs: each side of the layer shows two stickers of one colour." },
        { kind: "p", text: "Start with any white corner and hold it at the bottom, white down. It is right by definition: the other three are built round it. Look at the two side colours of a corner already in place: the corner that goes **beside** it has white and that same side colour." },
        { kind: "p", text: "Find that corner in the top layer, turn the top (`U`) until it is right above the place it goes to, and hold the cube with that place at the **front-right**. Where its white sticker points says which of three ways puts it in:" },
        { kind: "cases", cases: [
          pocketCase("insert-right", "White facing right", "The corner is above its place, white sticker pointing right.", "Its place at the front-right.", INSERT_RIGHT, "first-layer"),
          pocketCase("insert-front", "White facing you", "The corner is above its place, white sticker pointing at you.", "Its place at the front-right.", INSERT_FRONT, "first-layer", { note: "The mirror of the first one, done on the front." }),
          pocketCase("insert-up", "White facing up", "The corner is above its place, white sticker on top.", "Its place at the front-right.", INSERT_UP, "first-layer", { note: "`R U2 R'` turns the white to the side and leaves the corner on top; `U'` brings it back above its place, and `R U R'` puts it in." }),
        ] },
        { kind: "callout", tone: "tip", title: "A white corner in the bottom, but wrong", text: ["Twisted, or beside the wrong neighbour: hold it at the front-right and do `R U R'`. That brings it to the top layer, where it is one of the three cases above."] },
        { kind: "callout", tone: "warning", title: "A white side is not a layer", text: ["Four white stickers down are not enough. Look at the sides: each must show a matching pair along the bottom. If one doesn't, two corners are in each other's places — take one out and put the right one in."] },
        { kind: "stage", stageId: "layer", label: "Do a first layer — step 1" },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — first layer", text: ["White is whole underneath, and every side shows one colour along its bottom row."], demo: { setup: `${SOLVED_SETUP} R U R' U R U2 R' U`, alg: "", mask: "first-layer", label: "The first layer done; the top still mixed" } },
      ],
    },
    {
      id: "top",
      title: "The top one colour",
      eyebrow: "Step 2",
      blocks: [
        { kind: "p", text: "**Goal:** all four top corners with yellow up. Where they are doesn't matter yet. One algorithm does it — **Sune** — done up to three times:" },
        { kind: "cases", cases: [pocketCase("sune", "Sune", "One top corner has yellow up.", "That corner at the front-left.", SUNE, "ll-corners-orient", { note: "It turns the other three corners, and leaves the first layer as it was." })] },
        { kind: "p", text: "Count the top corners that already show yellow up, turn the top (or the whole cube) to match, do Sune and count again:" },
        { kind: "list", items: [
          "**One** — hold it at the front-left. One Sune finishes, or leaves one again: then once more.",
          "**None** — hold the cube so the front-left corner shows its yellow on the **left** side.",
          "**Two** — hold the cube so the front-left corner shows its yellow at the **front**, facing you.",
        ] },
        { kind: "callout", tone: "warning", title: "The first layer opens up — keep going", text: ["In the middle of Sune the bottom looks broken. After the last move it is whole again. If you lose your place, fix the first layer and start the step again."] },
        { kind: "callout", tone: "note", title: "Three yellow up?", text: ["That can't happen on a cube that was put together right. If you see it, a corner has been twisted by hand — or it is not yellow you are counting."] },
        { kind: "stage", stageId: "top", label: "Turn a top yellow — step 2" },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — yellow top", text: ["Yellow is whole on top, white underneath; the first layer's sides still match."], demo: { setup: guideSetup(SWAP), alg: "", mask: "full", label: "Yellow on top; two corners still to change places" } },
      ],
    },
    {
      id: "corners",
      title: "The corners home",
      eyebrow: "Step 3",
      blocks: [
        { kind: "p", text: "**Goal:** the top corners in their places — the cube solved. Look at the top row of each side for **headlights**: two stickers of one colour next to each other." },
        { kind: "cases", cases: [pocketCase("swap", "A + B", "Headlights on exactly one side.", "The headlights on the left.", SWAP, "ll-corners", { note: "Two triggers you may know from a 3x3: `R U R' U'`, then `R' F R2 U' R' U' R U R' F'`. The two corners on the right change places." })] },
        { kind: "list", items: [
          "**Headlights on one side** — hold them on the left, do A + B.",
          "**No headlights** — do A + B from any angle. Headlights appear: hold them on the left and do it once more.",
          "**Headlights on all four sides** — the corners are home already.",
        ] },
        { kind: "p", text: "Then turn the top (`U`) until its sides match the first layer's. Solved." },
        { kind: "stage", stageId: "corners", label: "Finish a cube — step 3" },
        { kind: "guideLink", guideId: "2x2-ortega", label: "Next: Ortega", text: "The same three steps, each made shorter." },
      ],
    },
  ],
};

const oll = (name: string, recognise: string, hold: string) => pocketCase(`oll-${name.toLowerCase().replace(/\s+/g, "-")}`, name, recognise, hold, ortegaAlg("oll", name), "ll-corners-orient");
const pbl = (name: string, title: string, recognise: string, hold: string | undefined) => pocketCase(`pbl-${name.toLowerCase().replace(/\s+/g, "-")}`, title, recognise, hold, ortegaAlg("pbl", name), "full");

export const POCKET_ORTEGA_GUIDE: Guide = {
  id: "2x2-ortega",
  title: "Ortega",
  tagline: "A side instead of a layer, the top in one look, both layers in one algorithm.",
  category: "pocket",
  readingTime: "~15 min",
  prerequisites: ["2x2-first-solve"],
  intro: [
    "Ortega is the first 2x2 method worth timing. It keeps the three steps of your first solve and shortens each: the first step makes only a **side** of one colour, the second turns the top in **one** algorithm, the third puts **both** layers right at once.",
    "Thirteen algorithms in all, most of them known from a 3x3. Its sets are in Practice → Algorithms, to drill and to time.",
  ],
  preview: previewOf(ortegaAlg("pbl", "Adj Opp"), "full"),
  sections: [
    {
      id: "side",
      title: "A side, not a layer",
      eyebrow: "Step 1",
      blocks: [
        { kind: "p", text: "**Goal:** four stickers of one colour on one side. The colours round them may be anything: no looking for the corner that belongs beside another, any corner with that colour will do." },
        { kind: "p", text: "It is put together the same way as a first layer, with the same three ways in — only more freely, and with any colour: take the one that is closest to done. Three or four moves are usual." },
        { kind: "callout", tone: "tip", title: "Any colour", text: ["Looking for the best of six sides takes practice. Start with white only, then white or yellow, then all six."] },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — a side", text: ["One colour underneath. The sides don't have to match."], demo: { setup: guideSetup(ortegaAlg("pbl", "Adj Opp")), alg: "", mask: "first-layer", label: "White is whole underneath; the colours round it don't match, and needn't" } },
      ],
    },
    {
      id: "oll",
      title: "The top in one look",
      eyebrow: "Step 2 · OLL",
      blocks: [
        { kind: "p", text: "**Goal:** the opposite colour whole on top, in one algorithm instead of up to three Sunes. Seven cases, told by how many corners show yellow up and where the others point." },
        { kind: "cases", cases: [
          oll("Sune", "One yellow up; the corner to its right shows yellow at the front.", "The yellow one at the front-left."),
          oll("Anti Sune", "One yellow up; the corner in front of it shows yellow on the right.", "The yellow one at the back-right."),
          oll("Pi", "None up; one side shows two yellows, the other two corners face the front and the back.", "The pair of yellows on the left."),
          oll("P", "Two up, next to each other; the other two show yellow on one side, together.", "The two with yellow up on the right."),
          oll("L", "Two up, on a diagonal.", "Them at the back-left and the front-right; the front-left corner shows yellow at the front."),
          oll("T", "Two up, next to each other; the other two show yellow to the front and to the back.", "The two with yellow up on the right."),
          oll("H", "None up; two sides show two yellows each.", "The yellows at the front and the back."),
        ] },
        { kind: "callout", tone: "note", title: "The sides don't matter here", text: ["These algorithms keep the bottom side one colour, and move its corners about freely. That is why they are shorter than a 3x3's — and why the last step sorts both layers."] },
      ],
    },
    {
      id: "pbl",
      title: "Both layers at once",
      eyebrow: "Step 3 · PBL",
      blocks: [
        { kind: "p", text: "**Goal:** solved. Each layer is in one of three states — its corners home (headlights on all four sides), two **next to each other** changed (headlights on one side), or two **across** changed (no headlights). Look at both layers; the case is the pair." },
        { kind: "cases", cases: [
          pbl("Adj", "Top: next to each other", "Headlights on one side of the top; the bottom is right.", "The headlights at the front."),
          pbl("Opp", "Top: across", "No headlights on top; the bottom is right.", undefined),
          pbl("Adj Adj", "Both: next to each other", "Headlights on one side of each layer.", "Both at the front, one above the other."),
          pbl("Adj Opp", "Top next to each other, bottom across", "Headlights on one side of the top, none on the bottom.", "The top's headlights at the front."),
          pbl("Opp Adj", "Top across, bottom next to each other", "No headlights on top, one side of the bottom has them.", "The bottom's headlights at the front."),
          pbl("Opp Opp", "Both: across", "No headlights anywhere.", undefined),
        ] },
        { kind: "p", text: "A case with the top right and the bottom not is the first two, with the cube turned over. Finish with a turn of the top." },
        { kind: "callout", tone: "tip", title: "Next", text: ["CLL solves the top in one algorithm when the first step makes a whole layer; EG does the same from a side. Their sets are in Practice → Algorithms, and Practice → Recognition asks you to name their cases."] },
      ],
    },
  ],
};
