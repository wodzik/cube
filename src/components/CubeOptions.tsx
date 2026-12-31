/**
 * Under a page's cube: one "Cube options" button with everything about the cube shown
 * — its hidden faces, the flat view, and with a smart cube connected the turn
 * arrows, the gyroscope and "Mark as solved" (the app keeps the cube's state
 * across pages: this is how to tell it the cube is solved). "Reset gyro" is
 * also a button of its own while the gyro is on: it's needed mid-session.
 */

import { EDGE_MISORIENTED, EDGE_ORIENTED, MISORIENTED_DRAWN, type EdgeView } from "../logic/edgeView";
import type { EdgeViewChoice } from "../hooks/useEdgeView";
import { useState } from "react";
import { CheckCheck, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { useTurnArrows } from "../hooks/useTurnArrows";
import { useGyro } from "../hooks/useGyro";
import { type BackMode, type CaseViewPrefs, MAX_HINT_ELEVATION, MIN_HINT_ELEVATION } from "../hooks/useCaseViewPrefs";
import { ActionRow, ChoiceRow, SwitchRow } from "./OptionRows";
import { Popover } from "./Popover";

const BACK_MODES: { id: BackMode; label: string; title: string }[] = [
  { id: "none", label: "Hidden", title: "Only the faces you see" },
  { id: "stickers", label: "Stickers", title: "The back's stickers floating behind the cube" },
  { id: "side-by-side", label: "Second cube", title: "The cube from behind, next to it" },
  { id: "top-right", label: "In the corner", title: "The cube from behind, small in the corner" },
];

const RESET_GYRO_TITLE = "Hold the cube as it's shown (white top, green front — or the page's colour down), then press: that's the starting point";

const EDGE_VIEWS: { id: EdgeView; label: string; title: string }[] = [
  { id: "colours", label: "Own colours", title: "The edges as they are on the cube" },
  { id: "orientation", label: "By orientation", title: "Each edge by whether it is oriented: green for those that are, red for those that aren't" },
];

/** What the colours of "By orientation" say, under the cube while it is on. */
export function EdgeViewLegend() {
  const swatch = (color: string) => <span className="size-3 rounded-[3px]" style={{ background: color }} aria-hidden="true" />;
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
      <span className="flex items-center gap-1.5">{swatch(EDGE_ORIENTED)} oriented</span>
      <span className="flex items-center gap-1.5">
        {MISORIENTED_DRAWN ? (
          swatch(EDGE_MISORIENTED)
        ) : (
          <span className="flex gap-px" aria-hidden="true">
            <span className="w-1.5 h-3 rounded-l-[3px] bg-zinc-100" />
            <span className="w-1.5 h-3 rounded-r-[3px] bg-green-500" />
          </span>
        )}
        {MISORIENTED_DRAWN ? "not oriented" : "own colours — not oriented"}
      </span>
    </p>
  );
}

export function CubeOptions({ prefs, edges, flat = true, live = true, inWindow = false }: { prefs?: CaseViewPrefs; /** An edge-orientation exercise: how its edges are drawn. */ edges?: EdgeViewChoice | null; /** Under a cube in a window, not on the page: its options are that window's top layer (Popover). */ inWindow?: boolean; /** Offer the flat view (a place without room for it: false). */ flat?: boolean; /** Offer what is the smart cube's — arrows, gyroscope, "Mark as solved" (a played picture, not the cube in hand: false). */ live?: boolean }) {
  const conn = useSmartCubeConnection();
  const { arrows, toggleArrows } = useTurnArrows();
  const { gyro, supported: hasGyro, toggleGyro, resetGyro } = useGyro();
  const [marked, setMarked] = useState(false);
  const cube = live && conn?.session ? conn : null;
  if (!prefs && !cube && !edges) return null;
  return (
    <>
      <Popover
        label="Cube options"
        onPage={!inWindow}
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
            {edges && <ChoiceRow label="Edges" items={EDGE_VIEWS} value={edges.view} onChange={edges.set} />}
            {edges?.setWhole && edges.view === "colours" && (
              <SwitchRow label="Only white and yellow" hint="The edges' other stickers are grey: they say nothing of the orientation" on={!edges.whole} onToggle={() => edges.setWhole!(!edges.whole)} />
            )}
            {prefs && (
              <>
                <ChoiceRow label="Back of the cube" items={BACK_MODES} value={prefs.backMode} onChange={prefs.setBackMode} />
                  {prefs.backMode === "stickers" && (
                    <label className="flex items-center gap-3 px-3 pb-2.5 text-xs text-gray-400">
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
                {flat && <SwitchRow label="Flat view" hint="The whole cube unfolded, by the 3D one" on={prefs.flatView} onToggle={prefs.toggleFlatView} />}
              </>
            )}
            {cube && (
              <>
                <SwitchRow label="Turn arrows" hint="The next turn drawn on the cube" on={arrows} onToggle={toggleArrows} />
                {hasGyro && <SwitchRow label="Gyroscope" hint="The cube turns as you hold yours" on={gyro} onToggle={toggleGyro} />}
                <div className="mt-1.5 pt-1.5 border-t border-white/[0.06]">
                  {hasGyro && <ActionRow icon={<RotateCcw size={14} />} label="Reset gyro" title={RESET_GYRO_TITLE} onClick={resetGyro} />}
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
      {cube && hasGyro && (
        <button onClick={resetGyro} title={`Reset gyro. ${RESET_GYRO_TITLE}`} aria-label="Reset gyro" className="p-2 rounded-xl text-gray-400 hover:text-gray-100 hover:bg-white/[0.06] transition-colors">
          <RotateCcw size={13} />
        </button>
      )}
    </>
  );
}
