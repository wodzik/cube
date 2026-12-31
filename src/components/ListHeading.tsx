import type { ReactNode } from "react";

/** A part of a list's name; `line`: a line above it, between it and the part before. */
export function ListHeading({ line = false, children }: { line?: boolean; children: ReactNode }) {
  return <h4 className={`text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1 ${line ? "border-t border-white/10 pt-3 !mt-4" : ""}`}>{children}</h4>;
}
