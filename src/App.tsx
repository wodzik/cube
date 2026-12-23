import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type AnalyzeRequest, onOpenAnalyze } from "./services/analyzeNav";
import { type DrillRequest, onOpenDrill } from "./services/drillNav";
import { onOpenTab } from "./services/tabNav";
import { type TrainerRequest, onOpenTrainer } from "./services/trainerNav";
import { SmartCubeProvider } from "./hooks/useSmartCube";
import { CubeLookProvider } from "./hooks/useCubeLook";
import { useVersionCheck } from "./hooks/useVersionCheck";
import { useAlgorithmDataVersionCheck } from "./hooks/useAlgorithmDataVersionCheck";
import { useWakeLock } from "./hooks/useWakeLock";
import { useSharedSolve } from "./hooks/useSharedSolve";
import { UpdateNotice } from "./components/UpdateNotice";
import { AlgorithmDataUpdateNotice } from "./components/AlgorithmDataUpdateNotice";
import { AppLogo } from "./components/AppLogo";
import { AcademyIcon, NavBar, type NavEntry } from "./components/NavBar";
import { Settings } from "lucide-react";
import { useTheme } from "./hooks/useTheme";
import { useBackClosable } from "./hooks/useBackClosable";

// Lazy-loaded per tab: Training/Attack pull in the (large) OLL/PLL/F2L JSON
// data via algorithmStore, which Solve never needs — code-splitting here
// keeps the default "land on Solve" bundle small.
const SolvePage = lazy(() => import("./pages/SolvePage"));
const TrainingPage = lazy(() => import("./pages/TrainingPage"));
const AttackPage = lazy(() => import("./pages/AttackPage"));
const TrainersPage = lazy(() => import("./pages/TrainersPage"));
const BldTrainerPage = lazy(() => import("./pages/BldTrainerPage"));
const RecognitionPage = lazy(() => import("./pages/RecognitionPage"));
const VersusPage = lazy(() => import("./pages/VersusPage"));
const AnalyzePage = lazy(() => import("./pages/AnalyzePage"));
const CaseStatsPage = lazy(() => import("./pages/CaseStatsPage"));
const InsightsPage = lazy(() => import("./pages/InsightsPage"));
const AcademyPage = lazy(() => import("./pages/AcademyPage"));
const SettingsPanel = lazy(() => import("./components/SettingsPanel"));
const DebugPage = lazy(() => import("./pages/DebugPage"));
// The read-only preview a share link opens (#s=…) — loaded only when there is one.
const SharedSolveView = lazy(() => import("./components/SharedSolveView"));

type Tab = "solve" | "training" | "attack" | "trainer" | "bld" | "recognition" | "versus" | "analyze" | "stats" | "insights" | "academy" | "debug";

