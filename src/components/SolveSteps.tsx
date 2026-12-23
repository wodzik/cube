/**
 * A solve's steps (SolveAnalysis): one short row each — the step, its case,
 * its tags, its time. A click opens a row (one at a time) for the rest — the
 * moves, recognition and execution, a shorter way, practising it — and takes
 * the replay there. The step the replay is at is marked, not opened.
 */

import { useState, type ReactNode } from "react";
import { ChevronRight, Play, Repeat } from "lucide-react";
import { formatAlg } from "@wodzik/cubecore/core";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import type { HandTimes } from "../logic/handTimes";
import { type StageCase, caseTitle, isRealCase } from "../logic/solveCases";
import { type CurrentItem, type DisplayItem, isCurrent } from "../logic/solveRotations";
import type { StepSolution, StepTag, StepVerdict } from "../logic/stepTags";
import { isAlgorithmSet } from "../logic/algorithmTurns";
import { useStageUsedAlgorithm } from "../hooks/useUsedAlgorithms";
import { stageCubeColors } from "./cubeColors";
import { stageGroupShades, stageGroupLabel } from "./stageGroups";
import { stepName } from "./stageDescriptions";
import { UsedAlgorithmOffer } from "./UsedAlgorithm";

const seconds = (ms: number) => (ms / 1000).toFixed(2);

/** The step's colour on the timing bar: the cross's face, a slot's two side faces, the last layer… */
export function stepColor(timing: StageTiming, timings: readonly StageTiming[]): string {
  const cube = stageCubeColors(timing, timings);
  if (!cube) return stageGroupShades(stageGroupLabel(timing.stage))[0];
  return cube.length > 1 ? `linear-gradient(135deg, ${cube[0]} 0 50%, ${cube[1]} 50% 100%)` : cube[0];
}

/** A cube rotation (gyroscope) among the moves: bold yellow on a tint, so it stands out. */
export function RotationMark({ move, title = "Cube rotation", current = false }: { move: string; title?: string; current?: boolean }) {
  return (
    <span className={`font-bold text-amber-300 bg-amber-400/15 rounded px-1 ${current ? "ring-1 ring-amber-300" : ""}`} title={title}>
      {move}
    </span>
  );
}

/** Moves, the rotations among them marked, and the one the replay is at framed. */
export function MoveText({ items, current }: { items: readonly DisplayItem[]; current: CurrentItem | null }) {
  return (
    <>
      {items.map((m, i) => {
        const now = isCurrent(m, current);
        return (
          <span key={i}>
            {i > 0 && " "}
            {m.rotation ? (
              <RotationMark move={m.move} current={now} />
            ) : now ? (
              <span className="rounded px-0.5 -mx-0.5 bg-sky-400/20 text-white ring-1 ring-sky-400/70">{m.move}</span>
            ) : (
              m.move
            )}
          </span>
        );
      })}
    </>
  );
}

/** Which of the case's algorithms the stage's moves did (by effect), and the moves before it — or "own way". */
function DoneWith({ stageCase }: { stageCase: StageCase }) {
  const d = stageCase.done;
  if (!d) {
    return (
      <span className="text-gray-400" title="The moves did none of this case's algorithms — intuitive, or one you haven't added to the set">
        Own way
      </span>
    );
  }
  // Variant names start with the case's ("OLL 39 [Main] - (R U F)"): the rest says which.
  const short = d.variantName.startsWith(stageCase.name) ? d.variantName.slice(stageCase.name.length).replace(/^\s*-?\s*/, "") : d.variantName;
  return (
    <span className="text-emerald-300" title={`Done with ${d.variantName}: ${d.alg}${d.setup ? ` — after ${d.setup} setup ${d.setup === 1 ? "move" : "moves"}` : ""}`}>
      Done with {short || "its algorithm"}
      {d.setup > 0 && <span className="text-gray-400"> · {d.setup} setup</span>}
    </span>
  );
}

const TAG_LOOK: Record<StepTag, { label: string; look: string }> = {
  clean: { label: "Clean", look: "bg-emerald-500/10 text-emerald-300" },
  brilliant: { label: "Brilliant", look: "bg-cyan-500/15 text-cyan-300" },
  detour: { label: "Detour", look: "bg-red-500/10 text-red-300" },
  "no-pause": { label: "No pause", look: "bg-violet-500/10 text-violet-300" },
  stumble: { label: "Stumble", look: "bg-amber-500/10 text-amber-300" },
};

function tagTitle(tag: StepTag, v: StepVerdict): string {
  const ref = v.reference?.length;
  switch (tag) {
    case "clean":
      return `${v.count} moves — as short as the shortest known here`;
    case "brilliant":
      return v.count < (ref ?? 0) ? `${v.count} moves — the shortest known here is ${ref}` : `${v.count} moves, and the next pair came with it`;
    case "detour":
      return `${v.count} moves — ${ref} would do`;
    case "no-pause":
      return "Recognised before the previous step was over";
    case "stumble":
      return "At most half the turning speed of the whole solve, pauses included";
  }
}

