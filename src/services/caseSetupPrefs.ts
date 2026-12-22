/** "Set up on cube" in Algorithms: on or off, and the colour you hold down (CFOP and Roux apart) — as chosen, else as in your latest solves. */

import type { Face } from "@wodzik/cubecore/core";
import { usualBottom } from "../logic/caseSetup";
import { BOTTOM_COLOURS, DEFAULT_BOTTOM } from "../logic/trainerCatalog";
import { getSolves } from "./solveStore";

const KEY = "nact_case_setup";

export interface CaseSetupPrefs {
  on: boolean;
  bottom: { CFOP?: Face; Roux?: Face };
}

export function readCaseSetupPrefs(): CaseSetupPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CaseSetupPrefs> | null;
    const face = (f: unknown) => BOTTOM_COLOURS.find(([x]) => x === f)?.[0];
    return { on: v?.on === true, bottom: { CFOP: face(v?.bottom?.CFOP), Roux: face(v?.bottom?.Roux) } };
  } catch {
    return { on: false, bottom: {} };
  }
}

export function saveCaseSetupPrefs(prefs: CaseSetupPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // not remembered
  }
}

/** The bottom colour when none was chosen. */
export const defaultBottom = (method: "CFOP" | "Roux"): Face => usualBottom(getSolves(), method) ?? DEFAULT_BOTTOM[method === "CFOP" ? "ll" : "roux"];
