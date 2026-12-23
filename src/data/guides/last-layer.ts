/**
 * "The last layer, corners first" — the 4-look last layer this app
 * teaches: orient corners with F (sexy)ⁿ F', Sune/Antisune and the A / B
 * blocks; orient edges (OLL 28/57/20); permute corners with A + B / B + A;
 * permute edges (Ua/Ub/H/Z). Every algorithm comes straight from the
 * Academy lesson (data/academy.ts) via academyAlg(), so guide and drill
 * can't drift apart, and each section links into the matching drill step.
 *
 * Recognition text was written from the engine's description of each case
 * scene (which yellow stickers face where) and is pinned by guides.test.ts.
 */

import type { Guide } from "./types";
import { academyAlg, previewOf, solveCase, SOLVED_SETUP } from "./helpers";

const CO = (algId: string) => academyAlg("co", algId);
const EO = (algId: string) => academyAlg("eo", algId);
const CP = (algId: string) => academyAlg("cp", algId);
const EP = (algId: string) => academyAlg("epll", algId);

export const LAST_LAYER_GUIDE: Guide = {
  id: "last-layer",
  title: "The last layer, corners first",
  tagline: "Four looks — orient the corners, orient the edges, permute the corners, permute the edges — built from the sexy move and two blocks, A and B, that do double duty.",
  category: "basics",
  readingTime: "~30 min",
  prerequisites: ["layer-by-layer"],
  // Look 1's headlights case: F, one sexy move, F' — corners' yellow stickers only.
  preview: previewOf(CO("sexy1"), "ll-corners-orient"),
  intro: [
    "With two layers done, the last layer is solved in two phases — first make the top yellow (**orientation**), then move the pieces into their right spots (**permutation**) — and in each phase we do the **corners first, then the edges**. That's four looks at the cube, with a short algorithm each time.",
    "Your first solve needs **four algorithms** — one per look, repeated until that look is done. Each section starts with that one. The other cases in it are shortcuts: they do the same job in one go, and you can add them later, one at a time. Each section ends with a button that opens the matching Academy drill.",
  ],
  sections: [
    {
      id: "four-looks",
      title: "Four looks",
      eyebrow: "Overview",
      blocks: [
        { kind: "list", ordered: true, items: ["**Orient the corners** — get all four corner yellow stickers facing up.", "**Orient the edges** — get the edge yellow stickers up too; the whole top is yellow.", "**Permute the corners** — move the corners into their correct spots.", "**Permute the edges** — cycle the edges home; solved."] },
        { kind: "p", text: "The shortcuts have a trick of their own: look 1 has two building blocks, **A** and **B**, and look 3's two algorithms are literally A followed by B, and B followed by A." },
        { kind: "callout", tone: "tip", title: "Headlights", text: ["Two corners next to each other whose yellow stickers both point out of the **same** side look like a pair of headlights. Several cases are recognised by where the headlights are — and \"hold the headlights on the left\" means turn the whole cube (not just the top) so that side is on your left."] },
        { kind: "callout", tone: "warning", title: "Do every algorithm to its end", text: ["Every algorithm here breaks the two layers you've solved and puts them back with its last moves. Keep the same side in front from the first move to the last, and don't stop to look in the middle."] },
        { kind: "callout", tone: "note", title: "Skipping a look", text: ["Sometimes a look is already done — all four corners yellow, say. Go straight to the next one."] },
      ],
    },
    {
      id: "orient-corners",
      title: "Orient the corners",
      eyebrow: "Look 1",
      blocks: [
        { kind: "p", text: "Ignore the edges completely for now — the demos hide them. Look only at the four corners of the top layer and **count how many already have yellow on top**." },
        { kind: "p", text: "**For your first solve: Sune, up to three times.** Turn the top until the cube matches the line for your count, do Sune, then count again:" },
        { kind: "list", items: ["**One** yellow corner — put it at the front-left.", "**None** — the front-left corner shows its yellow on the **left** side.", "**Two** — the front-left corner shows its yellow at the **front**, facing you."] },
        {
          kind: "cases",
          cases: [
            solveCase("co-sune", "One done · Sune", "One corner has yellow up, and the front-right corner's yellow sticker faces you when the done corner is at the front-left.", "Done corner at the front-left, front-right corner showing yellow to the front.", CO("sun"), "ll-corners-orient", { note: "The one case Sune finishes in a single go." }),
          ],
        },
        { kind: "p", text: "**Shortcuts: one algorithm per case.** Three of them are the same idea — an `F`, the sexy move one, two or three times, an `F'`. Two are the blocks **A** (sexy move + sledgehammer) and **B**, which look 3 reuses. Find yours by the count." },
        { kind: "p", text: "**No corner yellow.** How many sides show headlights?" },
        {
          kind: "cases",
          cases: [
            solveCase("co-pi", "None done · one pair of headlights", "No corner has yellow up. One side shows headlights; the other two yellow stickers point front and back.", "Headlights on the left.", CO("sexy2"), "ll-corners-orient", { note: "Two sexy moves inside F … F'." }),
            solveCase("co-h", "None done · two pairs of headlights", "No corner has yellow up. Headlights at the front and at the back; nothing on the left or right.", "Headlights facing you and away from you.", CO("sexy3"), "ll-corners-orient", { note: "Three sexy moves inside F … F'." }),
          ],
        },
        { kind: "p", text: "**One corner yellow.** Sune above — or its mirror image:" },
        {
          kind: "cases",
          cases: [
            solveCase("co-antisune", "One done · Antisune", "One corner has yellow up, and the front-right corner's yellow sticker faces right when the done corner is at the back-right.", "Done corner at the back-right, front-right corner showing yellow to the right.", CO("antisun"), "ll-corners-orient", { note: "If you can only see one done corner but the front-right yellow faces the other way, you're holding it for Sune — turn the cube a quarter and check again." }),
          ],
        },
        { kind: "p", text: "**Two corners yellow.** Are the other two diagonal, or next to each other? Next to each other: do their yellows point out of the same side (headlights), or apart?" },
        {
          kind: "cases",
          cases: [
            solveCase("co-headlights", "Two done · headlights", "Two corners have yellow up. The other two are next to each other, and their yellow stickers point out of the same side.", "Headlights on the left.", CO("sexy1"), "ll-corners-orient", { note: "One sexy move inside F … F'." }),
            solveCase("co-a", "Two done · facing apart", "Two corners have yellow up. The other two are next to each other, but one yellow sticker points at you and the other away from you.", "Those two corners on the left, the one pointing at you at the front.", CO("block-a"), "ll-corners-orient", { note: "Algorithm A — a sexy move followed by a sledgehammer. Remember it: you'll use it again later." }),
            solveCase("co-b", "Two done · diagonal", "Two corners have yellow up, and they're diagonally opposite each other.", "A twisted corner at the front-left with its yellow facing you; the other twisted corner is then at the back-right with its yellow facing right.", CO("block-b"), "ll-corners-orient", { note: "Algorithm B. Remember it too: you'll use it again later." }),
          ],
        },
        { kind: "practice", lessonId: "4lll-corners-first", stepId: "co", label: "Drill Sune and the shortcuts in the Academy" },
        { kind: "stage", stageId: "corners-up", label: "Then turn the corners of a random case — step 4 of your first solve" },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — corners oriented", text: ["All four corners show yellow on top. The edges can still be anything — we haven't touched them on purpose."], demo: { setup: SOLVED_SETUP, alg: "", mask: "ll-corners-orient", label: "Four yellow corners" } },
      ],
    },
    {
      id: "orient-edges",
      title: "Orient the edges",
      eyebrow: "Look 2",
      blocks: [
        { kind: "p", text: "Now the edges. With the corners done, either none, two or all four of the top edges still have their yellow sticker on the side." },
        { kind: "p", text: "**For your first solve: one algorithm.** Two flipped edges next to each other: hold them at the front and the right, and it's done in one go. Two opposite each other, or all four: do it from any angle and look again — all four become two opposite, two opposite become two next to each other. It has the wide turn `r` and the slice `M`: see Getting started if those are new." },
        {
          kind: "cases",
          cases: [
            solveCase("eo-adjacent", "Two flipped, next to each other", "Two edges next to each other show yellow on the side.", "The flipped edges at the front and the right.", EO("oll28"), "ll-orient", { note: "OLL 28. It flips these two and leaves the corners alone." }),
          ],
        },
        { kind: "p", text: "**Shortcuts.**" },
        {
          kind: "cases",
          cases: [
            solveCase("eo-opposite", "Two flipped, opposite", "Two edges opposite each other show yellow on the side.", "The flipped edges at the front and the back.", EO("oll57"), "ll-orient", { note: "OLL 57." }),
            solveCase("eo-all", "All four flipped", "No edge has yellow up.", "Any way.", EO("oll20"), "ll-orient", { note: "OLL 20 — one algorithm instead of three goes of the first." }),
          ],
        },
        { kind: "practice", lessonId: "4lll-corners-first", stepId: "eo", label: "Drill the edge cases in the Academy" },
        { kind: "stage", stageId: "edges-up", label: "Then flip the edges of a random case — step 5" },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — top face yellow", text: ["The whole top face is yellow. The sides of the top layer are still mixed up — that's the next two looks."], demo: { setup: SOLVED_SETUP, alg: "", mask: "ll-orient", label: "Top face complete" } },
      ],
    },
    {
      id: "permute-corners",
      title: "Permute the corners",
      eyebrow: "Look 3",
      blocks: [
        { kind: "p", text: "The top is yellow; now the corners have to go to their right spots. Look around the four sides of the top layer for **headlights** again: two corners showing the same colour on one side. They don't have to match the centre below yet — the top can be turned afterwards." },
        { kind: "list", items: ["Headlights on **one** side — the two corners on the other side need to swap.", "Headlights on **no** side — two diagonal corners need to swap.", "Headlights on **all four** sides — the corners are done: go to look 4."] },
        { kind: "p", text: "**For your first solve: A + B only.** No headlights? Do it from any angle: headlights appear, and a second go finishes." },
        {
          kind: "cases",
          cases: [
            solveCase("cp-adjacent", "Two correct, next to each other", "One side shows headlights; the two corners on the other side need to swap.", "Headlights on the left.", CP("a-plus-b"), "ll-corners", { note: "A then B. It swaps the two corners on the right. (Speedcubers know it as the T permutation.)" }),
          ],
        },
        { kind: "p", text: "**Shortcut.**" },
        {
          kind: "cases",
          cases: [
            solveCase("cp-diagonal", "Two correct, diagonal", "No headlights on any side: two diagonal corners need to swap.", "Any way.", CP("b-plus-a"), "ll-corners", { note: "B then A. It swaps two diagonal corners, and from any angle the corners come out right. (The Y permutation.)" }),
          ],
        },
        { kind: "practice", lessonId: "4lll-corners-first", stepId: "cp", label: "Drill A + B in the Academy" },
        { kind: "stage", stageId: "corners-home", label: "Then place the corners of a random case — step 6" },
        { kind: "callout", tone: "checkpoint", title: "Checkpoint — corners placed", text: ["Turn the top until every corner matches the centres. All four corners are now solved; only the four top edges are left."], demo: { setup: SOLVED_SETUP, alg: "", mask: "ll-corners", label: "Corners solved" } },
      ],
    },
    {
      id: "permute-edges",
      title: "Permute the edges",
      eyebrow: "Look 4",
      blocks: [
        { kind: "p", text: "The last look. Turn the top until the corners match the centres below them, then look at the edges between them. Either one side is a full **bar** of its colour — that edge is home and the other three go round — or no side is, and two pairs swap. Bars all round: you're done." },
        { kind: "p", text: "**For your first solve: Ua only.** Hold the bar at the back and do Ua; if the cube isn't solved, do it once more. No bar: do Ua from any angle, and one appears." },
        {
          kind: "cases",
          cases: [
            solveCase("ep-ua", "One bar · front edge belongs right", "One side is a full bar; of the other three edges, the one at the front belongs on the right.", "The bar at the back.", EP("ua"), "ll", { note: "Ua permutation." }),
          ],
        },
        { kind: "p", text: "**Shortcuts.**" },
        {
          kind: "cases",
          cases: [
            solveCase("ep-ub", "One bar · front edge belongs left", "One side is a full bar; the edge at the front belongs on the left.", "The bar at the back.", EP("ub"), "ll", { note: "Ub permutation — the same as Ua twice." }),
            solveCase("ep-h", "No bar · opposite swaps", "Front and back need to swap, and left and right need to swap.", "Any way.", EP("h"), "ll", { note: "H permutation." }),
            solveCase("ep-z", "No bar · neighbour swaps", "Two pairs of neighbouring edges need to swap.", "So that front↔left and back↔right are the swaps.", EP("z"), "ll", { note: "Z permutation." }),
          ],
        },
        { kind: "practice", lessonId: "4lll-corners-first", stepId: "epll", label: "Drill the edge permutations in the Academy" },
        { kind: "stage", stageId: "edges-home", label: "Then finish a random case — step 7, a solved cube" },
        { kind: "callout", tone: "checkpoint", title: "Solved!", text: ["Turn the top to line everything up. That's the whole cube."], demo: { setup: SOLVED_SETUP, alg: "", mask: "full", label: "Done" } },
      ],
    },
    {
      id: "impossible",
      title: "A case that isn't here",
      eyebrow: "Troubleshooting",
      blocks: [
        { kind: "p", text: "With both layers below solved, every last layer is one of the cases above. If yours isn't, check the first two layers first — one wrong piece there changes everything on top." },
        { kind: "p", text: "If they're right, the cube was put together wrong or a corner was twisted by hand, and no algorithm can fix it. These are the signs:" },
        { kind: "list", items: ["**One or three edges** have yellow on the side in look 2.", "All the other corners have yellow up, and **a single corner** is twisted.", "Everything is solved except **two pieces** that need to swap."] },
        { kind: "p", text: "Twist that corner back in place, or take the cube apart and put it together solved. Then scramble it by turning." },
      ],
    },
    {
      id: "next",
      title: "What's next",
      eyebrow: "Keep going",
      blocks: [
        { kind: "p", text: "Solve it ten more times. The first two layers will get faster on their own; the last layer gets faster by drilling the algorithms until your hands do them without thinking." },
        { kind: "list", items: ["**Time yourself** in the Solve tab — with a smart cube it detects the solve automatically.", "**Drill the last layer** in the Academy: each look above has its own practice mode.", "**Learn F2L** to solve the first two layers in pairs — the single biggest speed-up after this method."] },
        { kind: "guideLink", guideId: "beginner-f2l", label: "Beginner F2L", text: "Solve the first two layers in pairs — no algorithms to memorise." },
      ],
    },
  ],
};
