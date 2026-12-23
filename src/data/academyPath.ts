/**
 * The first solve (GLOSSARY): what a beginner has to get, counted — three
 * stages done on a case, then the last layer's required algorithms. The
 * algorithms are read from the lesson, so the count follows `required`.
 */

import { FOUR_LOOK_LL_CORNERS_FIRST } from "./academy";

export type StageId = "cross" | "first-layer" | "second-layer";

export interface PathStage {
  kind: "stage";
  id: StageId;
  title: string;
  /** What to do, said to someone holding the cube. */
  goal: string;
  /** Where it's explained. */
  guide: { id: string; section: string };
  /** Its cases one at a time, where it has any. */
  drill?: { lessonId: string; stepId: string };
}

export interface PathAlg {
  kind: "alg";
  /** "<step>/<algorithm>" of the last-layer lesson. */
  id: string;
  title: string;
  lessonId: string;
  stepId: string;
  algId: string;
}

export type PathItem = PathStage | PathAlg;

const STAGES: PathStage[] = [
  {
    kind: "stage",
    id: "cross",
    title: "White cross",
    goal: "Make the white cross on the bottom: four white edges, each matching the centre beside it.",
    guide: { id: "layer-by-layer", section: "cross" },
  },
  {
    kind: "stage",
    id: "first-layer",
    title: "First layer",
    goal: "The cross is done. Put the four white corners in: the whole bottom layer.",
    guide: { id: "layer-by-layer", section: "corners" },
    drill: { lessonId: "two-first-layers", stepId: "corners" },
  },
  {
    kind: "stage",
    id: "second-layer",
    title: "Second layer",
    goal: "The first layer is done. Put the four middle edges in: two layers.",
    guide: { id: "layer-by-layer", section: "second-layer" },
    drill: { lessonId: "two-first-layers", stepId: "edges" },
  },
];

/** Short names for the bar: the lesson's say how to recognise the case. */
const ALG_TITLES: Record<string, string> = { "co/sun": "Sune", "eo/oll28": "Edge flip", "cp/a-plus-b": "A + B", "epll/ua": "Ua" };

export const FIRST_SOLVE: readonly PathItem[] = [
  ...STAGES,
  ...FOUR_LOOK_LL_CORNERS_FIRST.steps.flatMap((step) =>
    step.algs
      .filter((a) => a.required)
      .map((a): PathAlg => {
        const id = `${step.id}/${a.id}`;
        return { kind: "alg", id, title: ALG_TITLES[id] ?? a.name, lessonId: FOUR_LOOK_LL_CORNERS_FIRST.id, stepId: step.id, algId: a.id };
      })
  ),
];

export const pathStage = (id: string): PathStage | undefined => STAGES.find((s) => s.id === id);
export const pathAlg = (lessonId: string, stepId: string, algId: string): PathAlg | undefined =>
  FIRST_SOLVE.find((i): i is PathAlg => i.kind === "alg" && i.lessonId === lessonId && i.stepId === stepId && i.algId === algId);
