/**
 * What a window of options is made of (Cube options, a page's Options): a
 * switch, one of a few, an action. PageOptions is the button for a page's bar.
 */

import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Popover } from "./Popover";

export function SwitchRow({ label, hint, on, onToggle, disabled = false }: { label: string; hint: string; on: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} onClick={onToggle} disabled={disabled} className="w-full flex items-center gap-4 px-3 py-2.5 rounded-lg text-left hover:bg-white/[0.04] disabled:opacity-50 transition-colors">
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-gray-100">{label}</span>
        <span className="block text-xs text-gray-400">{hint}</span>
      </span>
      <span className={`shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors ${on ? "bg-sky-500" : "bg-white/15"}`}>
        <span className={`block size-4 rounded-full bg-[#fff] transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

export function ActionRow({ icon, label, title, onClick, done = false }: { icon: ReactNode; label: string; title?: string; onClick: () => void; done?: boolean }) {
  return (
    <button onClick={onClick} title={title} className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${done ? "text-emerald-300" : "text-gray-200 hover:bg-white/[0.04]"}`}>
      {icon} {label}
    </button>
  );
}

export function ChoiceRow<T extends string>({ label, items, value, onChange }: { label: string; items: readonly { id: T; label: string; title?: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="px-3 pt-2 pb-2.5">
      <p className="text-sm font-medium text-gray-100 mb-2">{label}</p>
      <div role="radiogroup" aria-label={label} className={`grid gap-1 ${items.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {items.map((i) => (
          <button
            key={i.id}
            role="radio"
            aria-checked={value === i.id}
            title={i.title}
            onClick={() => onChange(i.id)}
            className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors ${value === i.id ? "bg-sky-500/15 text-sky-300" : "bg-white/[0.04] text-gray-400 hover:text-gray-100"}`}
          >
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Options" on a page's bar: what's set once and left. */
export function PageOptions({ children, icon }: { children: ReactNode; /** In place of the word, where there's no room for it. */ icon?: ReactNode }) {
  return (
    <Popover
      label="Options"
      onPage
      trigger={
        icon ?? (
          <>
            <SlidersHorizontal size={13} /> Options
          </>
        )
      }
      buttonClassName="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-300 border border-white/10 bg-white/[0.03] hover:text-white hover:bg-white/[0.07] aria-expanded:text-white aria-expanded:bg-white/[0.09] transition-colors"
      className="w-80 p-1.5"
    >
      {() => children}
    </Popover>
  );
}
