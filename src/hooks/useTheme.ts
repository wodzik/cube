/**
 * The theme: dark, light, or the system's (following the device as it
 * changes). Default is dark — every returning user with nothing stored, and
 * the app's un-attributed `:root` CSS values (style.css's
 * `[data-theme="light"]` block is the only light palette). index.html
 * applies the stored choice before first paint with the same rule
 * (resolveTheme), so there's no flash; this hook keeps it in step.
 */

import { useEffect, useState } from "react";

const STORAGE_KEY = "nact_theme";

export type ThemePreference = "dark" | "light" | "system";
export type Theme = "dark" | "light";

const LIGHT_QUERY = "(prefers-color-scheme: light)";

function readStored(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

/** The theme shown for a preference (index.html inlines the same rule). */
export function resolveTheme(preference: ThemePreference, systemIsLight: boolean): Theme {
  if (preference === "system") return systemIsLight ? "light" : "dark";
  return preference;
}

function systemIsLight(): boolean {
  return typeof matchMedia === "function" && matchMedia(LIGHT_QUERY).matches;
}

/** The status bar / browser chrome colour: the header's (gray-950) in each theme — index.html sets the same before first paint. */
const CHROME_COLOUR: Record<Theme, string> = { dark: "#0a0a0a", light: "#fafafa" };

function apply(theme: Theme) {
  if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
  else document.documentElement.removeAttribute("data-theme");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME_COLOUR[theme]);
}

export interface UseThemeReturn {
  preference: ThemePreference;
  theme: Theme;
  setPreference: (p: ThemePreference) => void;
}

export function useTheme(): UseThemeReturn {
  const [preference, setPref] = useState<ThemePreference>(readStored);
  const [systemLight, setSystemLight] = useState(systemIsLight);
  const theme = resolveTheme(preference, systemLight);

  useEffect(() => {
    if (preference !== "system" || typeof matchMedia !== "function") return;
    const mq = matchMedia(LIGHT_QUERY);
    const onChange = () => setSystemLight(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [preference]);

  useEffect(() => apply(theme), [theme]);

  const setPreference = (p: ThemePreference) => {
    setPref(p);
    try {
      localStorage.setItem(STORAGE_KEY, p);
    } catch {
      // localStorage unavailable — the choice just won't persist across reloads.
    }
  };

  return { preference, theme, setPreference };
}
