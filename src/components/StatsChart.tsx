/**
 * A stats chart of solve values (times by default, or e.g. move counts via
 * `values` + `formatValue`): the graph (SolvesGraph) of the last 25, 50, 100
 * or all of them, and the numbers under it, which are always of all. The chips
 * above switch the singles, each average and the best on and off. A fullscreen
 * button opens the same chart (sharing the same choices) in a bigger modal.
 */

import { memo, useEffect, useRef, useState } from "react";
import { LineChart, Maximize2 } from "lucide-react";
import { ao5, ao12, ao100, best, mean, formatTimeMs } from "../logic/statistics";
import { OverlayModal } from "./OverlayModal";
import { METRIC_COLOR, METRIC_LABEL, SolvesGraph } from "./SolvesGraph";
import { keepFocus } from "./Tabs";
import { useChartRange } from "../hooks/useChartRange";
import { useChartShown } from "../hooks/useChartShown";
import { CHART_RANGES, type ChartMetric, type ChartPoint, chartExtent, chartPoints } from "../logic/chartSeries";
import { valueAxis, type Axis } from "../logic/chartAxis";

interface StatsChartProps {
  /** Values in chronological order (oldest first) — solve times in ms by default; anything where lower is better works (e.g. move counts) given a matching `formatValue`. */
  values: number[];
  /** How a value is rendered on the axis, tooltip, and stat cards. Defaults to formatTimeMs. */
  formatValue?: (value: number) => string;
  showAo5?: boolean;
  showAo12?: boolean;
  showAo100?: boolean;
  /** A fixed pixel height, or "fill" to stretch to whatever height the parent gives it (needs a sized flex ancestor — see TrainerPanel's stats column, used by SolvePage's "stack" layout so the chart matches the timer+cube column's height instead of sitting at a fixed size). */
  height?: number | "fill";
  /** A solve in the graph was clicked: its place in `values` (a function that stays the same between renders). */
  onPick?: (i: number) => void;
}

const METRICS = ["single", "ao5", "ao12", "ao100", "best"] as const;

function StatCard({ label, value, accent }: { label: string; value: string | null; accent?: string }) {
  return (
    <div className="min-w-0 flex flex-col border-l-2 pl-1.5 sm:pl-2.5" style={{ borderColor: accent ?? "var(--color-gray-800)" }}>
      <span className="text-[10px] text-gray-500 uppercase tracking-wider sm:tracking-widest">{label}</span>
      <span className="font-mono text-[13px] sm:text-base font-semibold text-white tabular-nums">
        {value ?? <span className="text-gray-700">—</span>}
      </span>
    </div>
  );
}

function MetricChip({ metric, active, onClick }: { metric: ChartMetric; active: boolean; onClick: () => void }) {
  const color = METRIC_COLOR[metric];
  return (
    <button
      onMouseDown={keepFocus}
      onClick={onClick}
      aria-pressed={active}
      className="px-2 py-0.5 min-h-6 rounded-md text-[10px] font-semibold uppercase tracking-wider transition-colors border border-transparent"
      style={active ? { color, borderColor: color, background: `color-mix(in srgb, ${color} 14%, transparent)` } : { color: "var(--color-gray-600)" }}
    >
      {METRIC_LABEL[metric]}
    </button>
  );
}

interface ChartBodyProps {
  points: ChartPoint[];
  visible: Record<ChartMetric, boolean>;
  height: number | "fill";
  axis: Axis;
  currentAo5: number | null;
  currentAo12: number | null;
  currentAo100: number | null;
  pb: number | null;
  avg: number | null;
  formatValue: (value: number) => string;
  onPick?: (index: number) => void;
  /** The graph itself (the stat cards always show). */
  showGraph?: boolean;
}

