/** Seasonal look (GLOSSARY): which one is on, from the setting and the date. */

export type Season = "christmas" | "newyear" | "easter";
export type SeasonPreference = "auto" | Season | "off";
export const SEASON_PREFERENCES: readonly SeasonPreference[] = ["auto", "christmas", "newyear", "easter", "off"];

/** Easter Sunday of a year (the Western one: the Gregorian calendar's), as [month from 0, day]. */
export function easterSunday(year: number): [month: number, day: number] {
  // The "anonymous Gregorian" reckoning (Meeus/Jones/Butcher).
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31) - 1, (n % 31) + 1];
}

/** Days of Easter's look around the Sunday: from Palm Sunday to Easter Monday. */
const EASTER_FROM = -7;
const EASTER_TO = 1;

/** The season on a day, by the device's clock: Christmas 6–28 December, New Year 29 December – 1 January, Easter from Palm Sunday to Easter Monday. */
export function seasonOn(date: Date): Season | null {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 2 || month === 3) {
    const [m, d] = easterSunday(date.getFullYear());
    // (Whole days between the two, by the calendar: noon to noon, so a change of the clocks can't shift one.)
    const days = Math.round((new Date(date.getFullYear(), month, day, 12).getTime() - new Date(date.getFullYear(), m, d, 12).getTime()) / 86_400_000);
    return days >= EASTER_FROM && days <= EASTER_TO ? "easter" : null;
  }
  if (month === 0) return day === 1 ? "newyear" : null;
  if (month !== 11) return null;
  if (day >= 29) return "newyear";
  return day >= 6 ? "christmas" : null;
}

export const seasonShown = (preference: SeasonPreference, date: Date): Season | null =>
  preference === "off" ? null : preference === "auto" ? seasonOn(date) : preference;
