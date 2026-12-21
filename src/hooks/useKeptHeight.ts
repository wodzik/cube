/**
 * A slot that keeps the tallest height its content has had — so content that
 * comes and goes in it (the scramble, then the stage stepper during a solve,
 * then the scramble with the last solve's summary) doesn't move what's below
 * it each time. Starts over when the window's width changes (the content's
 * heights change with the width) and when `resetKey` changes (other content
 * from now on). Off (`enabled` false): no min-height.
 */

import { useLayoutEffect, useRef, useState } from "react";

export function useKeptHeight<T extends HTMLElement>(enabled = true, resetKey?: unknown): { ref: React.RefObject<T | null>; minHeight: number } {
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
  // A new resetKey: measure the content as it is now, without the old min-height — before paint.
  const lastKey = useRef(resetKey);
  useLayoutEffect(() => {
    const el = ref.current;
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    if (!enabled || !el) return;
    el.style.minHeight = "";
    const h = Math.ceil(el.getBoundingClientRect().height);
    // Put it back ourselves: when h is the old value React renders nothing new, and its style diff
    // (old minHeight = new) wouldn't write the cleared min-height back.
    el.style.minHeight = h ? `${h}px` : "";
    setMinHeight(h);
  }, [enabled, resetKey]);
  return { ref, minHeight: enabled ? minHeight : 0 };
}
