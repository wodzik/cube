/**
 * Insights — your average stage split against a goal, the one thing to work
 * on, and your turning speed along the solve (logic/insights).
 */

import { puzzleOf } from "../logic/puzzle";
import { collectPocketCaseStats } from "../logic/pocketSolveSteps";
import { usePuzzle } from "../hooks/usePuzzle";
import { Fragment, useMemo, useState } from "react";
import { ChevronRight, Lightbulb } from "lucide-react";
import { PageBar } from "../components/PageBar";
import { Tabs } from "../components/Tabs";
import { TempoChart } from "../components/TempoChart";
import { stageGroupShades } from "../components/stageGroups";
import { getSessions, getSolves } from "../services/solveStore";
import { saveTypedGoals, typedGoals } from "../services/splitGoals";
import { openDrill } from "../services/drillNav";
import { openTab } from "../services/tabNav";
import { openTrainer } from "../services/trainerNav";
import { fmtMs } from "../logic/caseStats";
import {
  type Advice,
  type GoalSplit,
  type InsightMethod,
  type InsightSolve,
  INSIGHT_METHODS,
  INSIGHT_SOLVES,
  POCKET_INSIGHT_METHODS,
  insightMethods,
  MIN_INSIGHT_SOLVES,
  type PartTime,
  type SplitStage,
  adviceFor,
  averageSplit,
  averageTempo,
  goalOf,
  goalTotal,
  insightSolves,
  mainMethod,
  parseGoalTime,
  scaleGoal,
} from "../logic/insights";

const ALL_METHODS: readonly InsightMethod[] = [...INSIGHT_METHODS, ...POCKET_INSIGHT_METHODS];
const percent = (x: number) => `${Math.round(x * 100)}%`;

/** A goal, typed over: Enter or leaving the field sets it, Escape puts it back. */
function GoalInput({ ms, label, title, onChange }: { ms: number; label: string; title?: string; onChange: (ms: number) => void }) {
  const shown = fmtMs(ms);
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const typed = text === null ? null : parseGoalTime(text);
    setText(null);
    if (typed !== null) onChange(typed);
  };
  return (
    <input
      value={text ?? shown}
      inputMode="decimal"
      aria-label={`Goal: ${label}`}
      title={title}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setText(null);
      }}
      className="w-16 rounded-md border border-white/10 bg-gray-950/60 px-1.5 py-1 text-right font-mono tabular-nums text-gray-200 focus:border-[var(--accent)] focus:outline-none"
    />
  );
}

/** How far from the goal: "+0.62" over it, "−0.20" under. */
function Difference({ ms, goalMs }: { ms: number; goalMs: number }) {
  const d = ms - goalMs;
  if (Math.abs(d) < 5) return <>0.00</>;
  return (
    <span className={d > 0 ? "text-gray-100" : "text-gray-500"} title={`${percent(Math.abs(d) / goalMs)} ${d > 0 ? "over" : "under"} the goal`}>
      {d > 0 ? "+" : "−"}
      {fmtMs(Math.abs(d))}
    </span>
  );
}

function TimeCells({ time, total }: { time: PartTime; total: number }) {
  return (
    <>
      <td className="px-2 font-semibold text-gray-100">{fmtMs(time.totalMs)}</td>
      <td className="px-2">{percent(time.totalMs / total)}</td>
      <td className="hidden px-2 sm:table-cell">{fmtMs(time.recognitionMs)}</td>
      <td className="hidden px-2 sm:table-cell">{fmtMs(time.executionMs)}</td>
    </>
  );
}

function train({ train: where }: SplitStage) {
  if ("trainer" in where) openTrainer({ type: where.trainer });
  else openDrill({ group: where.weakest, weakest: true });
}

function AdviceCard({ advice, anyTyped }: { advice: Advice | null; anyTyped: boolean }) {
  if (!advice)
    return (
      <section className="panel flex items-center gap-3 px-4 py-3">
        <Lightbulb size={18} className="shrink-0 text-gray-500" />
        <p className="text-sm text-gray-200">{anyTyped ? "No stage stands out against your goal." : "Your split is balanced: no stage takes much more than usual."}</p>
      </section>
    );
  const { stage, because } = advice;
  return (
    <section className="panel flex flex-wrap items-center gap-3 px-4 py-3">
      <Lightbulb size={18} className="shrink-0 text-gray-400" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-semibold text-gray-100">
          {because ? `Work on ${stage.label} ${because.what}` : `Work on ${stage.label}`}
        </p>
        <p className="text-xs text-gray-400">
          {advice.typed
            ? `${stage.label} takes ${fmtMs(advice.meanMs)} s, ${percent(advice.meanMs / advice.goalMs - 1)} over your goal.`
            : `${stage.label} takes ${percent(advice.share)} of your solve; ${percent(stage.share)} is typical.`}
          {because && ` Its ${because.what}: ${fmtMs(because.meanMs)} s on average, ${fmtMs(because.fastMs)} s when you're fastest.`}
        </p>
      </div>
      <button onClick={() => train(stage)} className="btn-secondary shrink-0 text-xs">
        {"trainer" in stage.train ? `Practise ${stage.label}` : `Weakest ${stage.trainLabel ?? stage.label} cases`}
      </button>
    </section>
  );
}