function ChartBody({ points, visible, height, axis, currentAo5, currentAo12, currentAo100, pb, avg, formatValue, onPick, showGraph = true }: ChartBodyProps) {
  const graph = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!showGraph || !graph.current) return;
    const size = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    size.observe(graph.current);
    return () => size.disconnect();
  }, [showGraph]);
  const fill = height === "fill" && showGraph;
  return (
    <div className={`flex flex-col gap-4 ${fill ? "h-full" : ""}`}>
      {showGraph && (
      <div ref={graph} className={fill ? "flex-1 min-h-0" : "shrink-0"}>
        <SolvesGraph points={points} visible={visible} axis={axis} formatValue={formatValue} width={width} height={height === "fill" ? "100%" : height} onPick={onPick} />
      </div>
      )}

      {(() => {
        const figures: [label: string, value: string | null, accent?: string][] = [
          ["Ao5", currentAo5 ? formatValue(currentAo5) : null, METRIC_COLOR.ao5],
          ["Ao12", currentAo12 ? formatValue(currentAo12) : null, METRIC_COLOR.ao12],
          ["Ao100", currentAo100 ? formatValue(currentAo100) : null, METRIC_COLOR.ao100],
          ["Mean", avg ? formatValue(avg) : null],
          ["PB", pb ? formatValue(pb) : null, METRIC_COLOR.best],
        ];
        // A phone: the five in one row while they fit it (times under a minute); longer ones wrap, whole.
        const oneRow = figures.every(([, value]) => (value?.length ?? 0) <= 6);
        const row = oneRow ? "grid grid-cols-5 gap-x-1 sm:flex sm:flex-row sm:flex-wrap sm:justify-start sm:gap-x-8 sm:gap-y-3 shrink-0" : "flex flex-row flex-wrap justify-center sm:justify-start gap-x-8 gap-y-3 shrink-0";
        return (
          <div className={showGraph ? row : "flex flex-col gap-3 shrink-0"}>
            {figures.map(([label, value, accent]) => (
              <StatCard key={label} label={label} value={value} accent={accent} />
            ))}
          </div>
        );
      })()}
    </div>
  );
}

