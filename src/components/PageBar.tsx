/**
 * PageBar — the bar at the top of every page, always in the same order: the
 * page's name, its main choice (Tabs), what's rarer on the right; under
 * them the second choice. Sticks under the app's header, with a line below so
 * the name isn't read as a heading of what follows.
 */

import type { ReactNode } from "react";

interface PageBarProps {
  title: string;
  /** Stays on the title's line, phones included: the session, a way back. */
  beside?: ReactNode;
  /** The page's main choice. Phones: a line of its own. */
  tabs?: ReactNode;
  /** The page's options and actions, at the right end. */
  right?: ReactNode;
  /** The second line: what there is within the main choice. */
  children?: ReactNode;
}

export function PageBar({ title, beside, tabs, right, children }: PageBarProps) {
  return (
    <header className="page-bar sticky top-(--header-h) z-30 flex flex-col gap-2 px-4 sm:px-6 py-2.5 bg-gray-950/95 border-b border-white/[0.08]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-h-8">
        <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">{title}</h1>
        {beside}
        {tabs && <div className="order-last sm:order-none w-full sm:w-auto min-w-0 flex flex-wrap items-center gap-x-3 gap-y-2">{tabs}</div>}
        {right && <div className="ml-auto flex flex-wrap items-center justify-end gap-2 min-w-0">{right}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">{children}</div>}
    </header>
  );
}
