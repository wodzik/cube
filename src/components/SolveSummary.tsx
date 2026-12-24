/**
 * SolveSummary — the just-finished solve, condensed to one line of numbers
 * (TPS · turns · method) with the segmented per-stage SolveTimingBar under
 * it. Rendered directly beneath the big timer (TrainerPanel's `summary`
 * slot) while the last result is being held there, so the freshly
 * generated next scramble stays visible and the solver can roll straight
 * into it. The first move of the next scramble dismisses it (see
 * SolvePage's effect); the wrapping Tap in TrainerPanel opens the full
 * SolveAnalysis modal on click.
 */

import { memo } from "react";
import type { SolveRecord } from "../types/solve";
import { detectorForMethod } from "../logic/stageDetection/methodRegistry";
import { handTimes, stageTimingsOf, turningMs } from "../logic/handTimes";
import { fluencyPercent, FLUENCY_TOOLTIP } from "../logic/stageDetection/fluency";
import { puzzleOf } from "../logic/puzzle";
import { SolveTimingBar } from "./SolveTimingBar";
import { useMoveReading } from "../hooks/useMoveReading";
import { heldTokens, rotationCount } from "../logic/solveRotations";

interface SolveSummaryProps {
  record: SolveRecord;
  /** Hide time-derived stats (TPS, per-stage bar) and show move count only — see StoredSession.moveCountOnly. */
  moveCountOnly?: boolean;
}

export function SolveSummary({ record, moveCountOnly = false }: SolveSummaryProps) {
  const detector = detectorForMethod(record.method);
  const boundaries =
    record.method === "Roux" ? record.roux : record.method === "LBL" ? record.lbl : record.cfop;
  const timings = stageTimingsOf(record, detector.stages, boundaries ?? []);
  // A 2x2 has no method: no stages to pause between, nothing to name.
  const whole = puzzleOf(record) === "3x3";
  const methodPart = whole ? { text: record.method } : null;
  const fluency = moveCountOnly || !whole ? null : fluencyPercent(timings, turningMs(record));
  const reading = useMoveReading();
  const held = heldTokens(record, reading);
  const rotations = held
    ? { text: `${rotationCount(held)} y rot`, title: `y rotations (regrips), from the gyroscope — x and z aren't counted${record.startRotation ? ` — picked up with ${record.startRotation}` : ""}` }
    : null;

  const parts: { text: string; title?: string }[] = moveCountOnly
    ? [{ text: `${record.moveCount} turns` }, rotations, methodPart].filter((p): p is { text: string; title?: string } => p !== null)
    : [
        { text: `${record.tps.toFixed(2)} TPS` },
        { text: `${record.moveCount} turns` },
        rotations,
        fluency === null ? null : { text: `${fluency}% fluency`, title: FLUENCY_TOOLTIP },
        record.inspectionMs === undefined ? null : { text: `inspection ${(record.inspectionMs / 1000).toFixed(1)}`, title: "From the cube scrambled to the timer started — not part of the time" },
        methodPart,
      ].filter((p): p is { text: string; title?: string } => p !== null);

  return (
    <div className="w-full max-w-2xl flex flex-col items-center gap-4">
      <p className="text-sm font-mono tabular-nums text-gray-400 tracking-wide">
        {parts.map((p, i) => (
          <span key={p.text}>
            {i > 0 && <span className="text-gray-700 mx-2.5">|</span>}
            <span title={p.title}>{p.text}</span>
          </span>
        ))}
      </p>
      {!moveCountOnly && (
        <div className="w-full">
          <SolveTimingBar timings={timings} hands={handTimes(record)} />
        </div>
      )}
    </div>
  );
}

/**
 * An invisible SolveSummary holding the summary's place (SolvePage, before a summary is up).
 * Memoized: the page re-renders on every move of a solve, and the record doesn't change.
 */
export const ReservedSolveSummary = memo(function ReservedSolveSummary({ record, moveCountOnly }: SolveSummaryProps) {
  return (
    <div className="invisible w-full flex justify-center" aria-hidden>
      <SolveSummary record={record} moveCountOnly={moveCountOnly} />
    </div>
  );
});
