/**
 * SolveAnalysis — modal breakdown of a single completed solve.
 *
 * Shown automatically right after a solve finishes, and reused when clicking
 * any past solve in SolvePage's history list — same component either way,
 * since both cases boil down to "here's a SolveRecord, render it".
 *
 * Content: move count / TPS / time, ONE method's stage progress (dots, reused
 * from the live view) plus a per-stage breakdown (move count, moves,
 * recognition vs execution vs total time — see logic/stageDetection/
 * stageTiming.ts), and a real-time replay of the solve (scramble -> solved)
 * on cubecore's <cube-player> with the stages as a bar over its controls
 * (SolveReplay). Clicking a stage row jumps the replay to that stage.
 *
 * IMPORTANT: the replay is built from the RAW move list
 * (record.moves), not record.reducedMoves. StageBoundary.moveIndex (and
 * therefore StageTiming.startMoveIndex/endMoveIndex) is an index into the
 * raw, one-quarter-turn-per-entry stream that stage detection actually
 * walked — reducedMoves collapses runs (R,R -> R2) purely for display/
 * counting, which shortens and shifts indices. Feeding the player anything
 * other than the raw stream makes every stage-jump land on the wrong move
 * as soon as the solve contains any double/triple turn before that point.
 *
 * CFOP, Roux, and LBL boundaries are always present on the record (tracked
 * in parallel, see logic/stageDetection) — only one is DISPLAYED at a time,
 * defaulting to record.method (the session's configured solving method —
 * see StoredSession.solveMethod, chosen by the user, not auto-detected),
 * with a manual toggle to compare against the other two regardless.
 */

