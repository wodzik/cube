/**
 * The graph of a stats chart: each solve a faint dot, the averages as lines
 * over them (the shade is under the steadiest of the usual two), a dotted line
 * for the best with a mark at each new one, and the latest values named at the
 * lines' ends where there's room. A solve far slower than the rest is an arrow
 * at the top edge (chartExtent).
 */

import { type MouseEvent, useEffect, useId, useRef } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ZIndexLayer, useIsTooltipActive, usePlotArea, useXAxisInverseScale, useXAxisScale, useYAxisScale } from "recharts";
import { formatTimeMs } from "../logic/statistics";
import type { Axis } from "../logic/chartAxis";
import { type ChartMetric, type ChartPoint, indexTicks } from "../logic/chartSeries";

export const METRIC_COLOR: Record<ChartMetric, string> = {
  single: "var(--color-gray-400)",
  // CSS variables: darker shades in the light theme, for contrast.
  ao5: "var(--metric-ao5)",
  ao12: "var(--metric-ao12)",
  ao100: "var(--metric-ao100)",
  best: "var(--metric-best)",
};
export const METRIC_LABEL: Record<ChartMetric, string> = { single: "Single", ao5: "Ao5", ao12: "Ao12", ao100: "Ao100", best: "PB" };

const AVERAGES = ["ao5", "ao12", "ao100"] as const;
const LINE_WIDTH = { ao5: 1.5, ao12: 2.5, ao100: 2.5 };
/** The page behind, around marks that lie over others. */
const SURFACE = "var(--color-gray-950)";
const TICK = { fill: "var(--color-gray-500)", fontSize: 10 };
/** Names at the lines' ends from this plot width on. */
const NAMES_FROM = 480;
const NAME_GAP = 14;

interface GraphProps {
  points: ChartPoint[];
  visible: Record<ChartMetric, boolean>;
  axis: Axis;
  formatValue: (value: number) => string;
  /** The chart's width (px), 0 before it's measured. */
  width: number;
}

function GraphTooltip({ active, payload, visible, formatValue, clickable }: { active?: boolean; payload?: { payload: ChartPoint }[]; visible: Record<ChartMetric, boolean>; formatValue: (v: number) => string; clickable: boolean }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  const touch = window.matchMedia("(hover: none)").matches;
  const rows = (["single", ...AVERAGES] as const).filter((m) => m === "single" || (visible[m] && p[m] !== undefined));
  return (
    <div className="bg-gray-900 border border-white/10 rounded-lg px-3 py-2 text-xs shadow-xl">
      <div className="flex items-baseline justify-between gap-4 mb-1 text-[11px] text-gray-500">
        Solve {p.index}
        {p.newBest && <span className="font-semibold" style={{ color: METRIC_COLOR.best }}>New best</span>}
      </div>
      {rows.map((m) => (
        <div key={m} className="flex items-center gap-2 text-gray-400">
          <span className="size-2 rounded-full shrink-0" style={{ background: METRIC_COLOR[m] }} />
          {METRIC_LABEL[m]}
          <span className="ml-auto pl-3 font-mono tabular-nums font-semibold text-gray-100">{p[m] === undefined ? (formatValue === formatTimeMs ? "DNF" : "—") : formatValue(p[m])}</span>
        </div>
      ))}
      {clickable && <div className="mt-1 text-[11px] text-gray-500">{touch ? "Tap again to open it" : "Click to open it"}</div>}
    </div>
  );
}

