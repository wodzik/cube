/**
 * Under a page's cube: one "Cube options" button with everything about the cube shown
 * — its hidden faces, the flat view, and with a smart cube connected the turn
 * arrows, the gyroscope and "Mark as solved" (the app keeps the cube's state
 * across pages: this is how to tell it the cube is solved). "Reset gyro" is
 * also a button of its own while the gyro is on: it's needed mid-session.
 */

import { useState, type ReactNode } from "react";
import { CheckCheck, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { useTurnArrows } from "../hooks/useTurnArrows";
import { useGyro } from "../hooks/useGyro";
import { type BackMode, type CaseViewPrefs, MAX_HINT_ELEVATION, MIN_HINT_ELEVATION } from "../hooks/useCaseViewPrefs";
import { Popover } from "./Popover";

const BACK_MODES: { id: BackMode; label: string; title: string }[] = [
  { id: "none", label: "Hidden", title: "Only the faces you see" },
  { id: "stickers", label: "Stickers", title: "The back's stickers floating behind the cube" },
  { id: "side-by-side", label: "Second cube", title: "The cube from behind, next to it" },
  { id: "top-right", label: "In the corner", title: "The cube from behind, small in the corner" },
];

const RESET_GYRO_TITLE = "Hold the cube as it's shown (white top, green front — or the page's colour down), then press: that's the starting point";

function SwitchRow({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={onToggle} className="w-full flex items-center gap-4 px-3 py-2.5 rounded-lg text-left hover:bg-white/[0.04] transition-colors">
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

function ActionRow({ icon, label, title, onClick, done = false }: { icon: ReactNode; label: string; title: string; onClick: () => void; done?: boolean }) {
  return (
    <button onClick={onClick} title={title} className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${done ? "text-emerald-300" : "text-gray-200 hover:bg-white/[0.04]"}`}>
      {icon} {label}
    </button>
  );
}

export function CubeOptions({ prefs }: { prefs?: CaseViewPrefs }) {
  const conn = useSmartCubeConnection();
  const { arrows, toggleArrows } = useTurnArrows();
  const { gyro, supported: hasGyro, toggleGyro, resetGyro } = useGyro();
  const [marked, setMarked] = useState(false);
  const cube = conn?.session ? conn : null;
  if (!prefs && !cube) return null;
  return (
    <>
      <Popover
        label="Cube options"
        onPage
        trigger={
          <>
            <SlidersHorizontal size={13} /> Cube options
          </>
        }
        buttonClassName="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-400 hover:text-gray-100 hover:bg-white/[0.06] aria-expanded:text-gray-100 aria-expanded:bg-white/[0.06] transition-colors"
        className="w-72 p-1.5"
      >
        {() => (
          <>
            {prefs && (
              <>
                <div className="px-3 pt-2 pb-2.5">
                  <p className="text-sm font-medium text-gray-100 mb-2">Back of the cube</p>
                  <div role="radiogroup" aria-label="Back of the cube" className="grid grid-cols-2 gap-1">
                    {BACK_MODES.map((m) => (
                      <button
                        key={m.id}
                        role="radio"
                        aria-checked={prefs.backMode === m.id}
                        title={m.title}
                        onClick={() => prefs.setBackMode(m.id)}
                        className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors ${prefs.backMode === m.id ? "bg-sky-500/15 text-sky-300" : "bg-white/[0.04] text-gray-400 hover:text-gray-100"}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {prefs.backMode === "stickers" && (
                    <label className="flex items-center gap-3 mt-3 text-xs text-gray-400">
                      Distance
                      <input
                        type="range"
                        min={MIN_HINT_ELEVATION}
                        max={MAX_HINT_ELEVATION}
                        step={0.05}
                        value={prefs.hintElevation}
                        onChange={(e) => prefs.setHintElevation(Number(e.target.value))}
                        className="flex-1 min-w-0 accent-sky-400"
                        title="How far the back stickers float from the cube"
                        aria-label="Back sticker distance"
                      />
                    </label>
                  )}
                </div>
                <SwitchRow label="Flat view" hint="The whole cube unfolded, by the 3D one" on={prefs.flatView} onToggle={prefs.toggleFlatView} />
              </>
            )}
            {cube && (
              <>
                <SwitchRow label="Turn arrows" hint="The next turn drawn on the cube" on={arrows} onToggle={toggleArrows} />
                {hasGyro && <SwitchRow label="Gyroscope" hint="The cube turns as you hold yours" on={gyro} onToggle={toggleGyro} />}
                <div className="mt-1.5 pt-1.5 border-t border-white/[0.06]">
                  {hasGyro && gyro && <ActionRow icon={<RotateCcw size={14} />} label="Reset gyro" title={RESET_GYRO_TITLE} onClick={resetGyro} />}
                  <ActionRow
                    icon={<CheckCheck size={14} />}
                    label={marked ? "Marked solved" : "Mark as solved"}
                    done={marked}
                    onClick={() => {
                      cube.markSolved();
                      setMarked(true);
                      setTimeout(() => setMarked(false), 1500);
                    }}
                    title={
                      cube.session!.info.capabilities.reset
                        ? "My cube is solved — track it from solved (scrambles and targets are planned again); the cube resets its own state too, so it connects as solved next time"
                        : "My cube is solved — track it from solved (scrambles and targets are planned again). This cube can't reset its own state, so the app remembers it and reads the cube that way on every connection"
                    }
                  />
                </div>
              </>
            )}
          </>
        )}
      </Popover>
      {cube && hasGyro && gyro && (
        <button onClick={resetGyro} title={`Reset gyro. ${RESET_GYRO_TITLE}`} aria-label="Reset gyro" className="p-2 rounded-xl text-gray-400 hover:text-gray-100 hover:bg-white/[0.06] transition-colors">
          <RotateCcw size={13} />
        </button>
      )}
    </>
  );
}