export default function InsightsPage() {
  // The puzzle's own: a 3x3's by its method's stages, a 2x2's by the steps told from its moves.
  const puzzle = usePuzzle();
  const methods = insightMethods(puzzle);
  const solves = useMemo(() => getSolves().filter((s) => puzzleOf(s) === puzzle), [puzzle]);
  const sessions = useMemo(() => getSessions().filter((s) => puzzleOf(s) === puzzle), [puzzle]);
  const [chosen, setChosen] = useState<InsightMethod | null>(null);
  const [pickedSession, setSessionId] = useState<string | null>(null);
  const [goals, setGoals] = useState(() => Object.fromEntries(ALL_METHODS.map((m) => [m, typedGoals(m)])) as Record<InsightMethod, GoalSplit>);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  // (A session of the other puzzle, picked before the switch, is none here.)
  const sessionId = pickedSession !== null && sessions.some((s) => s.id === pickedSession) ? pickedSession : null;
  const found = useMemo(
    () => Object.fromEntries(methods.map((m) => [m, insightSolves(solves, sessions, m, sessionId)])) as Partial<Record<InsightMethod, InsightSolve[]>>,
    [methods, solves, sessions, sessionId]
  );
  // (A 2x2's way is the one with more solves: its latest solve may be one that a skip put with the other.)
  const method = chosen && methods.includes(chosen) ? chosen : puzzle === "2x2" ? methods.reduce((a, b) => ((found[b]?.length ?? 0) > (found[a]?.length ?? 0) ? b : a)) : mainMethod(found, methods);
  const used = useMemo(() => found[method] ?? [], [found, method]);
  // A 2x2's first side: how far from the shortest way, how often a whole layer.
  const side = useMemo(() => (puzzle === "2x2" && used.length ? collectPocketCaseStats(used.map((s) => s.record)).side : null), [puzzle, used]);
  const split = useMemo(() => averageSplit(used, method), [used, method]);
  const tempo = useMemo(() => averageTempo(used, split), [used, split]);

  const total = split.total.totalMs;
  const typed = goals[method];
  const typedLabels = split.stages.filter((s) => s.stage.id in typed).map((s) => s.stage.label);
  const goal = goalOf(method, total, typed);
  const setTyped = (next: GoalSplit) => {
    saveTypedGoals(method, next);
    setGoals((g) => ({ ...g, [method]: next }));
  };
  const enough = used.length >= MIN_INSIGHT_SOLVES;
  const advice = enough ? adviceFor(used, split, method, typed) : null;
  const hands = [split.pickupMs !== null && `Pickup ${fmtMs(split.pickupMs)}`, split.putDownMs !== null && `Put-down ${fmtMs(split.putDownMs)}`].filter(Boolean).join(" · ");

  return (
    <>
      <PageBar
        title="Insights"
        tabs={<Tabs label="Method" items={methods.map((m) => ({ id: m, label: m }))} value={method} onChange={setChosen} />}
        right={
          <>
        {enough && (
          <span className="hidden sm:inline text-[11px] text-gray-500">{used.length === INSIGHT_SOLVES ? `Your last ${INSIGHT_SOLVES} solves` : `${used.length} solves`}</span>
        )}
        <select
          value={sessionId ?? ""}
          onChange={(e) => setSessionId(e.target.value || null)}
          title="Session"
          className="max-w-48 rounded-lg border border-white/10 bg-gray-950/60 px-2.5 py-1.5 text-xs text-gray-300 focus:border-[var(--accent)] focus:outline-none"
        >
          <option value="">All sessions</option>
          {sessions
            .filter((s) => !s.moveCountOnly)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
          </>
        }
      />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-4 sm:px-6">

      {!enough ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center text-gray-500">
          <Lightbulb size={28} />
          <p className="text-sm">
            {used.length} of {MIN_INSIGHT_SOLVES} {method} solves
          </p>
          <p className="max-w-sm text-xs">
            {puzzle === "2x2"
              ? method === "Ortega"
                ? `Insights need ${MIN_INSIGHT_SOLVES} solves on a connected 2x2 done in Ortega's steps: a side, the top one colour, the corners home.`
                : `Insights need ${MIN_INSIGHT_SOLVES} solves on a connected 2x2 done in one look: a side, then the rest by one algorithm (CLL, EG).`
              : `Insights need ${MIN_INSIGHT_SOLVES} full solves on a connected cube, in a ${method} session that starts from a scramble.`}
          </p>
          <button onClick={() => openTab("solve")} className="text-xs font-semibold text-[var(--accent-bright)] hover:underline">
            Solve →
          </button>
        </div>
      ) : (
        <>
          <AdviceCard advice={advice} anyTyped={typedLabels.length > 0} />

          <section className="panel overflow-x-auto">
            <table className="w-full text-right font-mono text-xs tabular-nums text-gray-300">
              <thead className="font-sans text-[10px] uppercase tracking-widest text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Stage</th>
                  <th className="px-2 font-semibold">Average</th>
                  <th className="px-2 font-semibold">Share</th>
                  <th className="hidden px-2 font-semibold sm:table-cell">Recog.</th>
                  <th className="hidden px-2 font-semibold sm:table-cell">Exec.</th>
                  <th className="px-2 font-semibold">Goal</th>
                  <th className="px-3 font-semibold">Diff.</th>
                </tr>
              </thead>
              <tbody>
                {split.stages.map(({ stage, parts, ...time }) => {
                  const expanded = open.has(stage.id);
                  const toggle = () =>
                    setOpen((o) => {
                      const next = new Set(o);
                      if (!next.delete(stage.id)) next.add(stage.id);
                      return next;
                    });
                  return (
                    <Fragment key={stage.id}>
                      <tr className="border-t border-white/[0.05]">
                        <td className="px-3 py-1.5 text-left font-sans">
                          <span className="flex items-center gap-2 text-sm font-semibold text-gray-100">
                            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: stageGroupShades(stage.label)[0] }} />
                            {parts.length > 0 ? (
                              <button onClick={toggle} aria-expanded={expanded} className="flex items-center gap-1 hover:text-white">
                                {stage.label}
                                <ChevronRight size={14} className={`text-gray-500 transition-transform ${expanded ? "rotate-90" : ""}`} />
                              </button>
                            ) : (
                              stage.label
                            )}
                          </span>
                        </td>
                        <TimeCells time={time} total={total} />
                        <td className="px-2">
                          <GoalInput ms={goal[stage.id]} label={stage.label} onChange={(ms) => setTyped({ ...typed, [stage.id]: ms })} />
                        </td>
                        <td className="px-3">
                          <Difference ms={time.totalMs} goalMs={goal[stage.id]} />
                        </td>
                      </tr>
                      {expanded &&
                        parts.map((part, i) => (
                          <tr key={i} className="text-gray-400">
                            <td className="py-1 pl-8 pr-3 text-left font-sans">Pair {i + 1}</td>
                            <TimeCells time={part} total={total} />
                            <td />
                            <td />
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
                <tr className="border-t border-white/10">
                  <td className="px-3 py-1.5 text-left font-sans text-sm font-semibold text-gray-100">Solve</td>
                  <TimeCells time={split.total} total={total} />
                  <td className="px-2">
                    <GoalInput ms={goalTotal(goal)} label="Solve" title="Sets every stage's goal, in proportion" onChange={(ms) => setTyped(scaleGoal(goal, ms))} />
                  </td>
                  <td className="px-3">
                    <Difference ms={total} goalMs={goalTotal(goal)} />
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.05] px-3 py-2 text-[11px] text-gray-500">
              {typedLabels.length > 0 ? (
                <>
                  <span>{typedLabels.length === split.stages.length ? "Goal set by you." : `Goal set by you: ${typedLabels.join(", ")}. The rest is automatic.`}</span>
                  <button onClick={() => setTyped({})} className="font-semibold text-gray-300 hover:text-white" title="Back to the goal worked out from your average">
                    Auto
                  </button>
                </>
              ) : (
                <span title="The usual shares are examples given by solvers, not a rule. Type a time to set your own goal.">Goal: 10% under your average, in the usual shares.</span>
              )}
              {side && side.count > 0 && (
                <span title="The first side: turns over the fewest there were from the scramble, on average; how often it was a whole layer (else a face, its sides not agreeing).">
                  First side: +{side.meanOver.toFixed(1)} turns over the fewest · a layer {percent(side.layers / side.count)}
                </span>
              )}
              {hands && (
                <span className="ml-auto" title="Timer started → first turn, last turn → timer stopped. Not in the split.">
                  {hands}
                </span>
              )}
            </div>
          </section>

          <section className="panel flex flex-col gap-2 px-3 py-3">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">Turns per second along the solve</h2>
            {method === "Roux" && <p className="text-[11px] text-gray-500">An M turn counts as two, as in a solve's analysis.</p>}
            <TempoChart stages={tempo} />
          </section>
        </>
      )}
      </main>
    </>
  );
}
