/**
 * The first solve (GLOSSARY): what a beginner has to get, counted — seven
 * stages, each done on a case. The algorithms a stage takes are its drill
 * step's required ones, so the counts follow the lessons.
 */

import { ACADEMY_LESSONS } from "./academy";

export type StageId = "cross" | "first-layer" | "second-layer" | "corners-up" | "edges-up" | "corners-home" | "edges-home";

export interface PathStage {
  id: StageId;
  title: string;
  /** What to do, said to someone holding the cube. */
  goal: string;
  /** Its one algorithm, as the rule calls it. */
  algorithm?: string;
  /** How its algorithm gets there from every case: the rule, a line a count. Shown with the case. */
  rule?: string[];
  /** Where it's explained. */
  guide: { id: string; section: string };
  /** Its cases one at a time, where it has any. */
  drill?: { lessonId: string; stepId: string };
}

export type PathItem = PathStage;

const LAST_LAYER = "4lll-corners-first";

export const FIRST_SOLVE: readonly PathStage[] = [
  {
    id: "cross",
    title: "White cross",
    goal: "Make the white cross: four white edges, each matching the centre beside it.",
    guide: { id: "layer-by-layer", section: "cross" },
  },
  {
    id: "first-layer",
    title: "First layer",
    goal: "The cross is done. Put the four white corners in: the whole bottom layer.",
    guide: { id: "layer-by-layer", section: "corners" },
    drill: { lessonId: "first-layer", stepId: "corners" },
  },
  {
    id: "second-layer",
    title: "Second layer",
    goal: "The first layer is done. Put the four middle edges in: two layers.",
    guide: { id: "layer-by-layer", section: "second-layer" },
    drill: { lessonId: "second-layer", stepId: "edges" },
  },
  {
    id: "corners-up",
    title: "Corners up",
    goal: "Two layers are done. Turn the four top corners yellow side up — with Sune, up to three times.",
    algorithm: "Sune",
    rule: [
      "Count the top corners with yellow up, turn the top to match the line, do Sune, count again.",
      "**One** — put it at the front-left.",
      "**None** — the front-left corner shows its yellow on the **left** side.",
      "**Two** — the front-left corner shows its yellow at the **front**, facing you.",
    ],
    guide: { id: "last-layer", section: "orient-corners" },
    drill: { lessonId: LAST_LAYER, stepId: "co" },
  },
  {
    id: "edges-up",
    title: "Edges up",
    goal: "The corners are yellow. Flip the top edges until the whole top is yellow.",
    algorithm: "The flip",
    rule: [
      "Look at the top edges that show yellow on the side.",
      "**Two next to each other** — hold them at the front and the right, and do the flip: one go.",
      "**Two opposite, or all four** — do the flip from any angle and look again.",
    ],
    guide: { id: "last-layer", section: "orient-edges" },
    drill: { lessonId: LAST_LAYER, stepId: "eo" },
  },
  {
    id: "corners-home",
    title: "Corners home",
    goal: "The top is yellow. Get the four top corners into their places.",
    algorithm: "A + B",
    rule: [
      "Look for headlights: two corners showing the same colour on one side.",
      "**On one side** — hold them on the left and do A + B.",
      "**On no side** — do A + B from any angle; headlights appear, and a second go finishes.",
      "**On all four** — the corners are home already: turn the top until they match the centres.",
    ],
    guide: { id: "last-layer", section: "permute-corners" },
    drill: { lessonId: LAST_LAYER, stepId: "cp" },
  },
  {
    id: "edges-home",
    title: "Edges home",
    goal: "The corners are home. Send the last edges round — and the cube is solved.",
    algorithm: "Ua",
    rule: [
      "Turn the top until the corners match the centres, then look for a side that's a full bar of one colour.",
      "**A bar** — hold it at the back and do Ua; not solved yet: once more.",
      "**No bar** — do Ua from any angle, and one appears.",
    ],
    guide: { id: "last-layer", section: "permute-edges" },
    drill: { lessonId: LAST_LAYER, stepId: "epll" },
  },
];

const drillStep = (stage: PathStage) => (stage.drill ? ACADEMY_LESSONS.find((l) => l.id === stage.drill!.lessonId)?.steps.find((s) => s.id === stage.drill!.stepId) : undefined);

/** The algorithms a stage takes: its drill's required ones. None for the cross. */
export const stageAlgorithms = (stage: PathStage) => drillStep(stage)?.algs.filter((a) => a.required) ?? [];
export const algorithmsIn = (stage: PathStage): number => stageAlgorithms(stage).length;
export const algorithmsInAll = (): number => FIRST_SOLVE.reduce((sum, stage) => sum + algorithmsIn(stage), 0);

export const pathStage = (id: string): PathStage | undefined => FIRST_SOLVE.find((s) => s.id === id);
/** The stage a drill step belongs to. */
export const stageOfDrill = (lessonId: string, stepId: string): PathStage | undefined => FIRST_SOLVE.find((s) => s.drill?.lessonId === lessonId && s.drill.stepId === stepId);
