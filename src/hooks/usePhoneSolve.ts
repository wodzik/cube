/**
 * How a solve looks on a phone (style.css, "Phones: a page by its phase"):
 * what stays beside the stages while it runs, and whether its summary comes
 * up when it's done. Kept in this browser.
 */

import { useCallback, useEffect, useState } from "react";

const SHOW_KEY = "nact_phone_solve_show";
const SUMMARY_KEY = "nact_phone_solve_summary";
const EVENT = "nact-phone-solve";

export type PhoneSolveShow = "timer" | "cube";

function read(): { show: PhoneSolveShow; summary: boolean } {
  try {
    return { show: localStorage.getItem(SHOW_KEY) === "cube" ? "cube" : "timer", summary: localStorage.getItem(SUMMARY_KEY) !== "false" };
  } catch {
    return { show: "timer", summary: true };
  }
}

export function usePhoneSolve() {
  const [prefs, setPrefs] = useState(read);
  useEffect(() => {
    const sync = () => setPrefs(read());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const set = useCallback((key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return {
    ...prefs,
    setShow: useCallback((show: PhoneSolveShow) => set(SHOW_KEY, show), [set]),
    toggleSummary: useCallback(() => set(SUMMARY_KEY, String(!read().summary)), [set]),
  };
}

/** A phone upright (under the `sm` breakpoint) or on its side — as style.css has it. */
const PHONE = "(max-width: 639px), (orientation: landscape) and (max-height: 500px) and (max-width: 950px)";

/** Whether the window is a phone's. */
export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => typeof matchMedia !== "undefined" && matchMedia(PHONE).matches);
  useEffect(() => {
    const query = matchMedia(PHONE);
    const look = () => setPhone(query.matches);
    query.addEventListener("change", look);
    return () => query.removeEventListener("change", look);
  }, []);
  return phone;
}
