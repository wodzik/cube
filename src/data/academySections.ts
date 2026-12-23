/**
 * The Academy's sections (GLOSSARY): what its lessons and guides are split
 * into. Only "basics" is a path, read in order; the others are picked from.
 */

export type AcademySectionId = "basics" | "advanced" | "blind";

/** `bottom`: the face held down — white (U) for solving, as every guide says; blindfolded reads its letters with white up. */
export const ACADEMY_SECTIONS: readonly { id: AcademySectionId; title: string; about: string; bottom: "U" | "D" }[] = [
  { id: "basics", bottom: "U", title: "Layer by layer", about: "The method of your first solve. Start here and read them in order: the basics, the first two layers, then the last one." },
  { id: "advanced", bottom: "U", title: "More advanced algs", about: "Once you can solve the cube layer by layer: more algorithms, for faster ways through its middle. Pick either — they don't follow from each other." },
  { id: "blind", bottom: "D", title: "Blindfolded", about: "A separate skill: memorise the cube, then solve it without looking." },
];
