/**
 * The two looks of "one of these" on a page's bar: Tabs (a joined strip) for
 * the page's main choice, Pills for what there is within it. Both scroll
 * sideways when they don't fit.
 */

import type { MouseEvent, ReactNode } from "react";

export interface TabItem<T> {
  id: T;
  label: ReactNode;
  title?: string;
  icon?: ReactNode;
}

/** A click leaves the keyboard with the page (its Space starts the timer); Tab still reaches them. */
export const keepFocus = (e: MouseEvent) => {
  // A field being typed in saves when it's left: leave it first.
  const field = document.activeElement;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.blur();
  e.preventDefault();
};

interface ChoiceProps<T> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** What's chosen here, for screen readers. */
  label: string;
  disabled?: boolean;
}

export function Tabs<T extends string | number>({ items, value, onChange, label, disabled = false }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="nav-scroll flex items-center gap-0.5 max-w-full overflow-x-auto rounded-xl bg-white/[0.05] p-0.5">
      {items.map((i) => (
        <button
          key={i.id}
          onMouseDown={keepFocus}
          onClick={() => onChange(i.id)}
          title={i.title}
          disabled={disabled}
          aria-pressed={value === i.id}
          className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-[10px] whitespace-nowrap transition ${value === i.id ? "text-white bg-white/[0.12]" : "text-gray-400 hover:text-gray-100"}`}
        >
          {i.icon}
          {i.label}
        </button>
      ))}
    </div>
  );
}

export const pillClass = (active: boolean) =>
  `shrink-0 flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg whitespace-nowrap transition ${active ? "text-white bg-white/[0.09]" : "text-gray-500 hover:text-gray-200 hover:bg-white/[0.04]"}`;

/** `caption`: the small word before them ("Slots", "Optimal"). */
export function Pills<T extends string | number>({ items, value, onChange, label, caption = false }: ChoiceProps<T> & { caption?: boolean }) {
  return (
    <div role="group" aria-label={label} className="nav-scroll flex items-center gap-1 max-w-full overflow-x-auto">
      {caption && <PillCaption>{label}</PillCaption>}
      {items.map((i) => (
        <button key={i.id} onMouseDown={keepFocus} onClick={() => onChange(i.id)} title={i.title} aria-pressed={value === i.id} className={pillClass(value === i.id)}>
          {i.icon}
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function PillCaption({ children }: { children: ReactNode }) {
  return <span className="text-[11px] text-gray-500 mr-1 shrink-0">{children}</span>;
}