/** One path for all the dots: hundreds of circles would each be an element. */
const dots = (at: [number, number][], r: number) => at.map(([x, y]) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join("");

/** Under the lines: the dots, and the best. */
function Marks({ points, visible, axis }: Omit<GraphProps, "formatValue" | "width">) {
  const x = useXAxisScale();
  const y = useYAxisScale();
  const plot = usePlotArea();
  if (!x || !y || !plot) return null;
  const [lo, hi] = axis.domain;
  const r = points.length > 200 ? 1.5 : points.length > 60 ? 2 : 2.75;
  const singles = points.flatMap((p) => (p.single !== undefined && p.single <= hi ? [[x(p.index)!, y(p.single)!] as [number, number]] : []));
  const over = points.filter((p) => p.single !== undefined && p.single > hi);
  let line = "";
  if (visible.best)
    for (const p of points) {
      if (p.best === undefined || p.best < lo) continue;
      const [px, py] = [x(p.index)!.toFixed(1), y(p.best)!.toFixed(1)];
      line += line ? `H${px}V${py}` : `M${px} ${py}`;
    }
  const bests = visible.best ? points.filter((p) => p.newBest) : [];
  return (
    <g pointerEvents="none">
      {visible.single && <path d={dots(singles, r)} fill={METRIC_COLOR.single} fillOpacity={0.55} />}
      {visible.single && over.map((p) => <path key={p.index} d={`M${x(p.index)! - 4} ${plot.y + 8}l4 -6l4 6z`} fill={METRIC_COLOR.single} />)}
      {line && <path d={line} fill="none" stroke={METRIC_COLOR.best} strokeOpacity={0.6} strokeWidth={1.25} strokeDasharray="2 4" />}
      {bests.map((p) => (
        <circle key={p.index} cx={x(p.index)} cy={y(p.single!)} r={4} fill={METRIC_COLOR.best} stroke={SURFACE} strokeWidth={2} />
      ))}
    </g>
  );
}

/** Over the lines: where they stand now. */
function Ends({ points, visible, axis, formatValue, width }: GraphProps) {
  const x = useXAxisScale();
  const y = useYAxisScale();
  const plot = usePlotArea();
  const last = points[points.length - 1];
  if (!x || !y || !plot || !last) return null;
  const ends = ([...AVERAGES, "best"] as const)
    .filter((m) => visible[m] && last[m] !== undefined && last[m] >= axis.domain[0])
    .map((m) => ({ m, value: last[m]!, at: y(last[m]!)! }))
    .sort((a, b) => a.at - b.at);
  // The names keep clear of one another: down from the first, then back up from the bottom.
  const names = ends.map((e) => e.at);
  for (let i = 1; i < names.length; i++) names[i] = Math.max(names[i], names[i - 1] + NAME_GAP);
  let floor = plot.y + plot.height;
  for (let i = names.length - 1; i >= 0; i--) {
    names[i] = Math.min(names[i], floor);
    floor = names[i] - NAME_GAP;
  }
  return (
    <g pointerEvents="none">
      {ends.map(({ m, at }) => m !== "best" && <circle key={m} cx={x(last.index)} cy={at} r={4} fill={METRIC_COLOR[m]} stroke={SURFACE} strokeWidth={2} />)}
      {width >= NAMES_FROM &&
        ends.map(({ m, value }, i) => (
          <text key={m} x={plot.x + plot.width + 8} y={names[i] + 3.5} fontSize={11}>
            <tspan fill="var(--color-gray-500)">{METRIC_LABEL[m]} </tspan>
            <tspan fill="var(--color-gray-200)" fontWeight={600}>{formatValue(value)}</tspan>
          </text>
        ))}
    </g>
  );
}

/** Solves closer together than this (px) can't be tapped one by one: a second tap this near the one shown means it. */
const FINGER = 14;

/**
 * Clicks on the graph. The solve is worked out from the click itself: the
 * chart only knows of one once the pointer has moved over it. By touch the
 * first tap shows the solve, a second on it opens it while it's shown.
 */
function PickArea({ from, to, onPick }: { from: number; to: number; onPick: (index: number) => void }) {
  const solveAt = useXAxisInverseScale();
  const place = useXAxisScale();
  const plot = usePlotArea();
  const shown = useIsTooltipActive();
  /** By touch: the solve being shown. */
  const tapped = useRef<number | null>(null);
  useEffect(() => {
    if (!shown) tapped.current = null;
  }, [shown]);
  // (Not from the click: in older browsers it doesn't say.)
  const touch = useRef(false);
  if (!solveAt || !place || !plot) return null;
  const onClick = (e: MouseEvent<SVGRectElement>) => {
    const x = plot.x + e.clientX - e.currentTarget.getBoundingClientRect().left;
    const index = Math.min(to, Math.max(from, Math.round(Number(solveAt(x)))));
    if (!touch.current) return onPick(index);
    const before = tapped.current;
    const crowded = plot.width / Math.max(1, to - from) < FINGER;
    if (before !== null && (before === index || (crowded && before >= from && before <= to && Math.abs(place(before)! - x) <= FINGER))) {
      tapped.current = null;
      onPick(before);
    } else tapped.current = index;
  };
  return <rect x={plot.x} y={plot.y} width={plot.width} height={plot.height} fill="transparent" className="cursor-pointer" onPointerDown={(e) => (touch.current = e.pointerType === "touch")} onClick={onClick} />;
}

/** `onPick`: a solve (its number, from 1) was clicked. */
export function SolvesGraph({ points, visible, axis, formatValue, width, height, onPick }: GraphProps & { height: number | "100%"; onPick?: (index: number) => void }) {
  const id = useId();
  const from = points[0]?.index ?? 1;
  const to = Math.max(points[points.length - 1]?.index ?? 1, from);
  const shaded = visible.ao12 ? "ao12" : visible.ao5 ? "ao5" : visible.ao100 ? "ao100" : null;
  const last = points[points.length - 1];
  const names = width >= NAMES_FROM && last ? ([...AVERAGES, "best"] as const).filter((m) => visible[m] && last[m] !== undefined).map((m) => `${METRIC_LABEL[m]} ${formatValue(last[m]!)}`.length) : [];
  const side = points.length > 1 ? 6 : 0;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart
        data={points}
        margin={{ top: 8, right: names.length ? Math.max(...names) * 6.3 + 12 : 6, bottom: 0, left: 0 }}
        title="Solves chart — arrow keys step through the solves"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={shaded ? METRIC_COLOR[shaded] : "none"} stopOpacity={0.25} />
            <stop offset="1" stopColor={shaded ? METRIC_COLOR[shaded] : "none"} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis
          dataKey="index"
          type="number"
          domain={from === to ? [from - 1, to + 1] : [from, to]}
          ticks={points.length ? indexTicks(from, to) : []}
          padding={{ left: side, right: side }}
          allowDataOverflow
          tick={TICK}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          domain={axis.domain}
          ticks={axis.ticks}
          tickFormatter={axis.label}
          allowDataOverflow
          tick={TICK}
          tickLine={false}
          axisLine={false}
          // As wide as the longest label (a fixed 52px clipped "65:11.254").
          width={Math.max(...axis.ticks.map((t) => axis.label(t).length)) * 6.5 + 10}
        />
        <Tooltip content={<GraphTooltip visible={visible} formatValue={formatValue} clickable={!!onPick} />} cursor={{ stroke: "var(--color-gray-600)" }} isAnimationActive={false} />
        {/* Always a value, so every solve can be pointed at: a DNF, or with everything switched off. */}
        <Line dataKey="index" stroke="none" dot={false} activeDot={false} isAnimationActive={false} />
        <Marks points={points} visible={visible} axis={axis} />
        {shaded && <Area dataKey={shaded} type="monotone" stroke="none" fill={`url(#${id})`} connectNulls dot={false} activeDot={false} isAnimationActive={false} />}
        {AVERAGES.filter((m) => visible[m]).map((m) => (
          <Line key={m} dataKey={m} type="monotone" stroke={METRIC_COLOR[m]} strokeWidth={LINE_WIDTH[m]} strokeLinecap="round" dot={false} activeDot={{ r: 3.5, stroke: SURFACE, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
        ))}
        {visible.single && <Line dataKey="single" stroke="none" dot={false} activeDot={{ r: 4.5, fill: "var(--color-gray-100)", stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} />}
        {/* Recharts draws its lines in layers over anything put here plainly (its highest: the dots pointed at, 1200). */}
        <ZIndexLayer zIndex={1100}>
          <Ends points={points} visible={visible} axis={axis} formatValue={formatValue} width={width} />
        </ZIndexLayer>
        {onPick && (
          <ZIndexLayer zIndex={1500}>
            <PickArea from={from} to={to} onPick={onPick} />
          </ZIndexLayer>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
