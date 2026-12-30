/**
 * CaseListItem — horizontal list row for a single algorithm case.
 *
 * Shared between AttackPage's queue (wrapped in SortableQueueItem for DnD)
 * and AlgorithmListView's list-mode rows.
 *
 * Renders: [left slot] [mini preview] [name / alg / stats] [edit button] [right slot].
 * The `left`/`right` slots let callers inject extra controls (drag handle,
 * status badge, checkbox, …) without coupling this component to either use-case.
 */

import { useState } from "react";
import { Pencil, Play, Video } from "lucide-react";
import { AlgWindow } from "./AlgWindow";
import type { AlgorithmCase, AttemptSource, DisplayConfig } from "../types/algorithm";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { resolveStickeringProps } from "../services/algGroupRegistry";
import { formatTime, computeVariantStatsForSource } from "../logic/statistics";

export interface CaseListItemProps {
  case_: AlgorithmCase;
  /** The group's (or subgroup's) resolved display config — merged here with the case's own Advanced override, if any. */
  groupDisplayConfig: DisplayConfig;
  /** Training and Attack track stats separately — which one's PB/Avg/Ao5 to show. */
  statsSource: AttemptSource;
  /** Highlight the row (e.g. currently active case). */
  isActive?: boolean;
  left?: React.ReactNode;
  right?: React.ReactNode;
  /** Before the buttons (e.g. the used-algorithm badge). */
  badge?: React.ReactNode;
  onEdit?: () => void;
  /** The picture (and a button) opens how the algorithm is done (default). false: the picture edits — for a row that can leave the list while the window is open (Attack's queue). */
  watch?: boolean;
  /** Jump straight to practicing this case now (clicking the name, or the play button). */
  onSelect?: () => void;
  className?: string;
}

export function CaseListItem({ case_, groupDisplayConfig, statsSource, isActive, left, right, badge, onEdit, watch = true, onSelect, className = "" }: CaseListItemProps) {
  const defV = getDefaultVariant(case_);
  const stats = defV ? computeVariantStatsForSource(defV.times, statsSource) : null;
  const displayConfig: DisplayConfig = { ...groupDisplayConfig, ...case_.displayConfigOverride };
  const [showPlayback, setShowPlayback] = useState(false);

  return (
    <div
      className={`group relative flex items-center gap-2.5 px-3 py-2.5 transition-colors ${
        isActive ? "bg-white/[0.04]" : "hover:bg-white/[0.03]"
      } ${className}`}
    >
      {isActive && <span className="absolute left-0 top-0 bottom-0 w-0.5" style={{ background: "var(--accent)" }} />}
      {left}

      <div
        className="w-9 h-9 rounded-lg overflow-hidden bg-gray-800/60 shrink-0 cursor-pointer"
        // The picture opens how it's done (the case's editing is under the pencil).
        onClick={(e) => {
          e.stopPropagation();
          if (defV && watch) setShowPlayback(true);
          else onEdit?.();
        }}
        title={defV && watch ? "Show how to perform this algorithm" : "Edit case"}
      >
        <AlgCaseVisualisation
          alg={defV?.alg ?? ""}
          visualization={displayConfig.cardVisualization}
          cameraLatitude={displayConfig.cameraLatitude}
          cameraLongitude={displayConfig.cameraLongitude}
          {...resolveStickeringProps(displayConfig.stickering)}
          className="size-full"
        />
      </div>

      <div
        className={`flex-1 min-w-0 ${onSelect || onEdit ? "cursor-pointer" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          if (onSelect) onSelect();
          else onEdit?.();
        }}
        title={onSelect ? "Practice this now" : onEdit ? "Edit algorithm" : undefined}
      >
        <p className={`text-sm font-medium truncate ${isActive ? "text-white" : "text-gray-300"}`} title={case_.name}>
          {case_.name}
        </p>
        <p className="text-[10px] text-gray-600 font-mono truncate mt-0.5">{defV?.alg ?? ""}</p>
        {stats && stats.count > 0 && (
          <div className="flex items-center gap-2 mt-0.5">
            {stats.bestTime !== null && <span className="text-[9px] text-emerald-500 font-mono">PB {formatTime(stats.bestTime)}</span>}
            {stats.mean !== null && <span className="text-[9px] text-gray-400 font-mono">Avg {formatTime(stats.mean)}</span>}
            {stats.ao5 !== null && <span className="text-[9px] font-mono" style={{ color: "var(--accent-bright)" }}>Ao5 {formatTime(stats.ao5)}</span>}
          </div>
        )}
      </div>

      {badge}
      {defV && watch && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowPlayback(true);
          }}
          className="icon-hit hover-reveal shrink-0 text-gray-600 hover:text-white transition-colors"
          title="Show how to perform this algorithm"
        >
          <Video size={12} />
        </button>
      )}
      {onSelect && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          className="icon-hit hover-reveal shrink-0 transition-colors"
          style={{ color: "var(--accent-bright)" }}
          title="Practice this now"
        >
          <Play size={12} fill="currentColor" />
        </button>
      )}

      {onEdit && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="icon-hit hover-reveal text-gray-700 hover:text-gray-300 transition-colors shrink-0"
          title="Edit case"
        >
          <Pencil size={11} />
        </button>
      )}

      {right}

      {showPlayback && defV && (
        <AlgWindow
          title={case_.name}
          subtitle={defV.name}
          alg={defV.alg}
          camera={{ latitude: displayConfig.cameraLatitude, longitude: displayConfig.cameraLongitude }}
          {...resolveStickeringProps(displayConfig.stickering)}
          onClose={() => setShowPlayback(false)}
        />
      )}
    </div>
  );
}
