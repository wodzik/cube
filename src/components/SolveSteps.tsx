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
import { DETOUR_MIN_OVER, type StepSolution, type StepTag, type StepVerdict, bodyLength, isAlgorithm, stageCostRule } from "../logic/stepTags";
import { algCost, formatCost } from "../logic/algCost";
import { useTurningHand } from "../hooks/useTurningHand";
import { useCostWeights } from "../hooks/useCostWeights";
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

/** What is compared (GLOSSARY: Step tag): the step's moves and its reference's, a pre-AUF left out of both. */
function compared(v: StepVerdict): { moves: number; ref: number | undefined } {
  return { moves: v.count - v.preAufTurns, ref: v.reference ? (v.preAufTurns ? bodyLength(v.reference) : v.reference.length) : undefined };
}

function tagTitle(tag: StepTag, v: StepVerdict): string {
  const { moves, ref } = compared(v);
  switch (tag) {
    case "clean":
      return `${moves} moves — as short as the shortest known here`;
    case "brilliant":
      return moves < (ref ?? 0) ? `${moves} moves — the shortest known here is ${ref}` : `${moves} moves, and the next pair came with it (${ref} without)`;
    case "detour":
      return v.taken ? `${moves} moves with the next pair — ${ref} would do without it` : `${moves} moves — ${ref} would do`;
    case "no-pause":
      return "Recognised before the previous step was over";
    case "stumble":
      return "At most half the turning speed of the whole solve, pauses included";
  }
}

/**
 * A step's moves, counted as they were made: a slice or a wide move is one, a rotation none.
 * Shown as made (`asMade`: rotations recorded, or slices read from the moves) that's the moves
 * under it. Else the cube's face turns are shown as they came, and the count is the verdict's,
 * which knows an algorithm's slices; with neither, the face turns.
 */
export function stepMoves(timing: StageTiming, items: readonly DisplayItem[], verdict: StepVerdict | undefined, asMade: boolean): number {
  // (The verdict's is lower when it knew an algorithm's slice that wasn't read from the moves.)
  if (asMade) return Math.min(verdict?.count ?? Infinity, items.filter((i) => !i.rotation).length || timing.moveCount);
  return verdict?.count ?? timing.moveCount;
}

/**
 * The verdict for the count that is shown: with rotations recorded an M is one move, while the
 * verdict may have counted its two face turns — so its "over" comes down with the count.
 */
export function countedVerdict(v: StepVerdict | undefined, count: number): StepVerdict | undefined {
  if (!v || count >= v.count) return v;
  const over = Math.max(0, v.over - (v.count - count));
  if (over === v.over) return { ...v, count };
  const moveTag = v.moveTag === "detour" && over < DETOUR_MIN_OVER ? null : v.moveTag;
  // (With the next pair gone in, "over" is no measure of clean: what that pair is worth isn't in it.)
  return { ...v, count, over, moveTag: over === 0 && v.reference && !v.taken && (moveTag === null || moveTag === "detour") ? "clean" : moveTag };
}

/** How a step's move count stands against its reference (GLOSSARY: Step tag), as a colour. */
type MoveGrade = "shortest" | "brilliant" | "longer" | "detour";
const GRADE_LOOK: Record<MoveGrade, { look: string; dot: string; legend: string }> = {
  shortest: { look: "bg-emerald-500/10 text-emerald-300", dot: "bg-emerald-400", legend: "the shortest known" },
  brilliant: { look: "bg-sky-500/15 text-sky-300", dot: "bg-sky-400", legend: "brilliant: shorter still, or the next pair with it" },
  longer: { look: "bg-amber-500/10 text-amber-300", dot: "bg-amber-400", legend: "longer" },
  detour: { look: "bg-red-500/10 text-red-300", dot: "bg-red-400", legend: "a long way round" },
};
function moveGrade(v: StepVerdict | undefined): MoveGrade | null {
  if (!v) return null;
  if (v.moveTag === "brilliant") return "brilliant";
  if (v.moveTag === "detour") return "detour";
  if (v.over > 0) return "longer";
  return v.moveTag === "clean" ? "shortest" : null;
}
/** The pre-AUF (GLOSSARY: AUF), apart from the algorithm: "1 + 7". Nothing apart when there is none. */
function preAufOf(v: StepVerdict | undefined, count: number): number {
  return v && v.preAufTurns > 0 && v.preAufTurns < count ? v.preAufTurns : 0;
}
/**
 * The moves that freed a pair's piece from another slot, before its case came up (StageCase.after,
 * in the cube's own turns) — as counted on the row. 0: none, or they can't be told apart there.
 */
