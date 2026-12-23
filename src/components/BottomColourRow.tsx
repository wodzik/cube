/** In a window of options (OptionRows): the colour held down. */

import type { Face } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../logic/trainerCatalog";

export function BottomColourRow({ label, value, onChange }: { label: string; value: Face; onChange: (face: Face) => void }) {
  return (
    <div className="px-3 pt-2 pb-2.5">
      <p className="text-sm font-medium text-gray-100 mb-1.5">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex items-center gap-2">
        {BOTTOM_COLOURS.map(([face, name, colour]) => (
          <button
            key={face}
            role="radio"
            onClick={() => onChange(face)}
            title={`${name} down`}
            aria-label={`${name} down`}
            aria-checked={value === face}
            className={`icon-hit ${value === face ? "" : "opacity-50 hover:opacity-100"} transition-opacity`}
          >
            <span className={`size-6 rounded-md border transition-transform ${value === face ? "border-white/80 scale-110" : "border-white/10"}`} style={{ background: colour }} />
          </button>
        ))}
      </div>
    </div>
  );
}
