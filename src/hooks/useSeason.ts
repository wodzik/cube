/** The seasonal look: the setting (kept in this browser) and the one shown now. */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SEASON_PREFERENCES, type Season, type SeasonPreference, seasonShown } from "../logic/season";

const KEY = "nact_season";
const EVENT = "nact-season";

function read(): SeasonPreference {
  try {
    const v = localStorage.getItem(KEY) as SeasonPreference;
    return SEASON_PREFERENCES.includes(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

export function useSeasonPreference(): [SeasonPreference, (p: SeasonPreference) => void] {
  const set = useCallback((p: SeasonPreference) => {
    try {
      localStorage.setItem(KEY, p);
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [useSyncExternalStore(subscribe, read), set];
}

/** The season as it is now, for code outside React. */
export const seasonNow = (): Season | null => seasonShown(read(), new Date());

export function useSeason(): Season | null {
  const [preference] = useSeasonPreference();
  const [season, setSeason] = useState(seasonNow);
  useEffect(() => {
    const look = () => setSeason(seasonShown(preference, new Date()));
    look();
    // The day may change with the app open.
    const timer = setInterval(look, 30_000);
    return () => clearInterval(timer);
  }, [preference]);
  return season;
}