export function freeingMoves(timing: StageTiming, items: readonly DisplayItem[], stageCase: StageCase | undefined, count: number): number {
  const after = stageCase?.after ?? 0;
  if (!after || timing.startMoveIndex === null) return 0;
  const made = items.filter((i) => !i.rotation);
  const freeing = made.filter((i) => i.last < timing.startMoveIndex! + after).length;
  return made.length === count && freeing > 0 && freeing < count ? freeing : 0;
}
const FREEING_TITLE = "Moves to free the piece + the case's algorithm. All of them are compared: the shortest known does it in one go.";
const PRE_AUF_TITLE = "Pre-AUF + the algorithm. Only the algorithm is compared.";
const countText = (count: number, apart: number) => (apart ? `${apart} + ${count - apart}` : `${count}`);
/** A solution's length, its pre-AUF apart. */
const lengthText = (s: StepSolution) => countText(s.length, s.preAufTurns ?? 0);
/** The same with its execution cost, where it has one: "7 moves · cost 5.2". */
const sizeText = (s: StepSolution) => `${lengthText(s)} ${s.length === 1 ? "move" : "moves"}${s.cost === undefined ? "" : ` · cost ${formatCost(s.cost)}`}`;
/** A cost this much lower is worth a word: under it, two ways turn as easily. */
const EASIER_BY = 0.05;
const COST_TITLE = "Execution cost: how awkward it is to turn (fingering, regrips, rotations) — lower is easier. A last-layer algorithm's AUF isn't part of it.";

function gradeTitle(grade: MoveGrade | null, v: StepVerdict | undefined): string {
  const { moves, ref } = v ? compared(v) : { moves: 0, ref: undefined };
  switch (grade) {
    case "shortest":
      return "As short as the shortest known here";
    case "brilliant":
      return v && ref !== undefined && moves < ref ? `Shorter than the shortest known here (${ref})` : `The next pair came with it (${ref} without)`;
    case "longer":
      return `${v?.over} more than the shortest known here (${ref})`;
    case "detour":
      return v?.taken ? `A long way round, even with the next pair — ${ref} would do without it` : `A long way round — ${ref} would do`;
    default:
      return v?.taken && ref !== undefined ? `The next pair came with it (${ref} without)` : "Nothing known to compare it with";
  }
}

/** A step's moves on its row, coloured by how they stand against the shortest known. */
function MoveCount({ count, verdict, freeing = 0 }: { count: number; verdict?: StepVerdict; freeing?: number }) {
  const grade = moveGrade(verdict);
  const preAuf = preAufOf(verdict, count);
  const apart = preAuf || freeing;
  return (
    <span className={`inline-block text-right whitespace-nowrap text-xs font-semibold tabular-nums rounded-md px-1.5 py-0.5 ${grade ? GRADE_LOOK[grade].look : "bg-white/[0.05] text-gray-300"}`} title={`${preAuf ? `${PRE_AUF_TITLE} ` : freeing ? `${FREEING_TITLE} ` : ""}${gradeTitle(grade, verdict)}`}>
      {countText(count, apart)} {count === 1 ? "move" : "moves"}
      {grade === "longer" || grade === "detour" ? <span className="opacity-80"> (+{verdict!.over})</span> : null}
      {/* The next pair came with it and it's no detour: nothing over to show — what the step takes alone instead. */}
      {verdict?.taken && verdict.reference && grade !== "detour" ? (
        // (Phones: on a line of its own — beside the count it leaves the step's name no room.)
        <span className="block sm:inline opacity-70 font-normal">
          <span className="hidden sm:inline"> (</span>
          {compared(verdict).ref} alone{verdict.withTaken ? ` · ${verdict.withTaken.length} both` : ""}
          <span className="hidden sm:inline">)</span>
        </span>
      ) : null}
    </span>
  );
}

