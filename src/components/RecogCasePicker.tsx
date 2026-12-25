/**
 * Which cases Recognition asks for: every case a chip, lit when it's in, under
 * its group's name (which turns the whole group on or off).
 */

import { keepFocus } from "./Tabs";

interface RecogCasePickerProps {
  groups: { group: string; ids: string[] }[];
  isOn: (id: string) => boolean;
  onChange: (ids: string[], on: boolean) => void;
  /** Chips wide enough for a name of words ("Anti Sune", "Opp Adj"), not a number. */
  wide?: boolean;
}

export function RecogCasePicker({ groups, isOn, onChange, wide = false }: RecogCasePickerProps) {
  const all = groups.flatMap((g) => g.ids);
  const count = all.filter(isOn).length;
  return (
    <section aria-label="Cases" className="w-full lg:w-56 flex flex-col gap-4 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-gray-200">Cases</h2>
        <span className="text-xs text-gray-500 tabular-nums">
          {count} of {all.length}
        </span>
        <button onMouseDown={keepFocus} onClick={() => onChange(all, count < all.length)} className="ml-auto px-1 text-xs font-semibold text-gray-400 hover:text-white">
          {count < all.length ? "Select all" : "Clear"}
        </button>
      </div>
      {groups.map((g) => {
        const on = g.ids.filter(isOn).length;
        return (
          <div key={g.group}>
            <button
              onMouseDown={keepFocus} onClick={() => onChange(g.ids, on < g.ids.length)}
              title={on < g.ids.length ? `All of ${g.group}` : `None of ${g.group}`}
              className="w-full flex items-baseline justify-between mb-1.5 text-xs font-medium text-gray-400 hover:text-white"
            >
              {g.group}
              <span className="text-gray-600 tabular-nums">
                {on}/{g.ids.length}
              </span>
            </button>
            <div className={`grid gap-1 ${wide ? "grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))]"}`}>
              {g.ids.map((id) => (
                <button
                  key={id}
                  onMouseDown={keepFocus} onClick={() => onChange([id], !isOn(id))}
                  aria-pressed={isOn(id)}
                  className={`h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${isOn(id) ? "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25" : "bg-white/[0.03] text-gray-600 hover:text-gray-300 hover:bg-white/[0.07]"}`}
                >
                  {id.replace("OLL ", "")}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
