/**
 * Turns per second along the average solve (logic/insights averageTempo):
 * each stage as wide as its average time, in its colour from the timing bar,
 * named above its own stretch.
 */

import { useId } from "react";
import { Area, CartesianGrid, ComposedChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TempoStage } from "../logic/insights";
import { valueAxis } from "../logic/chartAxis";
import { stageGroupShades } from "./stageGroups";

type Point = { atMs: number; tps: number; label: string } & Record<string, number | string>;

/** The points, each under its stage's own key; where two stages meet, one point in both, so the line doesn't break. */
function chartPoints(stages: readonly TempoStage[]): Point[] {
  const out: Point[] = [];
  let before: { id: string; tps: number } | null = null;
  for (const { stage, fromMs, toMs, points } of stages) {
    if (!points.length) continue;
    if (!before) out.push({ atMs: fromMs, tps: points[0].tps, label: stage.label, [stage.id]: points[0].tps });
    else {
      const tps = (before.tps + points[0].tps) / 2;
      out.push({ atMs: fromMs, tps, label: stage.label, [before.id]: tps, [stage.id]: tps });
    }
    for (const p of points) out.push({ atMs: p.atMs, tps: p.tps, label: stage.label, [stage.id]: p.tps });
    before = { id: stage.id, tps: points[points.length - 1].tps };
    if (stage === stages[stages.length - 1].stage) out.push({ atMs: toMs, tps: before.tps, label: stage.label, [stage.id]: before.tps });
  }
  return out;
}

function TempoTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-gray-900 px-2.5 py-1.5 text-[11px] text-gray-300">
      <div className="font-semibold text-gray-100">{p.label}</div>
      <div className="font-mono tabular-nums">
        {p.tps.toFixed(1)} TPS · {(p.atMs / 1000).toFixed(1)} s
      </div>
    </div>
  );
}

const TICK = { fill: "var(--color-gray-500)", fontSize: 10 };

export function TempoChart({ stages, height = 220 }: { stages: readonly TempoStage[]; height?: number }) {
  const id = useId();
  const shown = stages.filter((s) => s.points.length > 0);
  const data = chartPoints(shown);
  if (!data.length) return null;
  const end = shown[shown.length - 1].toMs;
  const speed = valueAxis(0, Math.max(...data.map((p) => p.tps)), false);
  const time = valueAxis(0, end, true, 6);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} title="Turning speed along the average solve">
        <defs>
          {shown.map(({ stage }) => {
            const [color] = stageGroupShades(stage.label);
            return (
              <linearGradient key={stage.id} id={`${id}-${stage.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity={0.4} />
                <stop offset="1" stopColor={color} stopOpacity={0.03} />
              </linearGradient>
            );
          })}
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="atMs" type="number" domain={[0, end]} ticks={time.ticks.filter((t) => t <= end)} tickFormatter={time.label} tick={TICK} tickLine={false} axisLine={false} unit="" />
        <YAxis domain={speed.domain} ticks={speed.ticks} tickFormatter={speed.label} tick={TICK} tickLine={false} axisLine={false} width={26} />
        <Tooltip content={<TempoTooltip />} cursor={{ stroke: "var(--color-gray-500)" }} isAnimationActive={false} />
        {shown.map(({ stage, fromMs, toMs }) => (
          <ReferenceArea key={stage.id} x1={fromMs} x2={toMs} fill="transparent" label={{ value: stage.label, position: "top", fill: "var(--color-gray-400)", fontSize: 11, fontWeight: 600 }} />
        ))}
        {shown.slice(1).map(({ stage, fromMs }) => (
          <ReferenceLine key={stage.id} x={fromMs} stroke="var(--chart-grid)" />
        ))}
        {shown.map(({ stage }) => {
          const [color] = stageGroupShades(stage.label);
          return <Area key={stage.id} dataKey={stage.id} name={stage.label} type="monotone" stroke={color} strokeWidth={2} fill={`url(#${id}-${stage.id})`} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />;
        })}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