/** What the colours of the move counts say. */
function MoveLegend() {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-[11px] text-gray-400">
      <span>Moves against the shortest known:</span>
      {(Object.keys(GRADE_LOOK) as MoveGrade[]).map((g) => (
        <span key={g} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className={`size-2 rounded-full ${GRADE_LOOK[g].dot}`} /> {GRADE_LOOK[g].legend}
        </span>
      ))}
    </li>
  );
}

/** The step's tags (GLOSSARY: Step tag) beside its move count: the rare ones by name, and how it went in time. */
function StepTags({ verdict, withTimes }: { verdict: StepVerdict; withTimes: boolean }) {
  // (Clean is the move count's green; Brilliant and Detour are worth their word.)
  const tags: StepTag[] = [...(verdict.moveTag && verdict.moveTag !== "clean" ? [verdict.moveTag] : []), ...(withTimes ? verdict.timeTags : [])];
  return (
    <>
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

/** The same algorithm, whatever U turn or rotation leads to it (shown under two names it says nothing more); the solver's ways by their moves. */
const sameWay = (a: StepSolution, b: StepSolution | null) => !!b && ((a.of !== undefined && a.of === b.of) || formatAlg(a.moves) === formatAlg(b.moves));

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
  /** The moves are shown as made: a slice is one. */
  asMade: boolean;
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
      <span className="font-mono tabular-nums">
        {seconds(ms)}s
      </span>
      <span className="w-4" />
    </li>
  );
}

