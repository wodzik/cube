/** The seasonal look of the whole app: its scene behind the page. Loaded only when one is on. */

import { useEffect } from "react";
import type { Season } from "../logic/season";
import { christmas } from "./christmas";
import { newYear } from "./newYear";
import { play } from "./stage";

export default function SeasonalLook({ season }: { season: Season }) {
  useEffect(() => {
    if (season === "christmas") return play(christmas());
    const scene = newYear();
    const stop = play(scene);
    return () => {
      stop();
      scene.end();
    };
  }, [season]);
  return null;
}