const NAV: NavEntry<Tab>[] = [
  { item: { id: "solve", label: "Solve" } },
  {
    menu: {
      label: "Practice",
      items: [
        { id: "training", label: "Algorithms" },
        { id: "trainer", label: "Steps" },
        { id: "recognition", label: "Recognition" },
        { id: "bld", label: "Blindfolded" },
        { id: "attack", label: "Time Attack" },
      ],
    },
  },
  { item: { id: "versus", label: "Versus" } },
  {
    menu: {
      label: "Analyze",
      items: [
        { id: "analyze", label: "Analyze a scramble" },
        { id: "stats", label: "Stats" },
        { id: "insights", label: "Insights" },
      ],
    },
  },
  { item: { id: "academy", label: "Academy", icon: <AcademyIcon /> } },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("solve");
  // Settings: a panel over the page, from the header's top-right corner; Back closes it.
  const { open: settingsOpen, show: openSettings, close: closeSettingsPanel } = useBackClosable("actSettings");
  // A data action in Settings (clear history, reset progress, import) changed storage under
  // the page, which still holds the old data and would write it back: re-read it on close.
  const [pageEpoch, setPageEpoch] = useState(0);
  const dataChanged = useRef(false);
  const closeSettings = () => {
    closeSettingsPanel();
    if (dataChanged.current) {
      dataChanged.current = false;
      // The page starts afresh: not on what a link opened there before.
      setDrillRequest(null);
      setTrainerRequest(null);
      setPageEpoch((n) => n + 1);
    }
  };
  const theme = useTheme();
  // Analyze a scramble from anywhere (a solve's analysis…): switch to the tab with it filled in.
  const [analyzeRequest, setAnalyzeRequest] = useState<AnalyzeRequest | null>(null);
  useEffect(
    () =>
      onOpenAnalyze((r) => {
        setAnalyzeRequest(r);
        setTab("analyze");
      }),
    []
  );
  // Drill one case's algorithm from anywhere (a solve's case, the case stats): switch to Algorithms on it.
  const [drillRequest, setDrillRequest] = useState<DrillRequest | null>(null);
  useEffect(
    () =>
      onOpenDrill((r) => {
        setDrillRequest(r);
        setTab("training");
      }),
    []
  );
  // A trainer on one case (a solve's cross…).
  const [trainerRequest, setTrainerRequest] = useState<TrainerRequest | null>(null);
  useEffect(
    () =>
      onOpenTrainer((r) => {
        setTrainerRequest(r);
        setTab("trainer");
      }),
    []
  );
  // Going to a tab yourself: what a link opened there before isn't asked for again.
  const goTo = useCallback((t: Tab) => {
    setDrillRequest(null);
    setTrainerRequest(null);
    setTab(t);
  }, []);
  useEffect(() => onOpenTab((t) => goTo(t as Tab)), [goTo]);
  const updateAvailable = useVersionCheck();
  const dataUpdateAvailable = useAlgorithmDataVersionCheck();
  const [dataNoticeDismissed, setDataNoticeDismissed] = useState(false);
  useWakeLock();
  const { state: sharedSolve, close: closeSharedSolve } = useSharedSolve();

  return (
    <SmartCubeProvider>
      <CubeLookProvider>
      {/* isolate: the fireworks (SolveFinish) go behind the page, over its background. */}
      <div className="app-bg isolate min-h-dvh flex flex-col">
        <header className="sticky top-0 z-50 h-(--header-h) pt-[env(safe-area-inset-top)] flex items-center px-2 sm:px-6 bg-gray-950/95">
          {/* Phones: brand hidden, the tab pill scrolls horizontally (it is
              wider than the viewport). ≥sm: the original centered grid. */}
          <div className="w-full flex sm:grid sm:grid-cols-[1fr_auto_1fr] items-center min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <AppLogo className="hidden sm:block size-12 shrink-0" />
              <span className="hidden lg:block text-sm font-bold tracking-wide text-gray-200 select-none whitespace-nowrap">
                (ANOTHER) Cube trainer
              </span>
            </div>
            <div className="min-w-0 flex-1 sm:flex-none overflow-x-auto nav-scroll">
              <NavBar entries={NAV} tab={tab} onSelect={goTo} />
            </div>
            <div className="flex items-center justify-end shrink-0">
              <button
                onClick={openSettings}
                title="Settings"
                aria-label="Settings"
                aria-haspopup="dialog"
                aria-expanded={settingsOpen}
                className={`shrink-0 p-2 rounded-xl transition-colors ${settingsOpen ? "text-gray-200 bg-white/5" : "text-gray-500 hover:text-gray-200 hover:bg-white/5"}`}
              >
                <Settings size={18} />
              </button>
            </div>
          </div>
        </header>
        <Suspense key={pageEpoch} fallback={null}>
          {tab === "solve" && <SolvePage />}
          {tab === "training" && <TrainingPage request={drillRequest} />}
          {tab === "attack" && <AttackPage />}
          {tab === "trainer" && <TrainersPage request={trainerRequest} />}
          {tab === "bld" && <BldTrainerPage />}
          {tab === "recognition" && <RecognitionPage />}
          {tab === "versus" && <VersusPage />}
          {tab === "analyze" && <AnalyzePage request={analyzeRequest} />}
          {tab === "stats" && <CaseStatsPage />}
          {tab === "insights" && <InsightsPage />}
          {tab === "academy" && <AcademyPage />}
          {tab === "debug" && <DebugPage />}
        </Suspense>

        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsPanel
              theme={theme}
              onClose={closeSettings}
              onDataChanged={() => (dataChanged.current = true)}
              onOpenDebug={() => {
                closeSettings();
                setTab("debug");
              }}
            />
          </Suspense>
        )}

        {sharedSolve && (
          <Suspense fallback={null}>
            <SharedSolveView state={sharedSolve} onClose={closeSharedSolve} />
          </Suspense>
        )}

        {/* Out of the app's own stacking (isolate): over any dialog. */}
        {createPortal(
          <>
            {updateAvailable && <UpdateNotice />}
            {!updateAvailable && dataUpdateAvailable && !dataNoticeDismissed && (
              <AlgorithmDataUpdateNotice onClose={() => setDataNoticeDismissed(true)} />
            )}
          </>,
          document.body
        )}
      </div>
      </CubeLookProvider>
    </SmartCubeProvider>
  );
}
