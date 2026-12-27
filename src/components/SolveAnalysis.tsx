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
import { type CurrentItem, displayItems, gripAt, heldTokens, plainTokens, slicedTokens, rotationCount } from "../logic/solveRotations";
import { cubeLabel } from "../services/cubeRegistry";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useModalLayer } from "../hooks/useModalLayer";
import { Check, ChevronDown, Ellipsis, Link2, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { openAnalyze } from "../services/analyzeNav";
import type { SolveMethod, SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { SolveReplay, type SolveReplayRef } from "./SolveReplay";
import { MoveText, RotationMark, SolveSteps, stepMoves } from "./SolveSteps";
import { Popover } from "./Popover";
import { groupStageTimings } from "./stageGroups";
import { SolveTimingBar } from "./SolveTimingBar";
import { METHOD_DETECTORS } from "../logic/stageDetection/methodRegistry";
import { healedStages, isStale } from "../logic/solveStages";
import { fluencyPercent, FLUENCY_TOOLTIP } from "../logic/stageDetection/fluency";
import { handTimes, stageTimingsOf, turningMs } from "../logic/handTimes";
import type { StageTiming } from "../logic/stageDetection/stageTiming";
import { formatTimeMs, seriesTimeMs } from "../logic/statistics";
import { patchSolve } from "../services/solveStore";
import { buildShareUrl, shareBlocker } from "../logic/shareLink";
import { readShareRotations } from "../hooks/useShareRotations";
import { copyText } from "../logic/clipboard";
import { stepName } from "./stageDescriptions";
import { SLOT_SUBGROUP, type StageCase, caseLocation, caseTitle, crossCaseOf, isRealCase, solveCases } from "../logic/solveCases";
import { type StepSolution, rotationTo, solverRequests, stepVerdicts } from "../logic/stepTags";
import { useTurningHand } from "../hooks/useTurningHand";
import { useCostWeights } from "../hooks/useCostWeights";
import { useStageSolutions } from "../hooks/useStageSolutions";
import { AlgPlaybackModal } from "./AlgPlaybackModal";
import { applyMoves, formatAlg, solvedState } from "@wodzik/cubecore/core";
import { solvePocket } from "@wodzik/cubecore/solve";
import { PocketSolveSteps } from "./PocketSolveSteps";
import { puzzleOf } from "../logic/puzzle";
import { PuzzleScope } from "../hooks/usePuzzle";
import { drillCase } from "../logic/caseStats";
import { openDrill } from "../services/drillNav";
import { openTrainer } from "../services/trainerNav";
import { CaseAlgorithmsModal } from "./CaseAlgorithmsModal";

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

function Stat({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div title={title}>
      <dt className="text-xs text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-lg font-mono tabular-nums text-gray-100 truncate">{children}</dd>
    </div>
  );
}

/** The solve by its parts (Cross / F2L / OLL / PLL…): recognition, execution, total. */
function PartsTable({ timings, moves, moveCountOnly }: { timings: readonly StageTiming[]; /** A stage's moves as shown (a slice is one). */ moves: (t: StageTiming) => number; moveCountOnly: boolean }) {
  const parts = groupStageTimings(timings).filter((g) => g.timings.some((t) => t.moveCount > 0));
  const sum = (g: (typeof parts)[number], of: (t: StageTiming) => number) => g.timings.reduce((n, t) => n + of(t), 0);
  const time = (ms: number) => (ms / 1000).toFixed(2);
  if (parts.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-gray-400">
        <tr>
          <th className="text-left font-normal pb-1.5">Step</th>
          {!moveCountOnly && (
            <>
              <th className="text-right font-normal pb-1.5">Recognition</th>
              <th className="text-right font-normal pb-1.5">Execution</th>
            </>
          )}
          <th className="text-right font-normal pb-1.5">Moves</th>
          {!moveCountOnly && <th className="text-right font-normal pb-1.5">Total</th>}
        </tr>
      </thead>
      <tbody className="font-mono tabular-nums text-gray-300">
        {parts.map((g) => (
          <tr key={g.label} className="border-t border-white/[0.06]">
            <td className="py-2 font-sans font-semibold text-gray-100">{g.label}</td>
            {!moveCountOnly && (
              <>
                <td className="py-2 text-right">{g.label === "AUF" ? "—" : time(sum(g, (t) => t.recognitionMs))}</td>
                <td className="py-2 text-right">{g.label === "AUF" ? "—" : time(sum(g, (t) => t.executionMs))}</td>
              </>
            )}
            <td className="py-2 text-right">{sum(g, moves)}</td>
            {!moveCountOnly && <td className="py-2 text-right font-semibold text-gray-100">{time(sum(g, (t) => t.totalMs))}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const MENU_ITEM = "w-full text-left px-3 py-2 rounded-lg text-sm transition-colors truncate";

/** The rarer things done to a solve: another session, deleting it. */
function SolveMenu({ moveTargets, onMoveToSession, onMoveToNewSession, onDelete }: Pick<SolveAnalysisProps, "moveTargets" | "onMoveToSession" | "onMoveToNewSession" | "onDelete">) {
  const canMove = !!onMoveToSession && ((moveTargets?.length ?? 0) > 0 || !!onMoveToNewSession);
  if (!canMove && !onDelete) return null;
  return (
    <Popover label="More" trigger={<Ellipsis size={18} />} buttonClassName="p-1.5 rounded-lg text-gray-400 hover:text-white transition-colors" className="w-60 p-1.5">
      {(close) => (
        <>
          {canMove && (
            <>
              <p className="px-3 pt-1.5 pb-1 text-xs text-gray-400">Move to session</p>
              <div className="max-h-60 overflow-y-auto">
                {(moveTargets ?? []).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      close();
                      onMoveToSession!(t.id);
                    }}
                    className={`${MENU_ITEM} text-gray-200 hover:bg-white/[0.06]`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              {onMoveToNewSession && (
                <button
                  onClick={() => {
                    close();
                    onMoveToNewSession();
                  }}
                  className={`${MENU_ITEM} text-gray-200 hover:bg-white/[0.06]`}
                >
                  + New session…
                </button>
              )}
            </>
          )}
          {onDelete && (
            <div className={canMove ? "mt-1.5 pt-1.5 border-t border-white/[0.06]" : ""}>
              <DeleteItem onDelete={onDelete} />
            </div>
          )}
        </>
      )}
    </Popover>
  );
}

function DeleteItem({ onDelete }: { onDelete: () => void }) {
  const [asked, setAsked] = useState(false);
  return (
    <button onClick={() => (asked ? onDelete() : setAsked(true))} className={`${MENU_ITEM} flex items-center gap-2 text-red-400 hover:bg-red-500/10 ${asked ? "bg-red-500/10" : ""}`}>
      <Trash2 size={14} /> {asked ? "Click again to delete" : "Delete solve"}
    </button>
  );
}

/** A solve's analysis: a 3x3's by its method's steps, a 2x2's against the shortest solution. */
export function SolveAnalysis(props: SolveAnalysisProps) {
  // In the solve's own puzzle (a link can open a 3x3 solve while the app is on 2x2): its case pictures and playback follow it.
  const puzzle = puzzleOf(props.record);
  return <PuzzleScope puzzle={puzzle}>{puzzle === "2x2" ? <PocketSolveAnalysis {...props} /> : <CubeSolveAnalysis {...props} />}</PuzzleScope>;
}

/**
 * A 2x2 solve: the replay, its numbers, the scramble and the moves — and the
 * shortest solution there was (cubecore's 2x2 solver; at most 11 turns), to
 * compare with. No method; its steps are told from its moves (PocketSolveSteps).
 */
function PocketSolveAnalysis({ record, onClose, onUseScramble, moveTargets, onMoveToSession, onMoveToNewSession, onDelete, moveCountOnly = false, readOnly = false, notice }: SolveAnalysisProps) {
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
    } else setManualUrl(url);
  }
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(onClose, cardRef);
  const [current, setCurrent] = useState<CurrentItem | null>(null);
  const tokens = useMemo(() => plainTokens(record), [record]);
  const moves = useMemo(() => displayItems(tokens, 0, record.moves.length), [tokens, record.moves.length]);
  const shortest = useMemo(() => {
    try {
      return solvePocket(applyMoves(solvedState(), record.scramble));
    } catch {
      return null; // a scramble that isn't moves (an old or hand-made record)
    }
  }, [record.scramble]);
  const over = shortest && !record.isDNF ? record.moveCount - shortest.length : null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4">
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-5xl max-h-full flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 sm:gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/[0.06]">
          <h2 className="min-w-0 truncate text-white font-semibold text-lg sm:text-3xl font-mono tabular-nums">{moveCountOnly ? `${record.moveCount} moves` : formatTimeMs(seriesTimeMs(record))}</h2>
          <span className="shrink-0 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-sm font-semibold text-gray-100">2×2</span>
          <div className="ml-auto shrink-0 flex items-center gap-0.5 sm:gap-2">
            {notice && <span className="text-xs font-semibold text-sky-300 bg-sky-500/10 rounded-md px-2 py-1">{notice}</span>}
            {!readOnly && (
              <button onClick={handleShare} disabled={shareUnavailable} className="btn-secondary" aria-label="Share" title={shareUnavailable ? "This solve can't be shared (it contains moves a link can't hold)" : "Copy a link that opens this solve in a preview"}>
                {copied ? <Check size={14} /> : <Link2 size={14} />} <span className="hidden sm:inline">{copied ? "Link copied" : "Share"}</span>
              </button>
            )}
            <SolveMenu moveTargets={moveTargets} onMoveToSession={onMoveToSession} onMoveToNewSession={onMoveToNewSession} onDelete={onDelete} />
            <button onClick={onClose} aria-label="Close" className="p-1.5 text-gray-400 hover:text-white transition-colors">
              <X size={20} />
            </button>
          </div>
        </div>
        {manualUrl && (
          <div className="px-5 py-2 border-b border-white/[0.06] flex items-center gap-2">
            <span className="text-[11px] text-gray-500 shrink-0">Copy this link:</span>
            <input readOnly value={manualUrl} onFocus={(e) => e.currentTarget.select()} className="flex-1 min-w-0 bg-gray-950/60 border border-white/10 rounded-lg px-2 py-1 text-[11px] font-mono text-gray-300" />
          </div>
        )}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6 sm:space-y-8">
          <div className="grid md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] gap-6 md:gap-8 items-center">
            <div className="w-full max-w-[clamp(18rem,75dvh,26rem)] mx-auto aspect-square rounded-xl overflow-hidden bg-gray-950/50">
              <SolveReplay record={record} timings={[]} onCurrent={setCurrent} className="size-full" />
            </div>
            <div className="space-y-6 min-w-0">
              <dl className="grid grid-cols-3 gap-x-4 gap-y-4">
                <Stat label="Moves">{record.moveCount}</Stat>
                {!moveCountOnly && <Stat label="TPS">{record.tps.toFixed(2)}</Stat>}
                {shortest && (
                  <Stat label="Shortest" title="The fewest turns this scramble can be solved in">
                    {shortest.length}
                    {over !== null && over > 0 && <span className="text-sm text-gray-400"> (+{over})</span>}
                  </Stat>
                )}
                {!moveCountOnly && record.inspectionMs !== undefined && (
                  <Stat label="Inspection" title="From the cube scrambled to the timer started — not part of the time">
                    {(record.inspectionMs / 1000).toFixed(1)}
                  </Stat>
                )}
                {cubeLabel(record.cube) && (
                  <Stat label="Cube" title={cubeLabel(record.cube) ?? undefined}>
                    {cubeLabel(record.cube)}
                  </Stat>
                )}
              </dl>
              {shortest && shortest.length > 0 && (
                <div className="text-sm">
                  <p className="text-gray-400">Shortest solution</p>
                  <p className="mt-1 font-mono text-base text-gray-100 break-words">{formatAlg(shortest)}</p>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center gap-3 rounded-xl bg-white/[0.03] px-4 py-3">
            <p className="flex-1 min-w-0 text-sm sm:text-base text-gray-200 leading-relaxed font-mono break-words" title="Scramble">
              {record.scramble}
            </p>
            {onUseScramble && (
              <button onClick={() => onUseScramble(record.scramble)} className="btn-secondary shrink-0" title="Re-scramble to this exact scramble and attempt it again">
                <RotateCcw size={13} /> Use this scramble
              </button>
            )}
            {!readOnly && (
              <button
                onClick={() => {
                  onClose();
                  openAnalyze({ scramble: record.scramble, solve: { moves: record.reducedMoves, timeMs: record.isDNF ? undefined : record.timeMs, moveCount: record.moveCount } });
                }}
                className="btn-secondary shrink-0"
                title="The scramble through Ortega, CLL and EG, step by step — with your solve next to it"
              >
                <Sparkles size={13} /> Analyze
              </button>
            )}
          </div>

          <PocketSolveSteps record={record} moveCountOnly={moveCountOnly} onOpenCase={readOnly ? undefined : onClose} />

          <section className="px-3">
            <h3 className="mb-2 text-sm font-semibold text-gray-400">Moves</h3>
            {moves.length > 0 ? (
              <p className="text-base text-gray-200 font-mono break-words leading-relaxed">
                <MoveText items={moves} current={current} />
              </p>
            ) : (
              <p className="text-sm text-gray-400">No moves recorded: they come from a smart cube.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function CubeSolveAnalysis({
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
  const [copied, setCopied] = useState(false);
  // Shown when the clipboard is unavailable, so the link can still be copied by hand.
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const shareUnavailable = shareBlocker(record) !== null;

  async function handleShare() {
    const url = buildShareUrl(record, { moveCountOnly, rotations: readShareRotations() });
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
  // Without them: the slices still read from the moves alone (two opposite faces at one moment).
  const sliced = useMemo(() => (held ? null : slicedTokens(record, reading)), [held, record, reading]);
  const tokens = useMemo(() => held ?? sliced ?? plainTokens(record), [held, sliced, record]);
  /** The moves are shown as made (a slice is one), not as the cube reports them. */
  const asMade = held !== null || sliced !== null;
  const displayMoves = useMemo(() => displayItems(tokens, 0, record.moves.length), [tokens, record.moves.length]);
  /** A stage's moves as seen, rotations included. */
  const stageItems = (t: StageTiming) => (t.startMoveIndex !== null && t.endMoveIndex !== null ? displayItems(tokens, t.startMoveIndex, t.endMoveIndex) : []);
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
  const hand = useTurningHand();
  const ownWeights = useCostWeights();
  const verdicts = useMemo(() => {
    if (method !== "CFOP") return {};
    const grips = Object.fromEntries(timings.map((t) => [t.stage, held && t.startMoveIndex !== null ? gripAt(record.startRotation, held, t.startMoveIndex) : null]));
    return stepVerdicts(record, boundaries, timings, cases, solved, grips, hand);
    // (ownWeights: every cost anew when they change.)
  }, [method, record, boundaries, timings, cases, solved, held, hand, ownWeights]);
  // A slice comes as two face turns: the steps count it once (stepMoves), and the total follows them.
  const stepCount = (t: StageTiming) => stepMoves(t, stageItems(t), verdicts[t.stage], asMade);
  // The steps' sum when they are the whole solve (a run split by a step's end counts in both, as their rows show it).
  const covered = timings.reduce((n, t) => n + (t.startMoveIndex !== null && t.endMoveIndex !== null ? t.endMoveIndex - t.startMoveIndex + 1 : 0), 0) === record.moves.length;
  const totalMoves = covered ? timings.reduce((n, t) => n + stepCount(t), 0) : record.moveCount - timings.reduce((n, t) => n + Math.max(0, t.moveCount - stepCount(t)), 0);
  const crossOptimalNow = solved.cross?.length ?? null;
  const [shown, setShown] = useState<{ stage: string; solution: StepSolution; setup: string } | null>(null);
  const showFrom = (t: StageTiming, solution: StepSolution) =>
    setShown({
      stage: stepName(t.stage, t.detail),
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
        <div className="flex items-center gap-2 sm:gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/[0.06]">
          <h2 className="min-w-0 truncate text-white font-semibold text-lg sm:text-3xl font-mono tabular-nums">
            {moveCountOnly ? `${totalMoves} moves` : formatTimeMs(seriesTimeMs(record))}
          </h2>
          <span className="relative flex items-center shrink-0">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as DisplayMethod)}
              aria-label="Method"
              title="The solve's steps by this method"
              className="appearance-none bg-white/[0.06] hover:bg-white/10 rounded-lg pl-2.5 pr-7 sm:pl-3 sm:pr-8 py-1.5 text-sm font-semibold text-gray-100 cursor-pointer transition-colors"
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2 sm:right-2.5 text-gray-400 pointer-events-none" />
          </span>
          <div className="ml-auto shrink-0 flex items-center gap-0.5 sm:gap-2">
            {notice && <span className="text-xs font-semibold text-sky-300 bg-sky-500/10 rounded-md px-2 py-1">{notice}</span>}
            {!readOnly && (
              <button
                onClick={handleShare}
                disabled={shareUnavailable}
                className="btn-secondary"
                aria-label="Share"
                title={shareUnavailable ? "This solve can't be shared (it contains moves a link can't hold)" : "Copy a link that opens this solve in a preview"}
              >
                {copied ? <Check size={14} /> : <Link2 size={14} />} <span className="hidden sm:inline">{copied ? "Link copied" : "Share"}</span>
              </button>
            )}
            <SolveMenu moveTargets={moveTargets} onMoveToSession={onMoveToSession} onMoveToNewSession={onMoveToNewSession} onDelete={onDelete} />
            <button onClick={onClose} aria-label="Close" className="p-1.5 text-gray-400 hover:text-white transition-colors">
              <X size={20} />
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

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6 sm:space-y-8">
          {!moveCountOnly && <SolveTimingBar timings={timings} hands={hands} large />}

          <div className="grid md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] gap-6 md:gap-8 items-center">
            <div className="w-full max-w-[clamp(18rem,75dvh,26rem)] mx-auto aspect-square rounded-xl overflow-hidden bg-gray-950/50">
              <SolveReplay ref={cubeRef} record={record} timings={moveCountOnly ? [] : timings} onCurrent={setCurrent} className="size-full" />
            </div>
            <div className="space-y-6 min-w-0">
              <dl className="grid grid-cols-3 gap-x-4 gap-y-4">
                <Stat label="Moves">{totalMoves}</Stat>
                {!moveCountOnly && <Stat label="TPS">{record.tps.toFixed(2)}</Stat>}
                {!moveCountOnly && fluency !== null && (
                  <Stat label="Fluency" title={FLUENCY_TOOLTIP}>
                    {fluency}%
                  </Stat>
                )}
                {rotations !== null && (
                  <Stat label="y rotations" title={`Regrips during the solve, from the gyroscope — x and z are shown in the moves but not counted${record.startRotation ? ` — picked up with ${record.startRotation}` : ""}`}>
                    {rotations}
                  </Stat>
                )}
                {!moveCountOnly && record.inspectionMs !== undefined && (
                  <Stat label="Inspection" title="From the cube scrambled to the timer started — not part of the time">
                    {(record.inspectionMs / 1000).toFixed(1)}
                  </Stat>
                )}
                {cubeLabel(record.cube) && (
                  <Stat label="Cube" title={cubeLabel(record.cube) ?? undefined}>
                    {cubeLabel(record.cube)}
                  </Stat>
                )}
              </dl>
              <PartsTable timings={timings} moves={(t) => stepMoves(t, stageItems(t), verdicts[t.stage], asMade)} moveCountOnly={moveCountOnly} />
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center gap-3 rounded-xl bg-white/[0.03] px-4 py-3">
            <p className="flex-1 min-w-0 text-sm sm:text-base text-gray-200 leading-relaxed font-mono break-words" title="Scramble">
              {record.scramble}
              {held && record.startRotation && (
                <>
                  {" "}
                  <RotationMark move={record.startRotation} title="How the cube was picked up (from white top, green front)" />
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
              {onUseScramble && (
                <button onClick={() => onUseScramble(record.scramble)} className="btn-secondary" title="Re-scramble to this exact scramble and attempt it again">
                  <RotateCcw size={13} /> Use this scramble
                </button>
              )}
              <button
                onClick={() => {
                  onClose();
                  openAnalyze({
                    scramble: record.scramble,
                    solve: { moves: record.reducedMoves, timeMs: record.isDNF ? undefined : record.timeMs, moveCount: record.moveCount, method: record.method !== "unknown" ? record.method : undefined },
                  });
                }}
                className="btn-secondary"
                title="The scramble through CFOP, Roux and ZZ, step by step — with your solve next to it"
              >
                <Sparkles size={13} /> Analyze
              </button>
            </div>
          </div>

          <section>
            <h3 className="px-3 mb-1 text-sm font-semibold text-gray-400">Steps</h3>
            {record.moves.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">No moves recorded: the steps come from a smart cube.</p>}
            {record.moves.length > 0 && <SolveSteps
              key={method}
              steps={timings.map((t) => ({
                timing: t,
                items: stageItems(t),
                stageCase: cases[t.stage],
                verdict: verdicts[t.stage],
                reached: boundaries.some((b) => b.stage === t.stage),
                solving: t.stage in requests && !(t.stage in solved),
                practise: practiseFor(t.stage),
              }))}
              hands={hands}
              current={current}
              held={held !== null}
              asMade={asMade}
              moveCountOnly={moveCountOnly}
              offerUsed={!readOnly}
              defaultsRevision={defaultsRevision}
              onDefaultChange={() => setDefaultsRevision((r) => r + 1)}
              onJump={(stage, idx) => cubeRef.current?.seekToStage(stage, idx)}
              onOpenCase={setOpenCase}
              onShow={showFrom}
            />}
          </section>

          <details className="group px-3">
            <summary className="flex items-center gap-1.5 w-fit cursor-pointer list-none text-sm font-semibold text-gray-400 hover:text-gray-100 transition-colors">
              <ChevronDown size={15} className="-rotate-90 group-open:rotate-0 transition-transform" /> All moves
            </summary>
            {record.startRotation && (
              <p className="text-sm text-gray-400 mt-3">
                Picked up with <span className="font-mono"><RotationMark move={record.startRotation} /></span> (from white top, green front)
              </p>
            )}
            <p className="mt-3 text-base text-gray-200 font-mono break-words leading-relaxed">{displayMoves.length > 0 ? <MoveText items={displayMoves} current={current} /> : "—"}</p>
          </details>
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

      </div>
    </div>
  );
}
