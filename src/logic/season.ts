/** Seasonal look (GLOSSARY): which one is on, from the setting and the date. */

export type Season = "christmas" | "newyear";
export type SeasonPreference = "auto" | Season | "off";
export const SEASON_PREFERENCES: readonly SeasonPreference[] = ["auto", "christmas", "newyear", "off"];

/** The season on a day, by the device's clock: Christmas 6–28 December, New Year 29 December – 1 January. */
export function seasonOn(date: Date): Season | null {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 0) return day === 1 ? "newyear" : null;
  if (month !== 11) return null;
  if (day >= 29) return "newyear";
  return day >= 6 ? "christmas" : null;
}

export const seasonShown = (preference: SeasonPreference, date: Date): Season | null =>
  preference === "off" ? null : preference === "auto" ? seasonOn(date) : preference;
