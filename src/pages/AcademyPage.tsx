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
import { useEffect, useMemo, useRef, useState } from "react";
import { GraduationCap, Video, BookOpen } from "lucide-react";
import { SessionProvider, useSession } from "../state/sessionContext";
import { selectCurrentProgress, selectTracking } from "../state/sessionSelectors";
import { buildCaseSetupAlg } from "../logic/moveParser";
import { formatTimeMs } from "../logic/statistics";
import { useSmartCube } from "../hooks/useSmartCube";
import { useMaskMoves } from "../hooks/useMaskMoves";
import { useCaseDrill } from "../hooks/useCaseDrill";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { TrainerPanel } from "../components/TrainerPanel";
import { PageBar } from "../components/PageBar";
import { Pills, Tabs } from "../components/Tabs";
import { ACADEMY_SECTIONS } from "../data/academySections";
import { AcademyAlgCard } from "../components/AcademyAlgCard";
import { AlgPlaybackModal } from "../components/AlgPlaybackModal";
import { GuidesIndex } from "../components/GuidesIndex";
import { GuidePage } from "../components/GuidePage";
import { guideById } from "../data/guides";
import type { SessionConfig } from "../types/session";
import { ACADEMY_LESSONS, academyCameraLongitude, parseDecoratedAlg, type AcademyStep } from "../data/academy";
import { orbitMaskToCubecore } from "../logic/cubecoreMask";
import { cubeAlg, heldMask, heldOrientation } from "../logic/heldAs";
import { frameForBottom } from "../logic/trainerCatalog";
import { academyStepMask } from "../logic/trainer/trainerMasks";
import { loadAcademyView, saveAcademyView } from "../services/lastView";

const ONBOARDING_SEEN_KEY = "nact_academy_onboarding_seen";

/** "drill" is the lesson/step trainer; "guides" the guides index; { guide } one open guide (see components/GuidePage). */
type AcademyView = "drill" | "guides" | { guide: string };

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
  useEffect(() => {
    saveAcademyView(lessonId, stepId);
  }, [lessonId, stepId]);
  const [stored, setStored] = useState<Record<string, string[]>>(loadSelected);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillRound, setDrillRound] = useState(0);
  /** Session-scratch attempt times per alg id — never persisted (see sessionAttemptsCache). */
  const [attemptsMs, setAttemptsMs] = useState<Record<string, number[]>>(() => sessionAttemptsCache);
  const [showPlayback, setShowPlayback] = useState(false);
  const [academyView, setAcademyView] = useState<AcademyView>("drill");

  // Open the guides index exactly once, on the very first visit —
  // afterward it only opens via the header button. Marked seen immediately
  // (not on close) so a visit that navigates away mid-guide doesn't loop.
  useEffect(() => {
    if (localStorage.getItem(ONBOARDING_SEEN_KEY)) return;
    localStorage.setItem(ONBOARDING_SEEN_KEY, "true");
    setAcademyView("guides");
  }, []);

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

  const practiceNow = (algId: string) => {
    drill.clear();
    if (!selectedIds.includes(algId)) setSelection(algId, true);
    // Index within the (possibly just-extended) selection, in curriculum order.
    const ids = step.algs.map((a) => a.id).filter((id) => selectedIds.includes(id) || id === algId);
    setDrillIdx(Math.max(0, ids.indexOf(algId)));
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
      // A guide's "Try on your cube" popup (VariantTest) has its own useSmartCube
      // listener — every move goes to every listener (see useSmartCube's
      // doc comment), so this drill must stay quiet while a guide is
      // showing or its hidden-underneath session would also advance/
      // complete from moves meant for the popup (same reason TrainingPage
      // suppresses its onMove while CaseEdit is open).
      if (academyView !== "drill") return;
      drill.onMove(move, timestamp);
    },
  });

  const time = timerTime(state.startTime, state.endTime, state.phase === "active");

  const progress = selectCurrentProgress(state);
  const algTimes = alg ? (attemptsMs[alg.id] ?? []) : [];
  const bestMs = algTimes.length > 0 ? Math.min(...algTimes) : null;

  const timerState = timerStateOf(state.phase);
  const hintText = !alg
    ? "Select algorithms below to practice"
    : !cube.connected
      ? "Connect a smart cube to practise, or watch it with Show me how"
    : state.phase === "setup"
      ? "Make a move on the cube to start"
      : state.phase === "done"
        ? "Nice — next one coming up…"
        : null;

  if (academyView === "guides") {
    return <GuidesIndex onOpen={(id) => setAcademyView({ guide: id })} onBack={() => setAcademyView("drill")} />;
  }
  if (academyView !== "drill") {
    const guide = guideById(academyView.guide);
    if (guide) {
      return (
        <GuidePage
          guide={guide}
          onBack={() => setAcademyView("guides")}
          onClose={() => setAcademyView("drill")}
          onOpenGuide={(id) => setAcademyView({ guide: id })}
          onPractice={(targetLessonId, targetStepId) => {
            switchLesson(targetLessonId);
            switchStep(targetStepId);
            setAcademyView("drill");
          }}
        />
      );
    }
  }

  return (
    <>
    {showPlayback && alg && (
      <AlgPlaybackModal
        title={alg.name}
        subtitle={step.title}
        alg={alg.alg}
        cubeMask={stepMask}
        heldFrame={frame}
        onClose={() => setShowPlayback(false)}
      />
    )}
    <TrainerPanel
      layout="side"
      header={
        <PageBar
          title="Academy"
          tabs={
            <Tabs
              label="Section"
              items={ACADEMY_SECTIONS.map(({ id, title }) => ({ id, label: title }))}
              value={lesson.section}
              onChange={(id) => id !== lesson.section && switchLesson(ACADEMY_LESSONS.find((l) => l.section === id)!.id)}
            />
          }
          right={
            <button onClick={() => setAcademyView("guides")} className="btn-secondary" title="What to read before practising: every method explained step by step">
              <BookOpen size={13} /> Guides
            </button>
          }
        >
          {lessonsHere.length > 1 && (
            <>
              <Pills label="Lesson" items={lessonsHere.map((l) => ({ id: l.id, label: l.title, title: l.description }))} value={lessonId} onChange={switchLesson} />
              <span className="hidden sm:block w-px h-5 bg-white/[0.12]" />
            </>
          )}
          <Pills label="Step" items={lesson.steps.map((s) => ({ id: s.id, label: s.title }))} value={step.id} onChange={switchStep} />
        </PageBar>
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
            <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{alg.name}</h2>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                alg.required ? "bg-emerald-500/15 text-emerald-300" : "bg-sky-500/15 text-sky-300"
              }`}
            >
              {alg.required ? "required" : "nice to know"}
            </span>
            {alg.description && <p className="text-sm text-gray-300 max-w-md leading-relaxed">{alg.description}</p>}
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
      statsLabel={alg ? `This session — ${alg.name}` : "This session"}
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