/** The step's tags (GLOSSARY: Step tag) and how far over the reference it went. */
function StepTags({ verdict, withTimes }: { verdict: StepVerdict; withTimes: boolean }) {
  const tags: StepTag[] = [...(verdict.moveTag ? [verdict.moveTag] : []), ...(withTimes ? verdict.timeTags : [])];
  return (
    <>
      {verdict.over > 0 && (
        <span className="whitespace-nowrap text-[11px] font-semibold tabular-nums text-gray-400" title={`${verdict.over} more than the shortest known here (${verdict.reference?.length})`}>
          +{verdict.over}
        </span>
      )}
      {tags.map((t) => (
        <span key={t} className={`whitespace-nowrap text-[11px] font-semibold rounded-md px-1.5 py-0.5 ${TAG_LOOK[t].look}`} title={tagTitle(t, verdict)}>
          {TAG_LOOK[t].label}
        </span>
      ))}
    </>
  );
}

/** A better way through the step, ready to read and to watch from the cube as it was. */
function BetterWay({ label, solution, onShow, title, muted = false }: { label: string; solution: StepSolution; onShow: (s: StepSolution) => void; title: string; muted?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className={`shrink-0 ${muted ? "text-gray-400" : "text-emerald-300"}`} title={title}>
        {label}
      </span>
      <span className={`min-w-0 font-mono break-words ${muted ? "text-gray-400" : "text-gray-100"}`}>{formatAlg(solution.moves)}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onShow(solution);
        }}
        className="shrink-0 self-center rounded p-1 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors"
        title="Watch it on the cube as it was at this step"
        aria-label="Watch it on the cube as it was at this step"
      >
        <Play size={12} fill="currentColor" />
      </button>
    </div>
  );
}

/** Done with the algorithm you really use for the case, not its default: a sign on the closed row, the offer in the open one. */
function StepUsedAlgorithm({ stageCase, revision, open, onAnswer }: { stageCase: StageCase; revision: number; open: boolean; onAnswer: () => void }) {
  const found = useStageUsedAlgorithm(stageCase, revision);
  if (!found) return null;
  if (open) return <UsedAlgorithmOffer list={found.list} caseName={stageCase.name} used={found.used} onAnswer={onAnswer} />;
  return (
    <span className="text-sky-300" title="Not your default algorithm for this case — open the step to choose">
      <Repeat size={13} />
    </span>
  );
}

function Fact({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <span className="whitespace-nowrap" title={title}>
      <span className="text-gray-400">{label}</span> <span className="font-mono tabular-nums text-gray-100">{children}</span>
    </span>
  );
}

export interface SolveStep {
  timing: StageTiming;
  /** Its moves as seen, rotations included. */
  items: DisplayItem[];
  /** The algorithm case it started from (F2L / OLL / PLL / CMLL). */
  stageCase?: StageCase;
  /** How it went against its reference solution (CFOP). */
  verdict?: StepVerdict;
  /** The solve got through it (one given up, or stopped by hand, can end before some). */
  reached: boolean;
  /** The solver is still looking for the reference. */
  solving: boolean;
  /** Practise its exact case (the cross, an F2L pair, OLL, PLL). */
  practise?: { onClick: () => void; title: string };
}

interface SolveStepsProps {
  steps: SolveStep[];
  hands: HandTimes;
  /** Where the replay is. */
  current: CurrentItem | null;
  /** The solve has its rotations: solutions are in the grip it was in. */
  held: boolean;
  moveCountOnly: boolean;
  /** Offer the algorithm really used as the case's default. */
  offerUsed: boolean;
  defaultsRevision: number;
  onDefaultChange: () => void;
  onJump: (stage: string, moveIndex: number) => void;
  onOpenCase: (c: StageCase) => void;
  onShow: (t: StageTiming, s: StepSolution) => void;
}

/** Whether the replay is in this step — from the step before's last turn on (its recognition). */
function isAt({ startMoveIndex: from, endMoveIndex: to }: StageTiming, current: CurrentItem | null): boolean {
  if (!current || from === null || to === null) return false;
  const at = current.rotation ? current.after : current.last + 1;
  return at >= from && at <= to;
}

/** The pickup / put-down among the steps (GLOSSARY: Hand times). */
function HandTimeRow({ label, ms, title }: { label: string; ms: number; title: string }) {
  return (
    <li className="flex items-center gap-3 px-3 py-3 text-sm text-gray-400" title={title}>
      <span className="size-3 shrink-0 rounded-[3px] bg-gray-500/60" />
      <span className="flex-1">{label}</span>
      <span className="font-mono tabular-nums">{seconds(ms)}</span>
      <span className="w-4" />
    </li>
  );
}

