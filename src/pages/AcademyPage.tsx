/**
 * AcademyPage — guided lessons with a FIXED curriculum (first layer,
 * second layer, last layer in four looks — see data/academy.ts).
 *
 * Two levels of navigation: a LESSON picker and the lesson's STEPS as tabs (the way OLL/PLL groups are tabs in Practice). Each step shows
 * its algorithms as selectable preview cards, and the drill cycles through
 * the SELECTED algorithms of the active step. Same drill machinery as
 * Practice (pending-move buffer, drill-round restart, batched-render-safe
 * attempt guard). Differences: the algorithm set is fixed (no editing, no
 * variants), notation shows trigger grouping — "F (R U R' U') F'" — and
 * attempts are session-scratch only (Academy is for learning, not stats).
 *
 * The cube is held white down (ACADEMY_SECTIONS.bottom), as the guides say;
 * the smart cube's turns are followed in that grip (logic/heldAs).
 *
 * Cube views are CUSTOM masks per step (academyStepMask) — even the plain
 * steps use an all-regular mask, because a mounted TwistyPlayer can't
 * switch from a mask back to a named stickering (see CubeVisualisation).
 * "corners" blacks out the LL edges the way EOCross masks its ignored
 * pieces; "last-layer" is the classic OLL look.
 */

import { timerStateOf, timerTime } from "../logic/timerState";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleHelp, Video, BookOpen } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { buildCaseSetupAlg, rotationsMade } from "../logic/moveParser";
import { formatTimeMs } from "../logic/statistics";
import { useSmartCube } from "../hooks/useSmartCube";
import { useBackLayer } from "../hooks/useBackLayer";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { TrainerPanel } from "../components/TrainerPanel";
import { PageBar } from "../components/PageBar";
import { Pills, Tabs } from "../components/Tabs";
import { ACADEMY_SECTIONS } from "../data/academySections";
import { AcademyAlgCard } from "../components/AcademyAlgCard";
import { AlgWindow } from "../components/AlgWindow";
import { tryWindowIsOpen } from "../services/tryWindow";
import { GuidesIndex } from "../components/GuidesIndex";
import { Tour, type TourNote } from "../components/Tour";
import { AcademyPathBar } from "../components/AcademyPathBar";
import { AcademyStage } from "../components/AcademyStage";
import { FIRST_SOLVE, type PathItem, type StageId, pathStage, stageOfDrill } from "../data/academyPath";
import { nextItem } from "../logic/academyPath";
import { academyProgress } from "../services/academyProgress";
import { GuidePage } from "../components/GuidePage";
import { guideById } from "../data/guides";
import type { SessionConfig } from "../types/session";
import { ACADEMY_LESSONS, academyCameraLongitude, parseDecoratedAlg, type AcademyStep } from "../data/academy";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { cubeAlg, heldMask, heldOrientation } from "../logic/heldAs";
import { frameForBottom } from "../logic/trainerCatalog";
import { academyStepMask } from "../logic/trainer/trainerMasks";
import { loadAcademyView, saveAcademyView } from "../services/lastView";

const FIRST_SOLVE_TAB = "first-solve";
/** The guide a first visit reads first: the tour ends in it. */
const GUIDES_FIRST = "getting-started";
const TOUR_SEEN_KEY = "nact_academy_tour_seen";

/** The first visit's tour of the page (components/Tour): each note beside its `data-tour` part. */
const TOUR: readonly TourNote[] = [
  {
    view: "solve",
    target: "first-solve",
    title: "Your first solve, counted",
    text: "Every step from a scrambled cube to a solved one, with the algorithms it takes under it. A step is ticked off here as you get it.",
  },
  {
    view: "solve",
    target: "first-solve-items",
    title: "Start with step 1",
    text: "A click opens it. It gives you a case to do with a smart cube — or do it on your own cube and tick it off.",
  },
  {
    target: "drills",
    title: "The drills",
    text: "Layer by layer has each step's algorithms, one case at a time with its moves shown. Pick the layer and its step here; the line under them says which step of your first solve they're for.",
  },
  {
    target: "guides",
    title: "Read how it's done",
    text: "The guides explain every step with pictures you can play. They open over this page — the next note is there.",
  },
  {
    view: "guides",
    target: "guides-back",
    title: "The way back",
    text: "This closes the guides and brings you back to practice.",
  },
  {
    view: "guides",
    target: "first-guide",
    title: "Begin here",
    text: "Getting started: the pieces, how to hold the cube and how moves are written. Then the guides below it, in order. The next note opens it.",
  },
  {
    view: "guide",
    target: "guide-close",
    title: "Inside a guide",
    text: "Read it top to bottom; its pictures play, and its buttons take you to the step or the drill they're about. This button closes the guide and brings you back to practice. The Tour button there shows these notes again.",
  },
];

