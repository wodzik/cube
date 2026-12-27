/**
 * A 2x2 solve's steps (GLOSSARY: Step of a 2x2 solve), a row each: what it
 * was, the case it began from, its moves against the fewest there were, and
 * its time — recognition apart. Also the small picture of a 2x2 case, for
 * Stats.
 */

import { useMemo } from "react";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { type PocketSolveStep, type PocketStepSet, POCKET_STEP_LABEL, pocketSetLabel, pocketSolveSteps } from "../logic/pocketSolveSteps";
import { getGroupMeta, resolveDisplayConfig, resolveStickeringProps } from "../services/algGroupRegistry";
import { caseList } from "../services/caseList";
import { openDrill } from "../services/drillNav";
import type { SolveRecord } from "../types/solve";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";

const sec = (ms: number) => (ms / 1000).toFixed(2);

export function PocketCasePicture({ set, name, className = "size-12" }: { set: PocketStepSet; name: string; className?: string }) {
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

/** What the step was, in a few words. */
function what(step: PocketSolveStep): string {
  if (step.id === "side") return step.made === "layer" ? "A whole layer" : step.made === "face" ? "A face (its sides don't agree yet)" : "Not made";
  if (step.case === null) return "Not a case of the sets";
  return "";
}

/** The moves against the fewest: "9 (+2)". */
function MovesCell({ step }: { step: PocketSolveStep }) {
  if (step.moves === 0) return <span className="text-gray-500">—</span>;
  const over = step.shortest === undefined ? null : step.own - step.shortest;
  return (
    <span title={step.shortest === undefined ? undefined : step.id === "side" ? `The fewest turns to it from the scramble: ${step.shortest}` : `Its algorithm has ${step.shortest} turns; yours had ${step.own} (turns of the top before and after aside)`}>
      {step.moves}
      {over !== null && over !== 0 && <span className={`ml-1 text-xs ${over > 0 ? "text-amber-300" : "text-emerald-300"}`}>({over > 0 ? "+" : "−"}{Math.abs(over)})</span>}
    </span>
  );
}

export function PocketSolveSteps({ record, moveCountOnly = false, onOpenCase }: { record: SolveRecord; moveCountOnly?: boolean; /** Called before a case is opened in Algorithms; unset: cases aren't links. */ onOpenCase?: () => void }) {
  const told = useMemo(() => pocketSolveSteps(record), [record]);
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
                      {onOpenCase ? (
                        <button
                          onClick={() => {
                            onOpenCase();
                            openDrill({ group: step.case!.set, caseName: step.case!.name });
                          }}
                          title="Open the case in Algorithms"
                          className="text-left text-gray-100 hover:text-white underline-offset-2 hover:underline"
                        >
                          {pocketSetLabel(step.case.set)} · {step.case.name}
                        </button>
                      ) : (
                        <span>
                          {pocketSetLabel(step.case.set)} · {step.case.name}
                        </span>
                      )}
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
