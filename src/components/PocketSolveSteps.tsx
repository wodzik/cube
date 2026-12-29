/**
 * A 2x2 solve's steps (GLOSSARY: Step of a 2x2 solve), a row each: what it
 * was, the case it began from, its moves against the fewest there were, and
 * its time — recognition apart. Also the small picture of a 2x2 case, for
 * Stats.
 */

import { useMemo } from "react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { useCostWeights } from "../hooks/useCostWeights";
import { useTurningHand } from "../hooks/useTurningHand";
import { type TurningHand, formatCost } from "../logic/algCost";
import { type PocketCaseWay, type PocketSolveStep, type PocketStepSet, POCKET_STEP_LABEL, isPocketDetour, pocketCaseWays, pocketSetLabel, pocketSolveSteps } from "../logic/pocketSolveSteps";
import type { PocketSet } from "../logic/pocketSets";
import { getGroupMeta, resolveDisplayConfig, resolveStickeringProps } from "../services/algGroupRegistry";
import { caseList } from "../services/caseList";
import { openDrill } from "../services/drillNav";
import type { SolveRecord } from "../types/solve";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";

const sec = (ms: number) => (ms / 1000).toFixed(2);

export function PocketCasePicture({ set, name, className = "size-12" }: { set: PocketSet; name: string; className?: string }) {
  const kase = caseList(set)
    .cases()
    .find((c) => c.name === name);
  const alg = kase ? (getDefaultVariant(kase)?.alg ?? "").replace(/[()]/g, "").replace(/\s+/g, " ").trim() : "";
  if (!alg) return <div className={`${className} shrink-0`} />;
  const display = resolveDisplayConfig(getGroupMeta(set), undefined, kase?.displayConfigOverride);
  return (
    <div className={`${className} shrink-0`}>
      <AlgCaseVisualisation
        alg={alg}
        visualization={display.cardVisualization}
        cameraLatitude={display.cameraLatitude}
        cameraLongitude={display.cameraLongitude}
        {...resolveStickeringProps(display.stickering)}
        className="size-full"
      />
    </div>
  );
}

const SIDE_MADE = {
  layer: "A whole layer",
  face: "A face (its sides don't agree yet)",
  twisted: "A layer but for a corner twisted in its place",
  short: "A layer but for a corner out of its place",
  none: "Not made",
} as const;

/** What the step was, in a few words. */
function what(step: PocketSolveStep): string {
  if (step.id === "side") return SIDE_MADE[step.made ?? "none"];
  if (step.case === null) return "Not a case of the sets";
  return "";
}

const WAY_TITLE = {
  easiest: "The algorithm of this case that is easiest to turn: its execution cost (fingering, regrips, turns of the cube; lower is easier — the 3x3's measure, not yet tuned for a 2x2) and its turns. A turn of the top before and after isn't part of either.",
  shorter: "An algorithm of this case with fewer turns than you made.",
};

/** What the case could be done with instead: the easiest of its algorithms, a shorter one (advice by cost: ADR 16). */
function CaseWays({ step, hand, onOpen }: { step: PocketSolveStep; hand: TurningHand; onOpen?: (variantId: string) => void }) {
  if (!step.case || step.moves === 0) return null;
  const { easiest, shorter } = pocketCaseWays(step.case, step.own, hand);
  const row = (label: string, title: string, way: PocketCaseWay, size: string) => (
    <span className="mt-0.5 block text-xs text-gray-400" title={title}>
      <span className="text-gray-500">{label}</span>{" "}
      {onOpen ? (
        <button type="button" onClick={() => onOpen(way.variantId)} aria-label={`${label}: ${way.alg} — open in Algorithms`} className="font-mono text-gray-300 hover:text-white hover:underline underline-offset-2 text-left">
          {way.alg}
        </button>
      ) : (
        <span className="font-mono text-gray-300">{way.alg}</span>
      )}{" "}
      <span className="text-gray-500">({size})</span>
    </span>
  );
  return (
    <>
      {easiest && row("Easiest", WAY_TITLE.easiest, easiest, `cost ${formatCost(easiest.cost)} · ${easiest.turns}`)}
      {shorter && row("Shorter", WAY_TITLE.shorter, shorter, `${shorter.turns}`)}
    </>
  );
}

