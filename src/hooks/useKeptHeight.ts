/**
 * A slot that keeps the tallest height its content has had — so content that
 * comes and goes in it (the scramble, then the stage stepper during a solve,
 * then the scramble with the last solve's summary) doesn't move what's below
 * it each time. Starts over when the window's width changes (the content's
 * heights change with the width). Off (`enabled` false): no min-height.
 */

import { useLayoutEffect, useRef, useState } from "react";

export function useKeptHeight<T extends HTMLElement>(enabled = true): { ref: React.RefObject<T | null>; minHeight: number } {
  const ref = useRef<T | null>(null);
  const [minHeight, setMinHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof ResizeObserver === "undefined") return;
    const keep = () => setMinHeight((h) => Math.max(h, Math.ceil(el.getBoundingClientRect().height)));
    keep();
    const ro = new ResizeObserver(keep);
    ro.observe(el);
    // A new width: forget the old tallest (it was for another wrapping), measure afresh. Only the
    // width — phones fire resize when the URL bar hides on scroll or the keyboard opens.
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      setMinHeight(0);
    };
    window.addEventListener("resize", onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [enabled]);
  return { ref, minHeight: enabled ? minHeight : 0 };
}
