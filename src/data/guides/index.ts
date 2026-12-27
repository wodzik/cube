import type { Guide } from "./types";
import { GETTING_STARTED_GUIDE } from "./getting-started";
import { LAYER_BY_LAYER_GUIDE } from "./layer-by-layer";
import { LAST_LAYER_GUIDE } from "./last-layer";
import { ZETA_SLOTTING_GUIDE } from "./zeta-slotting";
import { BEGINNER_F2L_GUIDE } from "./beginner-f2l";
import { POCKET_FIRST_SOLVE_GUIDE, POCKET_ORTEGA_GUIDE } from "./pocket";
import { BLD_BASICS_GUIDE, BLD_M2_GUIDE, BLD_OP_GUIDE } from "./blind";

export type { Guide, GuideBlock, GuideCase, GuideDemo, GuideSection } from "./types";

/** In the order of their sections (academySections); within "basics", the order to read them in. */
export const GUIDES: Guide[] = [GETTING_STARTED_GUIDE, LAYER_BY_LAYER_GUIDE, LAST_LAYER_GUIDE, ZETA_SLOTTING_GUIDE, BEGINNER_F2L_GUIDE, BLD_BASICS_GUIDE, BLD_OP_GUIDE, BLD_M2_GUIDE];

/** The 2x2's guides (its Academy has no sections): in the order to read them in. */
export const POCKET_GUIDES: Guide[] = [POCKET_FIRST_SOLVE_GUIDE, POCKET_ORTEGA_GUIDE];

export function guideById(id: string): Guide | undefined {
  return [...GUIDES, ...POCKET_GUIDES].find((g) => g.id === id);
}

/** The guides of one section, the reference pages, or the 2x2's. */
export const guidesIn = (category: Guide["category"]): Guide[] => [...GUIDES, ...POCKET_GUIDES].filter((g) => g.category === category);
