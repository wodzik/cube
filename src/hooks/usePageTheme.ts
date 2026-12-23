/** The page's light / dark theme (data-theme on <html>), followed as it changes. */

import { useSyncExternalStore } from "react";

const read = (): "light" | "dark" => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");

function subscribe(changed: () => void): () => void {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watch.disconnect();
}

export const usePageTheme = () => useSyncExternalStore(subscribe, read);
