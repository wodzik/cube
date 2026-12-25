import { useEffect, useState } from "react";

/**
 * How much of the window's bottom the browser's own bars cover (px): some
 * phone browsers draw a toolbar over the page without making the window
 * shorter, and what's pinned to the bottom edge ends up under it.
 */
const MAX_TOOLBAR = 160;

export function useViewportBottomInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // (A zoomed page has a gap there too, and it's no toolbar: nor is anything taller than one.)
    const read = () => {
      const gap = Math.round(window.innerHeight - vv.height - vv.offsetTop);
      setInset(Math.abs(vv.scale - 1) < 0.01 && gap > 0 && gap <= MAX_TOOLBAR ? gap : 0);
    };
    read();
    vv.addEventListener("resize", read);
    vv.addEventListener("scroll", read);
    return () => {
      vv.removeEventListener("resize", read);
      vv.removeEventListener("scroll", read);
    };
  }, []);
  return inset;
}
