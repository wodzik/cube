/**
 * PocketAcademyPage — the 2x2's Academy (GLOSSARY: First solve): its first
 * solve as three steps, and its guides (data/guides/pocket).
 *
 * A step is done on the user's own cube: the app looks at what a smart 2x2
 * has become (logic/pocketAcademy) — a layer made, the top one colour, the
 * cube solved — however it is held; without one it is ticked off by hand.
 * (A 3x3's step is done on a case on the screen, components/AcademyStage: a
 * smart 2x2 can't follow one. It has no centres, and doesn't feel being
 * turned as a whole.)
 */

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, Play, RefreshCw } from "lucide-react";
import type { State } from "@wodzik/cubecore/core";
import { POCKET_FIRST_SOLVE, type PocketStage, type PocketStageId, pocketStage } from "../data/pocketAcademy";
import { POCKET_GUIDES, guideById } from "../data/guides";
import { type Attempt, attemptAfter, beginAttempt, pocketItemDone, pocketNextItem, pocketPathCount, pocketStageDone, pocketStageReady } from "../logic/pocketAcademy";
import { timerTime } from "../logic/timerState";
import { markPocketStageDone, pocketAcademyProgress, usePocketAcademyProgress } from "../services/pocketAcademyProgress";
import { useBackLayer } from "../hooks/useBackLayer";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { useSmartCube } from "../hooks/useSmartCube";
import { GuideCard } from "../components/GuidesIndex";
import { GuidePage, renderInline } from "../components/GuidePage";
import { PageBar } from "../components/PageBar";
import { TrainerPanel } from "../components/TrainerPanel";

/** `from`: the step a guide was opened from, to go back to. */
type View = { stage: PocketStageId } | "guides" | { guide: string; section?: string; from?: PocketStageId };

const firstOpen = (): PocketStageId => (pocketNextItem(pocketAcademyProgress()) ?? POCKET_FIRST_SOLVE[0]).id;

export default function PocketAcademyPage() {
  const [view, setView] = useState<View>(() => ({ stage: firstOpen() }));
  /** The step practice was last at: guides close back to it. */
  const [lastStage, setLastStage] = useState<PocketStageId>(firstOpen);
  const openStage = typeof view === "object" && "stage" in view ? view.stage : null;
  useEffect(() => {
    if (openStage) setLastStage(openStage);
  }, [openStage]);
  const openGuide = typeof view === "object" && "guide" in view ? view : null;
  const backToSteps = () => setView({ stage: lastStage });
  // The phone's Back: from a guide to where it was opened from (the list, or its step), from the list to the steps.
  useBackLayer(view === "guides" || (openGuide !== null && !openGuide.from), backToSteps);
  useBackLayer(openGuide !== null, () => setView(openGuide?.from ? { stage: openGuide.from } : "guides"));

  if (view === "guides") {
    return (
      <>
        <PageBar
          title="Guides"
          right={
            <button onClick={backToSteps} className="btn-secondary">
              <ArrowLeft size={13} /> Back to the steps
            </button>
          }
        />
        <div className="max-w-5xl mx-auto px-4 sm:px-8 pb-10">
          <section className="pt-6">
            <h2 className="text-lg font-bold text-white">2x2</h2>
            <p className="text-sm text-gray-400 mt-1 max-w-2xl">Read them in order: your first solve, then the first method worth timing.</p>
            <div className="grid gap-3 mt-3">
              {POCKET_GUIDES.map((g, i) => (
                <GuideCard key={g.id} guide={g} step={i + 1} onOpen={() => setView({ guide: g.id })} />
              ))}
            </div>
          </section>
        </div>
      </>
    );
  }

  const guide = openGuide && guideById(openGuide.guide);
  if (openGuide && guide) {
    const back = () => setView(openGuide.from ? { stage: openGuide.from } : "guides");
    return (
      <GuidePage
        guide={guide}
        section={openGuide.section}
        onStage={(id) => pocketStage(id) && setView({ stage: id as PocketStageId })}
        onBack={back}
        onClose={() => (openGuide.from ? back() : backToSteps())}
        closeLabel={openGuide.from ? "Back to the step" : "Back to the steps"}
        onOpenGuide={(id) => setView({ guide: id, from: openGuide.from })}
        onPractice={() => undefined}
      />
    );
  }

  const stage = pocketStage(openStage ?? lastStage) ?? POCKET_FIRST_SOLVE[0];
  return (
    <Stage
      key={stage.id}
      stage={stage}
      onOpen={(id) => setView({ stage: id })}
      onGuides={() => setView("guides")}
      onOpenGuide={(id, section) => setView({ guide: id, section, from: stage.id })}
    />
  );
}