/** The moves against the fewest: "9 (+2)". */
function MovesCell({ step }: { step: PocketSolveStep }) {
  if (step.moves === 0) return <span className="text-gray-500">—</span>;
  const over = step.shortest === undefined ? null : step.own - step.shortest;
  return (
    <span title={step.shortest === undefined ? undefined : step.id === "side" ? `The fewest turns to it from the scramble: ${step.shortest}` : `Its algorithm has ${step.shortest} turns; yours had ${step.own} (turns of the top before and after aside)`}>
      {step.moves}
      {over !== null && over !== 0 && <span className={`ml-1 text-xs ${over > 0 ? "text-amber-300" : "text-emerald-300"}`}>({over > 0 ? "+" : "−"}{Math.abs(over)})</span>}
      {isPocketDetour(step) && (
        <span className="ml-1.5 rounded bg-red-500/15 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-300" title="Far more turns than the case's algorithm has: not done by an algorithm. Three of these in a case's last five uses put it on To learn.">
          Detour
        </span>
      )}
    </span>
  );
}

export function PocketSolveSteps({ record, moveCountOnly = false, onOpenCase }: { record: SolveRecord; moveCountOnly?: boolean; /** Called before a case is opened in Algorithms; unset: cases aren't links. */ onOpenCase?: () => void }) {
  const told = useMemo(() => pocketSolveSteps(record), [record]);
  const hand = useTurningHand();
  useCostWeights(); // costs anew when the weights change
  const open = (c: { set: PocketStepSet; name: string }, variantId?: string) => {
    onOpenCase?.();
    openDrill({ group: c.set, caseName: c.name, variantId });
  };
  if (!told || !told.steps.length) return null;
  return (
    <section className="px-3">
      <h3 className="mb-2 text-sm font-semibold text-gray-400">Steps</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th className="py-1 pr-3 font-medium">Step</th>
              <th className="py-1 pr-3 font-medium">Case</th>
              <th className="py-1 pr-3 font-medium text-right">Moves</th>
              {!moveCountOnly && (
                <>
                  <th className="py-1 pr-3 font-medium text-right">Time</th>
                  <th className="py-1 font-medium text-right hidden sm:table-cell" title="The pause before the step's first turn">
                    Recog.
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {told.steps.map((step) => (
              <tr key={step.id} className="text-gray-200">
                <td className="py-2 pr-3 font-semibold whitespace-nowrap">{POCKET_STEP_LABEL[step.id]}</td>
                <td className="py-2 pr-3">
                  {step.case ? (
                    <span className="flex items-center gap-2">
                      <PocketCasePicture set={step.case.set} name={step.case.name} className="size-9" />
                      <span className="min-w-0">
                        {onOpenCase ? (
                          <button onClick={() => open(step.case!)} title="Open the case in Algorithms" className="text-left text-gray-100 hover:text-white underline-offset-2 hover:underline">
                            {pocketSetLabel(step.case.set)} · {step.case.name}
                          </button>
                        ) : (
                          <span>
                            {pocketSetLabel(step.case.set)} · {step.case.name}
                          </span>
                        )}
                        <CaseWays step={step} hand={hand} onOpen={onOpenCase ? (variantId) => open(step.case!, variantId) : undefined} />
                      </span>
                    </span>
                  ) : step.moves === 0 ? (
                    <span className="text-gray-400">Already there</span>
                  ) : (
                    <span className="text-gray-400">{what(step)}</span>
                  )}
                </td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">
                  <MovesCell step={step} />
                </td>
                {!moveCountOnly && (
                  <>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{step.moves === 0 ? "—" : sec(step.totalMs)}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-gray-400 hidden sm:table-cell">{step.moves === 0 ? "—" : sec(step.recognitionMs)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!told.solved && <p className="mt-2 text-xs text-gray-500">The solve wasn't finished: the steps it got to.</p>}
    </section>
  );
}
