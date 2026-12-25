import { useEffect, useState } from "react";

/**
 * How much of the window's bottom the browser's own bars cover (px): some
 * phone browsers draw a toolbar over the page without making the window
 * shorter, and what's pinned to the bottom edge ends up under it.
 */
export function useViewportBottomInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const read = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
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