import { useMoveReading } from "../hooks/useMoveReading";
import { type CurrentItem, type DisplayItem, displayItems, gripAt, heldTokens, isCurrent, plainTokens, rotationCount } from "../logic/solveRotations";
import { cubeLabel } from "../services/cubeRegistry";
import { useEffect, useMemo, useRef, useState } from "react";
import { useModalLayer } from "../hooks/useModalLayer";
import { X, Play, RotateCcw, Trash2, Link2, Check, Sparkles } from "lucide-react";
import { openAnalyze } from "../services/analyzeNav";
import type { SolveMethod, SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { SolveReplay, type SolveReplayRef } from "./SolveReplay";
import { StageProgress } from "./StageProgress";
import { SolveTimingBar } from "./SolveTimingBar";
import { METHOD_DETECTORS } from "../logic/stageDetection/methodRegistry";
import { healedStages, isStale } from "../logic/solveStages";
import { fluencyPercent, FLUENCY_TOOLTIP } from "../logic/stageDetection/fluency";
import { handTimes, stageTimingsOf, turningMs } from "../logic/handTimes";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import { formatTimeMs, seriesTimeMs } from "../logic/statistics";
import { patchSolve } from "../services/solveStore";
import { buildShareUrl, shareBlocker } from "../logic/shareLink";
import { copyText } from "../logic/clipboard";
import { stageDescription } from "./stageDescriptions";
import { SLOT_SUBGROUP, type StageCase, caseLocation, caseTitle, crossCaseOf, isRealCase, solveCases } from "../logic/solveCases";
import { type StepSolution, type StepTag, type StepVerdict, rotationTo, solverRequests, stepVerdicts } from "../logic/stepTags";
import { useStageSolutions } from "../hooks/useStageSolutions";
import { AlgPlaybackModal } from "./AlgPlaybackModal";
import { formatAlg } from "@wodzik/cubecore/core";
import { drillCase } from "../logic/caseStats";
import { openDrill } from "../services/drillNav";
import { openTrainer } from "../services/trainerNav";
import { CaseAlgorithmsModal } from "./CaseAlgorithmsModal";
import { isAlgorithmSet } from "../logic/algorithmTurns";
import { useStageUsedAlgorithm } from "../hooks/useUsedAlgorithms";
import { UsedAlgorithmOffer } from "./UsedAlgorithm";

interface SolveAnalysisProps {
  record: SolveRecord;
  onClose: () => void;
  /** Re-scramble to this exact solve's scramble and attempt it again — omit to hide the button. */
  onUseScramble?: (scramble: string) => void;
  /** Sessions this solve can be moved to (the caller excludes the one it's already in) — omit/empty to hide the move control. */
  moveTargets?: { id: string; name: string }[];
  onMoveToSession?: (sessionId: string) => void;
  /** "Create a brand-new session and move this solve into it" — appended as the last option of the move select. */
  onMoveToNewSession?: () => void;
  /** Delete this solve permanently (double-click confirmed here) — omit to hide the button. */
  onDelete?: () => void;
  /** Hide time (header, TPS, per-stage recog/exec/total) and show move count instead — see StoredSession.moveCountOnly. */
  moveCountOnly?: boolean;
  /** A solve opened from a share link: nothing is written to storage and there is no share button. */
  readOnly?: boolean;
  /** Small label next to the result, e.g. "Shared solve". */
  notice?: string;
}

type DisplayMethod = Exclude<SolveMethod, "unknown">;
const METHODS: DisplayMethod[] = ["CFOP", "LBL", "Roux"];
// Return type is `| undefined` deliberately: solves recorded by a build
// older than a method's tracking lack that field in localStorage, whatever
// the (present-tense) SolveRecord type claims — currently only `lbl`, which
// shipped later than cfop/roux. Healed on open (logic/solveStages).
const BOUNDARIES_BY_METHOD: Record<DisplayMethod, (record: SolveRecord) => StageBoundary[] | undefined> = {
  CFOP: (record) => record.cfop,
  Roux: (record) => record.roux,
  LBL: (record) => record.lbl,
};

function formatMs(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

/** A cube rotation (gyroscope) among the moves: bold yellow on a tint, so it stands out. */
function RotationMark({ move, title = "Cube rotation", current = false }: { move: string; title?: string; current?: boolean }) {
  return (
    <span className={`font-bold text-amber-300 bg-amber-400/15 rounded px-1 ${current ? "ring-1 ring-amber-300" : ""}`} title={title}>
      {move}
    </span>
  );
}

/** Moves, the rotations among them marked, and the one the replay is at framed. */
function MoveText({ items, current }: { items: readonly DisplayItem[]; current: CurrentItem | null }) {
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
      <span className="text-[10px] text-gray-500 italic" title="The moves did none of this case's algorithms — intuitive, or one you haven't added to the set">
        own way
      </span>
    );
  }
  // Variant names start with the case's ("OLL 39 [Main] - (R U F)"): the rest says which.
  const short = d.variantName.startsWith(stageCase.name) ? d.variantName.slice(stageCase.name.length).replace(/^\s*-?\s*/, "") : d.variantName;
  return (
    <span className="text-[10px] text-emerald-300/90" title={`Done with ${d.variantName}: ${d.alg}${d.setup ? ` — after ${d.setup} setup ${d.setup === 1 ? "move" : "moves"}` : ""}`}>
      ✓ {short || "its algorithm"}
      {d.setup > 0 && <span className="text-gray-400"> · {d.setup} setup</span>}
    </span>
  );
}

/** Under a stage done with the algorithm you really use for its case, not the default. */
function StageUsedAlgorithm({ stageCase, revision, onAnswer }: { stageCase: StageCase; revision: number; onAnswer: () => void }) {
  const found = useStageUsedAlgorithm(stageCase, revision);
  if (!found) return null;
  return (
    <div className="mt-1.5">
      <UsedAlgorithmOffer list={found.list} caseName={stageCase.name} used={found.used} onAnswer={onAnswer} />
    </div>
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
    <div className="flex items-baseline gap-2 mt-0.5 text-[11px]">
      <span className={`shrink-0 ${muted ? "text-gray-500" : "text-emerald-300/90"}`} title={title}>
        {label}
      </span>
      <span className={`min-w-0 font-mono break-words ${muted ? "text-gray-500" : "text-gray-100"}`}>{formatAlg(solution.moves)}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onShow(solution);
        }}
        className="shrink-0 self-center rounded p-1 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors"
        title="Watch it on the cube as it was at this step"
        aria-label="Watch it on the cube as it was at this step"
      >
        <Play size={10} fill="currentColor" />
      </button>
    </div>
  );
}