/** The three steps as a line, each a button; the open one lit. */
function Steps({ current, onOpen }: { current: PocketStageId; onOpen: (id: PocketStageId) => void }) {
  const progress = usePocketAcademyProgress();
  const { done, total } = pocketPathCount(progress);
  return (
    <nav aria-label="Your first 2x2 solve" className="flex flex-col items-center gap-2 px-4 sm:px-6 pt-2.5 pb-2 border-b border-white/[0.08]">
      <p className="text-xs text-gray-400 text-center">
        <span className="font-bold text-white">Your first 2x2 solve</span> ·{" "}
        <span className={`font-semibold tabular-nums ${done === total ? "text-emerald-400" : "text-gray-200"}`}>
          {done} of {total} steps done
        </span>{" "}
        · 2 algorithms to learn in all
      </p>
      <ol className="flex flex-wrap justify-center gap-1.5">
        {POCKET_FIRST_SOLVE.map((item, i) => {
          const isDone = pocketItemDone(item, progress);
          const lit = current === item.id;
          return (
            <li key={item.id}>
              <button
                onClick={() => onOpen(item.id)}
                aria-current={lit ? "step" : undefined}
                title={item.goal}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${lit ? "bg-white/[0.12] text-white" : "text-gray-400 hover:text-white hover:bg-white/[0.06]"}`}
              >
                <span className={`size-5 rounded-full flex items-center justify-center text-[10px] font-bold ${isDone ? "bg-emerald-500 text-white" : "bg-white/[0.1] text-gray-300"}`}>
                  {isDone ? <Check size={11} strokeWidth={3} /> : i + 1}
                </span>
                {item.title}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

interface StageProps {
  stage: PocketStage;
  onOpen: (id: PocketStageId) => void;
  onGuides: () => void;
  onOpenGuide: (guideId: string, section: string) => void;
}

function Stage({ stage, onOpen, onGuides, onOpenGuide }: StageProps) {
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const progress = usePocketAcademyProgress();
  const cube = useSmartCube({ onMove: (move) => view.addMove(move) });
  const session = cube.session;

  /**
   * The attempt at the step, from "Start" on a cube at its start (the cube
   * can't tell where a scramble ends, nor which layer is meant) to the step
   * done. Done stays until "Again": what is turned after it is the next step's.
   */
  const [at, setAt] = useState<Attempt | null>(null);
  const atRef = useRef(at);
  atRef.current = at;
  const [solved, setSolved] = useState<number[]>([]);
  const [cubeState, setCubeState] = useState<State | null>(() => session?.state ?? null);
  const put = (next: Attempt | null) => {
    atRef.current = next;
    setAt(next);
  };
  const begin = () => put(session ? beginAttempt(stage.id, session.state) : null);

  useEffect(() => {
    if (!session) {
      setCubeState(null);
      put(null);
      return;
    }
    view.setState(session.state);
    setCubeState(session.state);
    return session.on("state", (e) => {
      setCubeState(e.state);
      const was = atRef.current;
      if (e.reason !== "move") {
        view.setState(e.state);
        // The cube marked solved, or put right after a missed turn: an attempt under way isn't one any more.
        if (was && was.end === null) put(null);
        return;
      }
      if (!was || was.end !== null) return;
      const next = attemptAfter(was, stage.id, e.state, performance.now());
      if (next.end !== null) {
        setSolved((all) => [...all, next.end! - next.start!]);
        markPocketStageDone(stage.id);
      }
      put(next);
    });
  }, [session, stage.id, view]);

  const done = pocketItemDone(stage, progress);
  const justDone = !!at && at.end !== null;
  const going = !!at && at.end === null;
  const next = pocketNextItem(progress, stage);
  const number = POCKET_FIRST_SOLVE.indexOf(stage) + 1;
  const ready = cubeState !== null && pocketStageReady(stage.id, cubeState);
  const already = cubeState !== null && pocketStageDone(stage.id, cubeState);
  const before = POCKET_FIRST_SOLVE[number - 2];
  /** What comes before it is there, and this step a turn away: nothing to do (one time in six the corners come out home; a layer nearly made). */
  const tooNear = cubeState !== null && !ready && !already && (!before || pocketStageDone(before.id, cubeState));

  const hintText = justDone
    ? "Done. Go on — or do it again."
    : !cube.connected
      ? "Connect a smart 2x2 to do it here — or do it on your own cube and tick it off"
      : going
        ? at.start === null
          ? "Go."
          : null
        : ready
          ? "Your cube is where this step starts. Press Start, then go."
          : already
            ? `Your cube has this done already. ${stage.from}`
            : tooNear
              ? "One turn from done: nothing to do here. Scramble again."
              : stage.from;

  return (
    <TrainerPanel
      layout="side"
      header={
        <>
          <PageBar
            title="Academy"
            right={
              <button onClick={onGuides} className="btn-secondary">
                <BookOpen size={13} /> Guides
              </button>
            }
          />
          <Steps current={stage.id} onOpen={onOpen} />
        </>
      }
      moves={[]}
      progress={null}
      sequenceContent={
        <div className="flex flex-col items-center gap-1.5 max-w-2xl mx-auto text-center">
          <p className="text-base sm:text-lg font-semibold text-gray-100 leading-snug">{stage.goal}</p>
          {stage.algorithm && (
            <p className="text-sm text-gray-300">
              {stage.algorithm.name}: <span className="font-mono font-semibold text-white whitespace-nowrap">{stage.algorithm.alg}</span>
            </p>
          )}
        </div>
      }
      centerTop={
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
            Step {number} of {POCKET_FIRST_SOLVE.length}
          </p>
          <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{stage.title}</h2>
          <span className={`flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md ${done ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.06] text-gray-300"}`}>
            {done ? (
              <>
                <Check size={12} strokeWidth={3} /> done
              </>
            ) : (
              "not done yet"
            )}
          </span>
          <button onClick={() => onOpenGuide(stage.guide.id, stage.guide.section)} className="btn-secondary text-xs mt-1" title="The guide's section on this step">
            <BookOpen size={13} /> How it's done
          </button>
          {stage.rule && (
            <ul className="flex flex-col gap-1 mt-1 max-w-sm text-left text-[13px] text-gray-300 leading-snug">
              {stage.rule.map((line, i) => (
                <li key={line} className={i === 0 ? "text-gray-400" : "pl-3 border-l border-white/15"}>
                  {renderInline(line)}
                </li>
              ))}
            </ul>
          )}
        </div>
      }
      time={timerTime(at?.start ?? null, at?.end ?? null, going && at.start !== null)}
      timerState={justDone ? "solved" : going && at.start !== null ? "solving" : "idle"}
      hintText={hintText}
      controls={
        <div className="flex flex-wrap justify-center gap-2">
          {!cube.connected && (
            <button onClick={() => markPocketStageDone(stage.id, !done)} className={done ? "btn-secondary text-xs" : "btn-primary text-xs"}>
              <Check size={13} /> {done ? "Not done after all" : "I did it on my cube"}
            </button>
          )}
          {cube.connected && !going && (
            <button
              onClick={begin}
              disabled={!ready && !justDone}
              title={ready ? "Begin the step: the clock starts with your first turn" : stage.from}
              className={`${justDone ? "btn-secondary" : "btn-primary"} text-xs disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              {justDone ? (
                <>
                  <RefreshCw size={13} /> Again
                </>
              ) : (
                <>
                  <Play size={13} /> Start
                </>
              )}
            </button>
          )}
          {going && (
            <button onClick={() => put(null)} className="btn-secondary text-xs">
              Stop
            </button>
          )}
          {done && next && (
            <button onClick={() => onOpen(next.id)} className="btn-primary text-xs">
              Next: {next.title} <ArrowRight size={13} />
            </button>
          )}
        </div>
      }
      cubeRef={cubeRef}
      visualization="3D"
      flatCubeRef={flatCubeRef}
      cubeSetupAlg=""
      timesMs={solved}
      statsLabel={`This visit — ${stage.title}`}
      showAo12={false}
    />
  );
}