export function SolveSteps({ steps, hands, current, held, moveCountOnly, offerUsed, defaultsRevision, onDefaultChange, onJump, onOpenCase, onShow }: SolveStepsProps) {
  const [openStage, setOpenStage] = useState<string | null>(null);
  const timings = steps.map((s) => s.timing);
  return (
    <ul className="divide-y divide-white/[0.06]">
      {!moveCountOnly && hands.pickupMs !== null && <HandTimeRow label="Pickup" ms={hands.pickupMs} title="Timer started → first turn" />}
      {steps.map(({ timing, items, stageCase, verdict, reached, solving, practise }) => {
        const name = stepName(timing.stage, timing.detail);
        // No moves of its own: done by the step before's last turn, or by the scramble — or never got to.
        const skipped = timing.moveCount === 0;
        if (skipped)
          return (
            <li key={timing.stage} className="flex items-center gap-3 px-3 py-3 text-sm text-gray-500">
              <span className="size-3 shrink-0 rounded-[3px] border border-white/15" />
              <span>{name}</span>
              <span>{reached ? "skipped" : "not reached"}</span>
            </li>
          );
        const open = openStage === timing.stage;
        const realCase = isRealCase(stageCase) ? stageCase : null;
        const used = offerUsed && realCase && isAlgorithmSet(realCase.kind) ? realCase : null;
        const toggle = () => {
          setOpenStage(open ? null : timing.stage);
          if (!open && timing.startMoveIndex !== null) onJump(timing.stage, timing.startMoveIndex);
        };
        return (
          <li key={timing.stage} className={`transition-colors ${open ? "bg-white/[0.03]" : isAt(timing, current) ? "bg-sky-500/[0.07]" : ""}`}>
            <div onClick={toggle} className="flex items-center gap-3 px-3 py-3 cursor-pointer hover:bg-white/[0.03]">
              <span className="size-3 shrink-0 rounded-[3px] ring-1 ring-white/10" style={{ background: stepColor(timing, timings) }} />
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {/* For the keyboard; a click on it is the row's. */}
                <button aria-expanded={open} className="text-[15px] font-semibold text-gray-100 sm:w-24 text-left">
                  {name}
                </button>
                {realCase && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCase(realCase);
                    }}
                    className="text-xs font-semibold rounded-md px-2 py-1 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors"
                    title="This case's algorithms and your stats for it"
                  >
                    {caseTitle(realCase)}
                  </button>
                )}
                {verdict && <StepTags verdict={verdict} withTimes={!moveCountOnly} />}
                {used && !open && <StepUsedAlgorithm stageCase={used} revision={defaultsRevision} open={false} onAnswer={onDefaultChange} />}
              </div>
              <span className="font-mono tabular-nums text-[15px] font-semibold text-gray-100">{moveCountOnly ? `${timing.moveCount} moves` : seconds(timing.totalMs)}</span>
              <ChevronRight size={16} className={`shrink-0 text-gray-500 transition-transform ${open ? "rotate-90" : ""}`} />
            </div>
            {open && (
              <div className="px-3 sm:pl-9 pb-4 pt-1 space-y-3">
                <p className="font-mono text-base leading-relaxed text-gray-100 break-words">
                  <MoveText items={items} current={current} />
                </p>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
                  {!moveCountOnly && timing.stage !== "auf" && (
                    <>
                      <Fact label="Recognition">{seconds(timing.recognitionMs)}</Fact>
                      <Fact label="Execution">{seconds(timing.executionMs)}</Fact>
                    </>
                  )}
                  <Fact label="Moves">{timing.moveCount}</Fact>
                  {stageCase?.after ? (
                    <Fact label="Case after" title="A piece of the pair was stuck in another slot: the case came up once it was out">
                      {stageCase.after} {stageCase.after === 1 ? "move" : "moves"}
                    </Fact>
                  ) : null}
                  {realCase && realCase.done !== undefined && <DoneWith stageCase={realCase} />}
                  {stageCase?.name === "other" && (
                    <span className="text-gray-400" title="Not one of the set's cases (e.g. a piece was in another slot)">
                      Not a standard case
                    </span>
                  )}
                </div>
                {solving && <p className="text-sm text-gray-400">Finding the shortest…</p>}
                {verdict?.reference && verdict.over > 0 && (
                  <BetterWay
                    label={`Shorter (${verdict.reference.length})`}
                    solution={verdict.reference}
                    onShow={(s) => onShow(timing, s)}
                    title={`The shortest known for this step${held ? " — in the grip you started it in" : " — cross down, as the algorithm set writes it"}`}
                  />
                )}
                {verdict?.sliceAlg && (
                  <BetterWay muted label={`With M/S/E (${verdict.sliceAlg.length})`} solution={verdict.sliceAlg} onShow={(s) => onShow(timing, s)} title="Shorter with slices — not necessarily faster: M, S and E are harder to turn" />
                )}
                {used && <StepUsedAlgorithm stageCase={used} revision={defaultsRevision} open onAnswer={onDefaultChange} />}
                {practise && (
                  <button onClick={practise.onClick} className="btn-secondary" title={practise.title}>
                    Practise →
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
      {!moveCountOnly && hands.putDownMs !== null && <HandTimeRow label="Put-down" ms={hands.putDownMs} title="Last turn → timer stopped" />}
    </ul>
  );
}