// The steps as a table: the time columns (recog / exec, total), the same width in the header and in each row.
const RECOG_EXEC_COL = "w-[6.75rem] shrink-0 text-right";
const TOTAL_COL = "w-12 shrink-0 text-right";

function StageTimingRow({
  timing,
  onJump,
  moveCountOnly = false,
  stageCase,
  onOpenCase,
  verdict,
  solving = false,
  onShow,
  practise,
  items,
  held,
  current,
  extra,
}: {
  timing: StageTiming;
  /** Under the stage. */
  extra?: React.ReactNode;
  /** The stage's moves as seen, rotations included (a solve with rotations recorded). */
  items: DisplayItem[];
  /** The solve has its rotations: solutions are shown in the grip it was in. */
  held: boolean;
  /** Where the replay is. */
  current: CurrentItem | null;
  onJump: (stage: string, moveIndex: number) => void;
  moveCountOnly?: boolean;
  /** The algorithm case this stage started from (F2L / OLL / PLL / CMLL). */
  stageCase?: StageCase;
  onOpenCase?: (c: StageCase) => void;
  /** How it went against its reference solution (CFOP). */
  verdict?: StepVerdict;
  /** The solver is still looking for the reference. */
  solving?: boolean;
  /** Watch a solution from the cube as it was when the stage began. */
  onShow: (s: StepSolution) => void;
  /** Practise this stage's exact case in Steps (the cross, an F2L pair, OLL, PLL). */
  practise?: { onClick: () => void; title: string };
}) {
  const reached = timing.startMoveIndex !== null;
  // A stage with 0 moves either completed as a side effect of the previous
  // stage's last move (cascade — one turn satisfied two stages at once) or
  // was already done before the solve even started (e.g. cross pre-solved
  // by the scramble). Either way there's no dedicated execution to jump to.
  const skipped = timing.moveCount === 0;

  return (
    <div
      className={`group relative px-2.5 py-2 rounded-lg transition-colors ${
        reached ? "hover:bg-white/[0.05] cursor-pointer" : "opacity-60"
      }`}
      onClick={reached ? () => onJump(timing.stage, timing.startMoveIndex!) : undefined}
      title={reached ? "Jump the player to this stage" : undefined}
    >
      {reached && (
        <Play
          size={9}
          className="absolute left-0.5 top-3 opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ color: "var(--accent-bright)" }}
          fill="currentColor"
        />
      )}
      {/* Line 1: the step, its case and how it was done. Line 2: its moves, and the times in the table's columns. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold text-gray-100">{stageDescription(timing.stage, timing.detail)}</span>
        {skipped ? (
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/80">Skip</span>
        ) : (
          <span className="whitespace-nowrap text-[11px] text-gray-400 font-mono tabular-nums">{timing.moveCount} moves</span>
        )}
        {!skipped && isRealCase(stageCase) && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenCase?.(stageCase);
            }}
            className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors"
            title="This case's algorithms and your stats for it"
          >
            {caseTitle(stageCase)}
          </button>
        )}
        {!skipped && stageCase?.after ? (
          <span className="text-[10px] text-gray-400" title="A piece of the pair was stuck in another slot: the case came up once it was out">
            after {stageCase.after} {stageCase.after === 1 ? "move" : "moves"}
          </span>
        ) : null}
        {!skipped && isRealCase(stageCase) && stageCase.done !== undefined && (
          <DoneWith stageCase={stageCase} />
        )}
        {!skipped && verdict && <StepTags verdict={verdict} withTimes={!moveCountOnly} />}
        {!skipped && solving && <span className="text-[10px] text-gray-500">finding the shortest…</span>}
        {!skipped && stageCase?.name === "other" && (
          <span className="text-[10px] text-gray-500" title="Not one of the set's cases (e.g. a piece was in another slot)">
            not a standard case
          </span>
        )}
        {!skipped && practise && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              practise.onClick();
            }}
            className="ml-auto whitespace-nowrap text-[11px] font-semibold rounded-md px-1.5 py-0.5 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title={practise.title}
          >
            Practise →
          </button>
        )}
      </div>
      {(items.length > 0 || (!skipped && !moveCountOnly)) && (
        <div className="flex items-baseline gap-2 mt-0.5 text-[11px] font-mono">
          <p className="flex-1 min-w-0 text-gray-400 truncate">
            <MoveText items={items} current={current} />
          </p>
          {!skipped && !moveCountOnly && (
            <>
              <span className={`${RECOG_EXEC_COL} tabular-nums text-gray-400`} title="Recognition / execution time">
                {timing.stage !== "auf" && (
                  <>
                    {formatMs(timing.recognitionMs)}
                    <span className="text-gray-600"> / </span>
                    <span className="text-gray-300">{formatMs(timing.executionMs)}</span>
                  </>
                )}
              </span>
              <span className={`${TOTAL_COL} tabular-nums text-gray-100 font-semibold`} title="Total time for this stage">
                {formatMs(timing.totalMs)}
              </span>
            </>
          )}
        </div>
      )}
      {!skipped && verdict?.reference && verdict.over > 0 && (
        <BetterWay
          label={`Yours: ${verdict.count} · shorter (${verdict.reference.length}):`}
          solution={verdict.reference}
          onShow={onShow}
          title={`The shortest known for this step${!held ? " — cross down, as the algorithm set writes it" : " — in the grip you started it in"}`}
        />
      )}
      {!skipped && verdict?.sliceAlg && (
        <BetterWay muted label={`With M/S/E (${verdict.sliceAlg.length}):`} solution={verdict.sliceAlg} onShow={onShow} title="Shorter with slices — not necessarily faster: M, S and E are harder to turn" />
      )}
      {!skipped && extra}
    </div>
  );
}

/** The pickup / put-down in the steps' table (GLOSSARY: Hand times). */
function HandTimeRow({ label, ms, title }: { label: string; ms: number; title: string }) {
  return (
    <div className="flex items-baseline gap-2 px-2.5 py-1.5 text-[11px]" title={title}>
      <span className="flex-1 text-sm font-semibold text-gray-400">{label}</span>
      <span className={`${TOTAL_COL} font-mono tabular-nums text-gray-300 font-semibold`}>{formatMs(ms)}</span>
    </div>
  );
}

export function SolveAnalysis({
  record,
  onClose,
  onUseScramble,
  moveTargets,
  onMoveToSession,
  onMoveToNewSession,
  onDelete,
  moveCountOnly = false,
  readOnly = false,
  notice,
}: SolveAnalysisProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  // Shown when the clipboard is unavailable, so the link can still be copied by hand.
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const shareUnavailable = shareBlocker(record) !== null;

  async function handleShare() {
    const url = buildShareUrl(record, { moveCountOnly });
    if (!url) return;
    if (await copyText(url)) {
      setManualUrl(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setManualUrl(url);
    }
  }
  // Display text: collapsed, compact (R2 instead of R R).
  // Rotations (gyroscope): the moves as seen, with the x / y / z between them.
  const reading = useMoveReading();
  const held = useMemo(() => heldTokens(record, reading), [record, reading]);
  const rotations = held ? rotationCount(held) : null;
  const tokens = useMemo(() => held ?? plainTokens(record), [held, record]);
  const displayMoves = useMemo(() => displayItems(tokens, 0, record.moves.length), [tokens, record.moves.length]);
  // The move the replay is at, framed in the lists.
  const [current, setCurrent] = useState<CurrentItem | null>(null);
  const [method, setMethod] = useState<DisplayMethod>(record.method !== "unknown" ? record.method : "CFOP");
  const cubeRef = useRef<SolveReplayRef>(null);

  // A solve saved by an older detection (logic/solveStages): shown with its
  // stages recomputed, and the record brought up to date in storage.
  const healed = useMemo(() => (isStale(record) ? healedStages(record) : null), [record]);
  useEffect(() => {
    if (healed && !readOnly) patchSolve(record.id, healed);
  }, [healed, record.id, readOnly]);

  const detector = METHOD_DETECTORS[method];
  const boundaries = useMemo(() => BOUNDARIES_BY_METHOD[method]({ ...record, ...healed }) ?? [], [method, record, healed]);
  const timings = useMemo(() => stageTimingsOf(record, detector.stages, boundaries), [detector, boundaries, record]);
  // Which algorithm case each stage started from (CFOP: F2L / OLL / PLL; Roux: CMLL).
  const cases = useMemo(() => solveCases(record, method, boundaries), [record, method, boundaries]);
  // CFOP: each step against the shortest known way through it (logic/stepTags) — from the algorithm
  // sets, or the solver's for the cross and pairs that are none of their cases.
  const crossCase = method === "CFOP" ? crossCaseOf(record, boundaries) : null;
  const requests = useMemo(() => (method === "CFOP" ? solverRequests(record, boundaries, timings, cases) : {}), [method, record, boundaries, timings, cases]);
  const solved = useStageSolutions(requests);
  const verdicts = useMemo(() => {
    if (method !== "CFOP") return {};
    const grips = Object.fromEntries(timings.map((t) => [t.stage, held && t.startMoveIndex !== null ? gripAt(record.startRotation, held, t.startMoveIndex) : null]));
    return stepVerdicts(record, boundaries, timings, cases, solved, grips);
  }, [method, record, boundaries, timings, cases, solved, held]);
  const crossOptimalNow = solved.cross?.length ?? null;
  const [shown, setShown] = useState<{ stage: string; solution: StepSolution; setup: string } | null>(null);
  const showFrom = (t: StageTiming) => (solution: StepSolution) =>
    setShown({
      stage: stageDescription(t.stage, t.detail),
      solution,
      setup: [record.scramble, ...record.moves.slice(0, t.startMoveIndex ?? 0).map((m) => m.move), rotationTo(solution.hold)].filter(Boolean).join(" "),
    });
  // "Practise →": the cross — that exact cross in Steps (no algorithm to it); a case (F2L, OLL, PLL,
  // CMLL) — its algorithms in Practice → Algorithms, where the one to use is.
  const practiseFor = (stage: string): { onClick: () => void; title: string } | undefined => {
    if (readOnly) return undefined;
    if (stage === "cross") {
      if (method !== "CFOP" || !crossCase || !crossOptimalNow) return undefined;
      return {
        title: `This exact cross in Steps → Cross (Recognize, optimal ${crossOptimalNow})`,
        onClick: () => {
          onClose();
          openTrainer({ type: "cross", level: crossOptimalNow, bottom: crossCase.face, virtual: true, caseState: crossCase.start });
        },
      };
    }
    const c = cases[stage];
    if (!isRealCase(c) || !drillCase(c.kind, c.name)) return undefined;
    const { group, subgroup } = caseLocation(c.kind, c.kind === "af2l" ? c.subgroup : undefined);
    return {
      title: `${caseTitle(c)} in Practice → Algorithms — its algorithms, to drill`,
      onClick: () => {
        onClose();
        openDrill({ group, subgroup, caseName: c.name });
      },
    };
  };
  const [openCase, setOpenCase] = useState<StageCase | null>(null);
  /** Bumped when a case's default algorithm is chosen here. */
  const [defaultsRevision, setDefaultsRevision] = useState(0);
  const hands = handTimes(record);
  // For the method currently shown (its stage split defines the pauses).
  const fluency = fluencyPercent(timings, turningMs(record));

  // On the modal stack: the page's keys (the timer's Space) pause under it, Escape closes it when
  // it's on top (the case popup, itself a modal, closes first), focus stays in its card.
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, cardRef);

  // z-[80]: above OverlayModal (z-[70]) — this opens FROM the recent-solves
  // popup, so it must stack on top of it.
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4">
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-5xl max-h-full flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <div>
            <h2 className="text-white font-semibold text-base font-mono tabular-nums">
              {moveCountOnly ? `${record.moveCount} moves` : formatTimeMs(seriesTimeMs(record))}
            </h2>
            <p className="text-gray-400 text-xs mt-0.5">
              {moveCountOnly ? (
                record.method
              ) : (
                <>
                  {record.moveCount} moves · {record.tps.toFixed(2)} TPS
                  {rotations !== null && (
                    <>
                      {" · "}
                      <span title={`y rotations (regrips) during the solve, from the gyroscope — x and z are shown in the moves but not counted${record.startRotation ? ` — picked up with ${record.startRotation}` : ""}`}>
                        {rotations} y {rotations === 1 ? "rotation" : "rotations"}
                      </span>
                    </>
                  )}
                  {record.inspectionMs !== undefined && (
                    <>
                      {" · "}
                      <span title="From the cube scrambled to the timer started — not part of the time">inspection {(record.inspectionMs / 1000).toFixed(1)}</span>
                    </>
                  )}
                  {cubeLabel(record.cube) && <> · {cubeLabel(record.cube)}</>}
                  {fluency !== null && (
                    <>
                      {" · "}
                      <span title={FLUENCY_TOOLTIP}>
                        {fluency}% fluency
                      </span>
                    </>
                  )}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {notice && <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 bg-sky-500/10 rounded-md px-2 py-1">{notice}</span>}
            {!readOnly && (
              <button
                onClick={handleShare}
                disabled={shareUnavailable}
                className="btn-secondary text-xs"
                title={shareUnavailable ? "This solve can't be shared (it contains moves a link can't hold)" : "Copy a link that opens this solve in a preview"}
              >
                {copied ? <Check size={13} /> : <Link2 size={13} />} {copied ? "Link copied" : "Share"}
              </button>
            )}
            <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-white transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>
        {manualUrl && (
          <div className="px-5 py-2 border-b border-white/[0.06] flex items-center gap-2">
            <span className="text-[11px] text-gray-500 shrink-0">Copy this link:</span>
            <input
              readOnly
              value={manualUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-gray-950/60 border border-white/10 rounded-lg px-2 py-1 text-[11px] font-mono text-gray-300"
            />
          </div>
        )}

        <div className="flex flex-1 overflow-y-auto flex-col sm:flex-row">
          <div className="flex flex-col items-center gap-3 p-6 sm:border-r border-white/[0.06] sm:w-[26rem] shrink-0">
            <div className="w-full aspect-square rounded-xl overflow-hidden bg-gray-950/50">
              <SolveReplay ref={cubeRef} record={record} timings={moveCountOnly ? [] : timings} onCurrent={setCurrent} className="size-full" />
            </div>
            <p className="text-[11px] text-gray-400 text-center leading-relaxed font-mono break-all">
              {record.scramble}
              {held && record.startRotation && (
                <>
                  {" "}
                  <RotationMark move={record.startRotation} title="How the cube was picked up (from white top, green front)" />
                </>
              )}
            </p>
            <button
              onClick={() => {
                onClose();
                openAnalyze({
                  scramble: record.scramble,
                  solve: { moves: record.reducedMoves, timeMs: record.isDNF ? undefined : record.timeMs, moveCount: record.moveCount, method: record.method !== "unknown" ? record.method : undefined },
                });
              }}
              className="btn-secondary py-1.5 text-[11px] w-full"
              title="The scramble through CFOP, Roux and ZZ, step by step — with your solve next to it"
            >
              <Sparkles size={12} /> Analyze
            </button>
            {onUseScramble && (
              <button
                onClick={() => onUseScramble(record.scramble)}
                className="btn-secondary py-1.5 text-[11px] w-full"
                title="Re-scramble to this exact scramble and attempt it again"
              >
                <RotateCcw size={12} /> Use this scramble
              </button>
            )}
          </div>

          <div className="flex-1 p-5 space-y-5 min-w-0">
            <div className="flex items-center gap-1 bg-white/[0.04] rounded-lg p-0.5 w-fit">
              {METHODS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMethod(m)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    method === m ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <StageProgress label={method} stages={detector.stages} boundaries={boundaries} />

            {!moveCountOnly && <SolveTimingBar timings={timings} hands={hands} />}

            <div>
              <div className="flex items-baseline gap-2 mb-1.5 px-2.5 text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                <h3 className="flex-1 min-w-0">{method} steps</h3>
                {!moveCountOnly && (
                  <>
                    <span className={`${RECOG_EXEC_COL} normal-case tracking-normal font-mono text-gray-500`}>recog / exec</span>
                    <span className={`${TOTAL_COL} normal-case tracking-normal font-mono text-gray-500`}>total</span>
                  </>
                )}
              </div>
              <div className="flex flex-col gap-0.5">
                {!moveCountOnly && hands.pickupMs !== null && <HandTimeRow label="pickup" ms={hands.pickupMs} title="Timer started → first turn" />}
                {timings.map((t) => (
                  <StageTimingRow
                    key={t.stage}
                    timing={t}
                    onJump={(stage, idx) => cubeRef.current?.seekToStage(stage, idx)}
                    moveCountOnly={moveCountOnly}
                    stageCase={cases[t.stage]}
                    onOpenCase={setOpenCase}
                    verdict={verdicts[t.stage]}
                    solving={t.stage in requests && !(t.stage in solved)}
                    onShow={showFrom(t)}
                    held={held !== null}
                    practise={practiseFor(t.stage)}
                    items={t.startMoveIndex !== null && t.endMoveIndex !== null ? displayItems(tokens, t.startMoveIndex, t.endMoveIndex) : []}
                    current={current}
                    extra={
                      !readOnly && isRealCase(cases[t.stage]) && isAlgorithmSet(cases[t.stage].kind) ? (
                        <StageUsedAlgorithm stageCase={cases[t.stage]} revision={defaultsRevision} onAnswer={() => setDefaultsRevision((r) => r + 1)} />
                      ) : undefined
                    }
                  />
                ))}
                {!moveCountOnly && hands.putDownMs !== null && <HandTimeRow label="put-down" ms={hands.putDownMs} title="Last turn → timer stopped" />}
              </div>
            </div>

            <div>
              <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">Solve moves</h3>
              {record.startRotation && (
                <p className="text-[11px] text-gray-500 mb-1">
                  Picked up with <span className="font-mono"><RotationMark move={record.startRotation} /></span> (from white top, green front)
                </p>
              )}
              <p className="text-xs text-gray-300 font-mono break-all leading-relaxed">{displayMoves.length > 0 ? <MoveText items={displayMoves} current={current} /> : "—"}</p>
            </div>
          </div>
        </div>

        {openCase && (
          <CaseAlgorithmsModal kind={openCase.kind} name={openCase.name} subgroup={openCase.kind === "f2l" && openCase.pair?.held && openCase.pair.seen[0] ? SLOT_SUBGROUP[openCase.pair.seen[0].slot] : undefined} onClose={() => setOpenCase(null)} onNavigate={onClose} onDefaultChange={() => setDefaultsRevision((r) => r + 1)} layerClassName="z-[90]" />
        )}

        {shown && (
          <AlgPlaybackModal
            title={`${shown.stage}: ${shown.solution.length} moves`}
            subtitle="From the cube as it was at this step"
            alg={formatAlg(shown.solution.moves)}
            startSetup={shown.setup}
            onClose={() => setShown(null)}
            layerClassName="z-[90]"
          />
        )}

        {(onDelete || (onMoveToSession && ((moveTargets?.length ?? 0) > 0 || onMoveToNewSession))) && (
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-white/[0.06]">
            {onMoveToSession && ((moveTargets?.length ?? 0) > 0 || onMoveToNewSession) ? (
              <select
                value=""
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "__new__") onMoveToNewSession?.();
                  else if (value) onMoveToSession(value);
                }}
                className="bg-gray-950/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-[var(--accent)] transition-colors"
              >
                <option value="" disabled>
                  Move to session…
                </option>
                {(moveTargets ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                {onMoveToNewSession && <option value="__new__">+ New session…</option>}
              </select>
            ) : (
              <span />
            )}
            {onDelete && (
              <button
                onClick={() => {
                  if (confirmDelete) onDelete();
                  else setConfirmDelete(true);
                }}
                className="btn-danger"
              >
                <Trash2 size={13} /> {confirmDelete ? "Click again to delete" : "Delete solve"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
