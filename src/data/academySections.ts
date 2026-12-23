/**
 * The Academy's sections (GLOSSARY): what its lessons and guides are split
 * into. Only "basics" is a path, read in order; the others are picked from.
 */

export type AcademySectionId = "basics" | "advanced" | "blind";

export const ACADEMY_SECTIONS: readonly { id: AcademySectionId; title: string; about: string }[] = [
  { id: "basics", title: "Layer by layer", about: "Your first solve. Start here and read them in order: the basics, the first two layers, then the last one." },
  { id: "advanced", title: "More advanced", about: "Once you can solve the cube: faster ways through its middle. Pick either — they don't follow from each other." },
  { id: "blind", title: "Blindfolded", about: "A separate skill: memorise the cube, then solve it without looking." },
];