function StatsChartImpl({ values, formatValue = formatTimeMs, showAo5 = true, showAo12 = true, showAo100 = false, height = 200, onPick }: StatsChartProps) {
  const [visible, setVisible] = useState<Record<ChartMetric, boolean>>({
    single: true,
    ao5: showAo5,
    ao12: showAo12,
    ao100: showAo100,
    best: true,
  });
  const [range, setRange] = useChartRange();
  const [fullscreen, setFullscreen] = useState(false);
  // Show / hide the graph (the numbers stay, in one column) — shared with the layout around it.
  const [graphShown, toggleGraph] = useChartShown();
  // The fullscreen chart fills nearly the whole viewport — ResponsiveContainer
  // needs a concrete pixel height (percentage heights need a height-bounded
  // flex ancestor, which fights with the modal's own padding/header math more
  // than it's worth), so track viewport height directly and recompute on resize.
  const [viewportHeight, setViewportHeight] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 900));

  useEffect(() => {
    if (!fullscreen) return;
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    onResize();
    return () => window.removeEventListener("resize", onResize);
  }, [fullscreen]);

  const toggle = (metric: ChartMetric) => setVisible((v) => ({ ...v, [metric]: !v[metric] }));

  // With no data the chart still renders its frame (grid, axes, empty stat
  // cards) with a "No data yet" overlay — so the page shows WHERE the times
  // will land instead of a blank gap that looks like a missing feature.
  const finished = values.filter(Number.isFinite);
  const empty = finished.length === 0;
  // "all" and what's shorter than this series: a range as long as the series is all of it.
  const ranges = CHART_RANGES.filter((r) => r === "all" || r < values.length);
  const shownRange = ranges.includes(range) ? range : "all";
  const points = chartPoints(values, shownRange);
  const currentAo5 = ao5(values);
  const currentAo12 = ao12(values);
  const currentAo100 = ao100(values);
  const pb = best(values);
  const avg = mean(values);

  // Round ticks over what's drawn (times: when formatted as times).
  const time = formatValue === formatTimeMs;
  const extent = chartExtent(points, visible) ?? chartExtent(points, { ...visible, single: true });
  const axis = extent ? valueAxis(extent.min, extent.max, time) : valueAxis(0, time ? 20_000 : 20, time);

  const bodyProps = { points, visible, axis, currentAo5, currentAo12, currentAo100, pb, avg, formatValue, onPick: onPick && ((index: number) => onPick(index - 1)) };
  const fill = height === "fill" && graphShown;

  const choices = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
      <div role="group" aria-label="Lines" className="flex items-center gap-1">
        {METRICS.map((m) => (
          <MetricChip key={m} metric={m} active={visible[m]} onClick={() => toggle(m)} />
        ))}
      </div>
      {ranges.length > 1 && (
        <div role="group" aria-label="Solves shown" className="flex items-center rounded-lg bg-white/[0.05] p-0.5">
          {ranges.map((r) => (
            <button
              key={r}
              onMouseDown={keepFocus}
              onClick={() => setRange(r)}
              title={r === "all" ? "All solves" : `The last ${r} solves`}
              aria-pressed={r === shownRange}
              className={`px-2 min-h-5 rounded-md text-[10px] font-semibold tabular-nums transition-colors ${r === shownRange ? "text-white bg-white/[0.12]" : "text-gray-500 hover:text-gray-200"}`}
            >
              {r === "all" ? "All" : r}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className={fill ? "h-full flex flex-col" : ""}>
      <div className="flex items-start gap-1 mb-2 shrink-0">
        {graphShown && choices}
        <button
          onClick={toggleGraph}
          title={graphShown ? "Hide the chart" : "Show the chart"}
          aria-pressed={graphShown}
          className={`icon-hit ml-auto p-1 rounded-md transition-colors hover:bg-white/[0.06] ${graphShown ? "text-gray-400 hover:text-gray-200" : "text-gray-600 hover:text-gray-200"}`}
        >
          <LineChart size={14} />
        </button>
        {graphShown && (
          <button
            onClick={() => setFullscreen(true)}
            title="Open fullscreen"
            className="icon-hit p-1 rounded-md text-gray-600 hover:text-gray-200 hover:bg-white/[0.06] transition-colors"
          >
            <Maximize2 size={13} />
          </button>
        )}
      </div>

      <div className={`relative ${fill ? "flex-1 min-h-0" : ""}`}>
        <ChartBody {...bodyProps} height={height} showGraph={graphShown} />
        {empty && graphShown && (
          <div
            className="absolute inset-x-0 top-0 flex items-center justify-center text-gray-600 text-sm pointer-events-none"
            style={fill ? { height: "100%" } : { height }}
          >
            {values.length === 0 ? "No data yet" : "No finished solves yet"}
          </div>
        )}
      </div>

      {fullscreen && (
        <OverlayModal
          onClose={() => setFullscreen(false)}
          className="w-[94vw] h-full"
          header={choices}
        >
          {/* Chart height = card height minus header (≈64px), body padding
              (40px) and the Ao5/Ao12/... stat row under the chart (≈80px
              incl. gap) — so the whole thing fits without scrolling. */}
          <ChartBody
            {...bodyProps}
            // The solve opens in a window of its own: this one makes way.
            onPick={bodyProps.onPick && ((index) => { setFullscreen(false); bodyProps.onPick?.(index); })}
            height={Math.max(240, viewportHeight * 0.9 - 64 - 40 - 80)} />
        </OverlayModal>
      )}
    </div>
  );
}

/** Same values, element by element — pages build the array afresh on every render. */
function sameProps(a: StatsChartProps, b: StatsChartProps): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof StatsChartProps>;
  for (const k of keys) {
    if (k === "values") {
      if (a.values.length !== b.values.length || a.values.some((v, i) => v !== b.values[i])) return false;
    } else if (a[k] !== b[k]) return false;
  }
  return true;
}

/**
 * Re-renders only when its values (by content) or options change — not on every render of the
 * page around it (a running solve re-renders the page on each move).
 */
export const StatsChart = memo(StatsChartImpl, sameProps);