export function SolveSteps({ steps, hands, current, held, asMade, moveCountOnly, offerUsed, defaultsRevision, onDefaultChange, onJump, onOpenCase, onShow }: SolveStepsProps) {
  const [openStage, setOpenStage] = useState<string | null>(null);
  const timings = steps.map((s) => s.timing);
  const hand = useTurningHand();
  useCostWeights(); // costs anew when the weights change
  return (
    <ul className="divide-y divide-white/[0.06]">
      {steps.some((s) => moveGrade(s.verdict) !== null) && <MoveLegend />}
      {!moveCountOnly && hands.pickupMs !== null && <HandTimeRow label="Pickup" ms={hands.pickupMs} title="Timer started → first turn" />}
      {steps.map(({ timing, items, stageCase, verdict: found, reached, solving, practise }) => {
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
        // An M is one, not the two face turns the cube reports.
        const count = stepMoves(timing, items, found, asMade);
        const verdict = countedVerdict(found, count);
        const freeing = freeingMoves(timing, items, stageCase, count);
        const realCase = isRealCase(stageCase) ? stageCase : null;
        const used = offerUsed && realCase && isAlgorithmSet(realCase.kind) ? realCase : null;
        // Open: the cost of the algorithm it was done with (as the set writes it), and the set's easiest — when that
        // is worth a word: the step took more moves than the shortest, or (last layer, where the two costs are of
        // the same thing) the algorithm done is harder to turn. Done with the easiest already: nothing to say.
        const doneAlg = open && realCase ? (realCase.done?.alg ?? null) : null;
        const doneCost = doneAlg === null || !realCase ? null : algCost(doneAlg, stageCostRule(realCase.kind), hand);
        const lastLayer = realCase?.kind === "oll" || realCase?.kind === "pll";
        const found_ = open ? (verdict?.easiest ?? null) : null;
        const easierThanDone = lastLayer && doneCost !== null && found_?.cost !== undefined ? found_.cost + EASIER_BY < doneCost : null;
        // (A pair's costs aren't of the same thing — the line's has the way to the algorithm in it — so there it's told by the algorithm itself.)
        const didIt = !!found_ && doneAlg !== null && isAlgorithm(found_, doneAlg);
        const easiest = found_ && !didIt && (easierThanDone ?? (verdict?.over ?? 0) > 0) ? found_ : null;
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
              <MoveCount count={count} verdict={verdict} freeing={freeing} />
              {!moveCountOnly && (
                <span className="font-mono tabular-nums text-[15px] font-semibold text-gray-100 min-w-[4.5ch] text-right">
                  {seconds(timing.totalMs)}
                  <span className="text-gray-400 font-normal">s</span>
                </span>
              )}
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
                  <Fact label="Moves" title={count !== timing.moveCount && !asMade ? `${timing.moveCount} face turns as the cube reports them — a slice is two` : preAufOf(verdict, count) ? PRE_AUF_TITLE : freeing ? FREEING_TITLE : undefined}>
                    {countText(count, preAufOf(verdict, count) || freeing)}
                  </Fact>
                  {stageCase?.after ? (
                    <Fact label="Case after" title="A piece of the pair was stuck in another slot: the case came up once it was out">
                      {stageCase.after} {stageCase.after === 1 ? "move" : "moves"}
                    </Fact>
                  ) : null}
                  {doneCost !== null && (
                    <Fact label="Cost" title={`Of the algorithm you did it with. ${COST_TITLE}`}>
                      {formatCost(doneCost)}
                    </Fact>
                  )}
                  {realCase && realCase.done !== undefined && <DoneWith stageCase={realCase} />}
                  {stageCase?.name === "other" && (
                    <span className="text-gray-400" title="Not one of the set's cases (e.g. a piece was in another slot)">
                      Not a standard case
                    </span>
                  )}
                </div>
                {solving && <p className="text-sm text-gray-400">Finding the shortest…</p>}
                {/* What to do instead goes by ease of turning; the move count above, by the shortest (GLOSSARY: Step tag). */}
                {easiest && (
                  <BetterWay
                    label={`Easiest (${sizeText(easiest)})`}
                    solution={easiest}
                    onShow={(s) => onShow(timing, s)}
                    title={`The algorithm of this case's set that is easiest to turn here${bodyLength(easiest) > count - preAufOf(verdict, count) ? " — more moves than you made, but easier ones" : ""}. ${lastLayer ? COST_TITLE : "Its cost is of the whole line: the U turns and the rotation that lead to the algorithm are part of it."}`}
                  />
                )}
                {verdict?.withTaken && (
                  <BetterWay
                    label={`With the ${verdict.taken! > 1 ? "pairs" : "pair"} (${sizeText(verdict.withTaken)})`}
                    solution={verdict.withTaken}
                    onShow={(s) => onShow(timing, s)}
                    title={`The shortest way through this step that has the ${verdict.taken! > 1 ? "pairs" : "pair"} in at its end too, as yours did`}
                  />
                )}
                {verdict?.reference && (verdict.over > 0 || !!verdict.taken) && !sameWay(verdict.reference, easiest) && (
                  <BetterWay
                    muted={!!easiest}
                    label={`${verdict.taken ? "Alone" : "Shorter"} (${sizeText(verdict.reference)})`}
                    solution={verdict.reference}
                    onShow={(s) => onShow(timing, s)}
                    title={`The shortest known for this step${verdict.taken ? " by itself (the next pair came with yours)" : ""}${held ? " — in the grip you started it in" : " — cross down, as the algorithm set writes it"}`}
                  />
                )}
                {verdict?.direct && !sameWay(verdict.direct, easiest) && (
                  <BetterWay muted label={`From this angle (${sizeText(verdict.direct)})`} solution={verdict.direct} onShow={(s) => onShow(timing, s)} title="This algorithm does the case as you held the cube — no U turn, no rotation first" />
                )}
                {verdict?.sliceAlg && !sameWay(verdict.sliceAlg, easiest) && (
                  <BetterWay muted label={`With M/S/E (${sizeText(verdict.sliceAlg)})`} solution={verdict.sliceAlg} onShow={(s) => onShow(timing, s)} title="Shorter with slices — not necessarily faster: M, S and E are harder to turn" />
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