/** "drill" is the lesson/step trainer; "guides" the guides index; { guide } one open guide (see components/GuidePage). */
/** `from`: the stage a guide was opened from, to go back to. */
type AcademyView = "drill" | "guides" | { guide: string; section?: string; from?: StageId } | { stage: StageId };

const ACADEMY_CONFIG: SessionConfig = {
  mode: "algorithm",
  startMethod: ["cube-move"],
  stopMethod: ["cube-solved"],
  useInspection: false,
  inspectionSeconds: 15,
};

const SELECTED_STORAGE_KEY = "nact_academy_selected";

/**
 * Session-scratch attempt times, module-scoped: Academy stats are
 * deliberately never persisted, but the page unmounts on every tab switch
 * — "session" means the app session, not one visit to the tab, so the
 * times live here between mounts and reset only on a reload.
 */
let sessionAttemptsCache: Record<string, number[]> = {};

/** Per-step selection, persisted; a step the user never touched defaults to its REQUIRED algs. */
function loadSelected(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(SELECTED_STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function selectedInStep(step: AcademyStep, stored: Record<string, string[]>): string[] {
  const ids = new Set(step.algs.map((a) => a.id));
  const fromStore = stored[step.id]?.filter((id) => ids.has(id));
  return fromStore ?? step.algs.filter((a) => a.required).map((a) => a.id);
}

export default function AcademyPage() {
  return (
    <SessionProvider config={ACADEMY_CONFIG}>
      <AcademyInner />
    </SessionProvider>
  );
}

function AcademyInner() {
  const { state } = useSession();
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const viewPrefs = useCaseViewPrefs(false, "academy");
  const { maskMoves, toggleMaskMoves } = useMaskMoves();

  // Where you were when you last left this tab (validated against the lessons that exist).
  const [restoredView] = useState(loadAcademyView);
  const [lessonId, setLessonId] = useState(() => restoredView?.lesson ?? ACADEMY_LESSONS[0].id);
  const lesson = ACADEMY_LESSONS.find((l) => l.id === lessonId) ?? ACADEMY_LESSONS[0];
  const [stepId, setStepId] = useState(() => restoredView?.step ?? lesson.steps[0].id);
  const [stored, setStored] = useState<Record<string, string[]>>(loadSelected);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillRound, setDrillRound] = useState(0);
  /** Session-scratch attempt times per alg id — never persisted (see sessionAttemptsCache). */
  const [attemptsMs, setAttemptsMs] = useState<Record<string, number[]>>(() => sessionAttemptsCache);
  const [showPlayback, setShowPlayback] = useState(false);
  // A first visit opens on the first solve; later ones where the page was left.
  const [academyView, setAcademyView] = useState<AcademyView>(() => {
    const stage = restoredView ? restoredView.stage : (nextItem(academyProgress()) ?? FIRST_SOLVE[0]).id;
    return stage && pathStage(stage) ? { stage: stage as StageId } : "drill";
  });
  /** The first solve's step last open: its tab comes back to it. */
  const [solveStage, setSolveStage] = useState<StageId | null>(() => restoredView?.stage as StageId | undefined ?? null);
  const openStage = typeof academyView === "object" && "stage" in academyView ? academyView.stage : null;
  useEffect(() => {
    if (openStage) setSolveStage(openStage);
  }, [openStage]);
  const showFirstSolve = () => {
    drill.clear();
    setAcademyView({ stage: solveStage ?? (nextItem(academyProgress()) ?? FIRST_SOLVE[0]).id });
  };

  // The tour, once, on the very first visit — afterwards from its button.
  // Marked seen at once (not when it ends), so leaving the page midway doesn't bring it back.
  // It ends in the first guide, where a first visit starts reading.
  /** The note the tour is at; null: no tour. */
  const [tourAt, setTourAt] = useState<number | null>(null);
  const endTour = useCallback(() => setTourAt(null), []);
  /** To a note, and the view its part is in: the first solve, the guides, else the drills of Layer by layer. */
  const tourTo = (at: number) => {
    setTourAt(at);
    const where = TOUR[at]?.view;
    if (where === "solve") return showFirstSolve();
    if (where === "guides") return setAcademyView("guides");
    if (where === "guide") return setAcademyView({ guide: GUIDES_FIRST });
    if (lesson.section !== "basics") switchLesson(ACADEMY_LESSONS[0].id);
    setAcademyView("drill");
  };
  const startTour = () => tourTo(0);
  useEffect(() => {
    if (localStorage.getItem(TOUR_SEEN_KEY)) return;
    localStorage.setItem(TOUR_SEEN_KEY, "true");
    tourTo(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);
  // Where the page is left, for the next visit: a drill, or a step of the first solve. Guides are passed through.
  // The tour's own way through the page isn't the user's: it leaves no trace.
  const atPractice = (academyView === "drill" || openStage !== null) && tourAt === null;
  /** The first solve's step practice was last at, or null: a drill. Guides close back to it. */
  const [practiceStage, setPracticeStage] = useState<StageId | null>(openStage);
  useEffect(() => {
    if (!atPractice) return;
    setPracticeStage(openStage);
    saveAcademyView(lessonId, stepId, openStage ?? undefined);
  }, [lessonId, stepId, openStage, atPractice]);
  const backToPractice = () => setAcademyView(practiceStage ? { stage: practiceStage } : "drill");
  // The phone's Back: from a guide to where it was opened from (the list, or its step), from the list to practice.
  const openGuide = typeof academyView === "object" && "guide" in academyView ? academyView : null;
  // (Not under the tour: Back ends that, and the tour's own way through the guides isn't the user's.)
  useBackLayer(tourAt === null && (academyView === "guides" || (openGuide !== null && !openGuide.from)), backToPractice);
  useBackLayer(tourAt === null && openGuide !== null, () => setAcademyView(openGuide?.from ? { stage: openGuide.from } : "guides"));
  const tour = tourAt !== null && <Tour notes={TOUR} at={tourAt} onAt={tourTo} onDone={endTour} />;

  // Back at the drill its cube is a new one: the case is put on it again.
  useEffect(() => {
    if (academyView === "drill") setDrillRound((r) => r + 1);
  }, [academyView]);

  const lessonsHere = ACADEMY_LESSONS.filter((l) => l.section === lesson.section);
  const step: AcademyStep = lesson.steps.find((s) => s.id === stepId) ?? lesson.steps[0];
  // The cube as the lesson holds it: white down for solving, white up blindfolded.
  const frame = frameForBottom(ACADEMY_SECTIONS.find((s) => s.id === lesson.section)!.bottom);
  const stepMask = useMemo(() => heldMask(orbitMaskToCubecore(academyStepMask(step.view)), frame), [step.view, frame]);
  // First-layer/second-layer cases turn on where a sticker points relative
  // to the SIDE of the cube (white right vs. up vs. front) — invisible from
  // the flat top-down 2D-LL angle every other step uses. Those two steps
  // get a 3D card instead.
  const cardVisualization = step.view === "first-layer" || step.view === "f2l" || step.view === "f2l-edges" ? "3D" : "experimental-2D-LL";
  const selectedIds = useMemo(() => selectedInStep(step, stored), [step, stored]);
  const selectedAlgs = useMemo(() => step.algs.filter((a) => selectedIds.includes(a.id)), [step, selectedIds]);
  const alg = selectedAlgs[Math.min(drillIdx, Math.max(selectedAlgs.length - 1, 0))];
  const decorated = useMemo(() => (alg ? parseDecoratedAlg(alg.alg) : null), [alg]);
  // Counted towards the first solve.
  /** The first solve's step these cases belong to. */
  const pathItem = stageOfDrill(lesson.id, step.id);

  const setSelection = (algId: string, selected: boolean) => {
    const next = { ...stored, [step.id]: selectedIds.filter((id) => id !== algId).concat(selected ? [algId] : []) };
    // Keep curriculum order within the stored list.
    next[step.id] = step.algs.map((a) => a.id).filter((id) => next[step.id].includes(id));
    setStored(next);
    localStorage.setItem(SELECTED_STORAGE_KEY, JSON.stringify(next));
  };

  const switchStep = (id: string) => {
    drill.clear();
    setStepId(id);
    setDrillIdx(0);
  };

  const switchLesson = (id: string) => {
    const next = ACADEMY_LESSONS.find((l) => l.id === id);
    if (!next || next.id === lessonId) return;
    drill.clear();
    setLessonId(next.id);
    setStepId(next.steps[0].id);
    setDrillIdx(0);
  };

  /** A drill's algorithm, wherever it is: its lesson and step opened, the algorithm up next. */
  const openAlg = (targetLessonId: string, targetStepId: string, algId: string) => {
    const target = ACADEMY_LESSONS.find((l) => l.id === targetLessonId)?.steps.find((s) => s.id === targetStepId);
    if (!target) return;
    drill.clear();
    const chosen = selectedInStep(target, stored);
    const ids = target.algs.map((a) => a.id).filter((id) => chosen.includes(id) || id === algId);
    if (!chosen.includes(algId)) {
      const next = { ...stored, [target.id]: ids };
      setStored(next);
      localStorage.setItem(SELECTED_STORAGE_KEY, JSON.stringify(next));
    }
    setLessonId(targetLessonId);
    setStepId(targetStepId);
    setDrillIdx(Math.max(0, ids.indexOf(algId)));
    setDrillRound((r) => r + 1); // the one already up, too: clear() dropped what was coming next
    setAcademyView("drill");
  };

  const openPathItem = (item: PathItem) => {
    drill.clear();
    setAcademyView({ stage: item.id });
  };

  const practiceNow = (algId: string) => {
    drill.clear();
    if (!selectedIds.includes(algId)) setSelection(algId, true);
    // Index within the (possibly just-extended) selection, in curriculum order.
    const ids = step.algs.map((a) => a.id).filter((id) => selectedIds.includes(id) || id === algId);
    setDrillIdx(Math.max(0, ids.indexOf(algId)));
    setDrillRound((r) => r + 1);
  };

  // The drill (hooks/useCaseDrill): arm the drilled algorithm, re-arm after
  // each round, record the time (this session only) and move to the next
  // selected algorithm.
  const algIdKey = alg?.id;
  const drill = useCaseDrill({
    view,
    armKey: `${algIdKey}|${drillRound}`,
    arm: () => {
      if (!decorated || decorated.tokens.length === 0) return null;
      const plain = decorated.tokens.join(" ");
      return { alg: plain, setup: cubeAlg(buildCaseSetupAlg(plain), frame), orientation: heldOrientation(frame) };
    },
    onComplete: ({ timeMs }) => {
      if (!alg) return;
      setAttemptsMs((prev) => {
        const next = { ...prev, [alg.id]: [...(prev[alg.id] ?? []), timeMs] };
        sessionAttemptsCache = next;
        return next;
      });
    },
    advanceAfterMs: 1200,
    onAdvance: () => {
      setDrillIdx((i) => (i + 1) % Math.max(selectedAlgs.length, 1));
      setDrillRound((r) => r + 1);
    },
  });

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      // An algorithm's window on "Try" (a guide's "Try on your cube", the drill's own "watch") has its own useSmartCube
      // listener — every move goes to every listener (see useSmartCube's
      // doc comment), so this drill must stay quiet while a guide is
      // showing or its hidden-underneath session would also advance/
      // complete from moves meant for the popup (same reason TrainingPage
      // suppresses its onMove while CaseEdit is open).
      if (academyView !== "drill" || tourAt !== null || tryWindowIsOpen()) return; // (nor under the tour: an attempt nobody saw)
      drill.onMove(move, timestamp);
    },
  });

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");

  const progress = selectCurrentProgress(state);
  const algTimes = alg ? (attemptsMs[alg.id] ?? []) : [];
  const bestMs = algTimes.length > 0 ? Math.min(...algTimes) : null;

  const timerState = timerStateOf(state.phase);
  // From memory: with the moves hidden the name is too, until the attempt is done.
  // Only with a cube: without one no attempt ends, and the name would never come back.
  const nameHidden = maskMoves && cube.connected && state.phase !== "done";
  const hintText = !alg
    ? "Select algorithms below to practice"
    : !cube.connected
      ? "Connect a smart cube to practise, or watch it with Show me how"
    : state.phase === "setup"
      ? "Make a move on the cube to start"
      : state.phase === "done"
        ? "Nice — next one coming up…"
        : null;

  // The first solve beside the sections: what to get, then what to drill for it and after it.
  const sectionTabs = (
    <Tabs
      label="Section"
      items={[{ id: FIRST_SOLVE_TAB, label: "Your first solve" }, ...ACADEMY_SECTIONS.map(({ id, title }) => ({ id: id as string, label: title }))]}
      value={openStage ? FIRST_SOLVE_TAB : lesson.section}
      onChange={(id) => {
        if (id === FIRST_SOLVE_TAB) return showFirstSolve();
        if (id !== lesson.section) switchLesson(ACADEMY_LESSONS.find((l) => l.section === id)!.id);
        setAcademyView("drill");
      }}
    />
  );
  const guidesButton = (
    <>
      <button onClick={startTour} className="btn-secondary" title="A short tour of this page">
        <CircleHelp size={13} /> Tour
      </button>
      <button onClick={() => setAcademyView("guides")} data-tour="guides" className="btn-secondary" title="What to read before practising: every method explained step by step">
        <BookOpen size={13} /> Guides
      </button>
    </>
  );

  if (typeof academyView === "object" && "stage" in academyView) {
    const stage = pathStage(academyView.stage);
    if (stage) {
      return (
        <>
        {tour}
        <AcademyStage
          key={stage.id}
          stage={stage}
          header={
            <>
              <PageBar title="Academy" tabs={sectionTabs} right={guidesButton} />
              <AcademyPathBar current={stage.id} onOpen={openPathItem} />
            </>
          }
          paused={tourAt !== null}
          onOpenGuide={(guide, section) => setAcademyView({ guide, section, from: stage.id })}
          onDrill={(targetLessonId, targetStepId) => {
            switchLesson(targetLessonId);
            switchStep(targetStepId);
            setAcademyView("drill");
          }}
          onOpen={openPathItem}
        />
        </>
      );
    }
  }

  if (academyView === "guides") {
    return (
      <>
        {tour}
        <GuidesIndex onOpen={(id) => setAcademyView({ guide: id })} onBack={backToPractice} />
      </>
    );
  }
  if (typeof academyView === "object" && "guide" in academyView) {
    const guide = guideById(academyView.guide);
    if (guide) {
      return (
        <>
        {tour}
        <GuidePage
          guide={guide}
          section={academyView.section}
          onStage={(stage) => pathStage(stage) && setAcademyView({ stage: stage as StageId })}
          onBack={() => setAcademyView(academyView.from ? { stage: academyView.from } : "guides")}
          onClose={() => (academyView.from ? setAcademyView({ stage: academyView.from }) : backToPractice())}
          closeLabel={academyView.from ? "Back to the step" : "Back to practice"}
          onOpenGuide={(id) => setAcademyView({ guide: id, from: academyView.from })}
          onPractice={(targetLessonId, targetStepId) => {
            switchLesson(targetLessonId);
            switchStep(targetStepId);
            setAcademyView("drill");
          }}
        />
        </>
      );
    }
  }

  return (
    <>
    {tour}
    {showPlayback && alg && (
      <AlgWindow
        title={alg.name}
        subtitle={step.title}
        alg={alg.alg}
        camera={{ latitude: 35, longitude: academyCameraLongitude(alg) }}
        cubeMask={stepMask}
        heldFrame={frame}
        onClose={() => setShowPlayback(false)}
      />
    )}
    <TrainerPanel
      layout="side"
      header={
        <>
        <PageBar title="Academy" tabs={sectionTabs} right={guidesButton}>
          <div data-tour="drills" className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
          {lessonsHere.length > 1 && (
            <>
              <Pills label="Lesson" items={lessonsHere.map((l) => ({ id: l.id, label: l.title, title: l.description }))} value={lessonId} onChange={switchLesson} />
              <span className="hidden sm:block w-px h-5 bg-white/[0.12]" />
            </>
          )}
          <Pills label="Step" items={lesson.steps.map((s) => ({ id: s.id, label: s.title }))} value={step.id} onChange={switchStep} />
          </div>
        </PageBar>
        {pathItem && (
          <p className="px-4 sm:px-6 py-1.5 text-xs text-gray-400 border-b border-white/[0.08]">
            These cases are for{" "}
            <button onClick={() => openPathItem(pathItem)} className="font-semibold text-gray-100 underline underline-offset-2 decoration-white/30 hover:text-white" title="Do the step on a random case">
              step {FIRST_SOLVE.indexOf(pathItem) + 1} of your first solve: {pathItem.title}
            </button>
          </p>
        )}
        </>
      }
      moves={decorated?.tokens ?? []}
      progress={progress}
      tracking={selectTracking(state)}
      sequenceKind="alg"
      sequenceDecorations={decorated?.decorations}
      showMaskToggle
      maskMoves={maskMoves}
      onToggleMask={toggleMaskMoves}
      loadingText={!alg ? "No algorithm selected" : undefined}
      completeText="Algorithm complete!"
      centerTop={
        alg ? (
          <div className="flex flex-col items-center gap-1 text-center">
            <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{nameHidden ? "Which case is this?" : alg.name}</h2>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                alg.required ? "bg-emerald-500/15 text-emerald-300" : "bg-sky-500/15 text-sky-300"
              }`}
            >
              {alg.required ? "required" : "nice to know"}
            </span>
            {nameHidden ? (
              <p className="text-sm text-gray-400 max-w-md leading-relaxed">Name it, then do it. The eye by the moves shows the name and the algorithm again.</p>
            ) : (
              alg.description && <p className="text-sm text-gray-300 max-w-md leading-relaxed">{alg.description}</p>
            )}
            <button
              onClick={() => setShowPlayback(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 mt-0.5 text-[11px] font-semibold text-gray-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] rounded-lg transition-colors"
              title="Watch the algorithm performed move by move"
            >
              <Video size={12} /> Show me how
            </button>
            <p className="text-[11px] text-gray-500 tabular-nums font-mono">
              {Math.min(drillIdx, Math.max(selectedAlgs.length - 1, 0)) + 1} / {selectedAlgs.length}
            </p>
          </div>
        ) : null
      }
      time={time}
      timerState={timerState}
      hintText={hintText}
      cubeRef={cubeRef}
      visualization="3D"
      cubeMask={stepMask}
      cubeOrientation={frame}
      // (The cube's own turns are mirrored here, not the algorithm's tokens: only the rotations it begins with are in the picture.)
      cubeRegrip={decorated ? rotationsMade(decorated.tokens) : undefined}
      hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
      hintFaceletsElevation={viewPrefs.hintElevation}
      backView={viewPrefs.backView}
      flatCubeRef={flatCubeRef}
      showFlatView={viewPrefs.flatView}
      viewPrefs={viewPrefs}
      cameraLatitude={35}
      cameraLongitude={alg ? academyCameraLongitude(alg) : 30}
      cubeSetupAlg=""
      timesMs={algTimes}
      statsLabel={alg && !nameHidden ? `This session — ${alg.name}` : "This session"}
      showAo12={false}
      statsAside={
        algTimes.length > 0 ? (
          <div className="panel p-5 h-full flex flex-col gap-2">
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">
              Attempts{bestMs !== null && (
                <>
                  {" "}· best <span className="text-emerald-400">{formatTimeMs(bestMs)}</span>
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {algTimes.map((ms, i) => (
                <span
                  key={i}
                  className={`px-2 py-0.5 rounded-md text-xs font-mono tabular-nums ${
                    ms === bestMs ? "bg-emerald-500/15 text-emerald-400" : "bg-white/[0.05] text-gray-300"
                  }`}
                >
                  {formatTimeMs(ms)}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-gray-600 mt-auto">Academy attempts are practice-only — not saved to stats.</p>
          </div>
        ) : undefined
      }
      bottom={
        <div className="flex flex-col px-4 sm:px-6 py-4">
          <h3 className="text-sm font-bold text-white">{step.title}</h3>
          <p className="text-sm text-gray-400 leading-relaxed mt-1 mb-4 max-w-3xl">{step.description}</p>
          {step.algs.length === 0 ? (
            <p className="text-xs text-gray-600 italic">Coming soon.</p>
          ) : (
            // Fixed-width tiles, not a stretching grid: a 2D case preview is
            // legible at ~150px and only gets cartoonish on wide screens.
            <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 176px))" }}>
              {step.algs.map((a) => (
                <AcademyAlgCard
                  key={a.id}
                  alg={a}
                  cubeMask={stepMask}
                  frame={frame}
                  visualization={cardVisualization}
                  selected={selectedIds.includes(a.id)}
                  onSelectedChange={(sel) => setSelection(a.id, sel)}
                  onPractice={() => practiceNow(a.id)}
                />
              ))}
            </div>
          )}
        </div>
      }
    />
    </>
  );
}
