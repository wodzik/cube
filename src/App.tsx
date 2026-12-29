import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { type AnalyzeRequest, onOpenAnalyze } from "./services/analyzeNav";
import { type DrillRequest, onOpenDrill } from "./services/drillNav";
import { onOpenTab } from "./services/tabNav";
import { type TrainerRequest, onOpenTrainer } from "./services/trainerNav";
import { SmartCubeProvider } from "./hooks/useSmartCube";
import { PuzzleProvider, usePuzzle } from "./hooks/usePuzzle";
import { PuzzleSwitch } from "./components/PuzzleSwitch";
import type { Puzzle } from "./logic/puzzle";
import { TimerDeviceProvider } from "./hooks/useTimerDevice";
import { CubeLookProvider } from "./hooks/useCubeLook";
import { useVersionCheck } from "./hooks/useVersionCheck";
import { useAlgorithmDataVersionCheck } from "./hooks/useAlgorithmDataVersionCheck";
import { useWakeLock } from "./hooks/useWakeLock";
import { useSharedSolve } from "./hooks/useSharedSolve";
import { UpdateNotice } from "./components/UpdateNotice";
import { AlgorithmDataUpdateNotice } from "./components/AlgorithmDataUpdateNotice";
import { AppLogo } from "./components/AppLogo";
import { DeviceButtons } from "./components/DeviceButtons";
import { HeaderLights, SeasonalHat } from "./components/SeasonalHeader";
import { Wordmark } from "./components/Wordmark";
import { AcademyIcon, NavBar, NavMenu, type NavEntry } from "./components/NavBar";
import { Settings } from "lucide-react";
import { useSeason } from "./hooks/useSeason";
import { useTheme } from "./hooks/useTheme";

// Lazy-loaded per tab: Training/Attack pull in the (large) OLL/PLL/F2L JSON
// data via algorithmStore, which Solve never needs — code-splitting here
// keeps the default "land on Solve" bundle small.
const SolvePage = lazy(() => import("./pages/SolvePage"));
const TrainingPage = lazy(() => import("./pages/TrainingPage"));
const AttackPage = lazy(() => import("./pages/AttackPage"));
const TrainersPage = lazy(() => import("./pages/TrainersPage"));
const BldTrainerPage = lazy(() => import("./pages/BldTrainerPage"));
const PocketAcademyPage = lazy(() => import("./pages/PocketAcademyPage"));
const PocketBldPage = lazy(() => import("./pages/PocketBldPage"));
const RecognitionPage = lazy(() => import("./pages/RecognitionPage"));
const PocketRecognitionPage = lazy(() => import("./pages/PocketRecognitionPage"));
const VersusPage = lazy(() => import("./pages/VersusPage"));
const AnalyzePage = lazy(() => import("./pages/AnalyzePage"));
const PocketAnalyzePage = lazy(() => import("./pages/PocketAnalyzePage"));
const CaseStatsPage = lazy(() => import("./pages/CaseStatsPage"));
const PocketCaseStatsPage = lazy(() => import("./pages/PocketCaseStatsPage"));
const InsightsPage = lazy(() => import("./pages/InsightsPage"));
const AcademyPage = lazy(() => import("./pages/AcademyPage"));
const SettingsPanel = lazy(() => import("./components/SettingsPanel"));
// Loaded without being asked for: if it can't be (offline, a newer deploy), the app goes on without it.
const SeasonalLook = lazy(() => import("./seasonal/SeasonalLook").catch(() => ({ default: () => null })));
const DebugPage = lazy(() => import("./pages/DebugPage"));
// The read-only preview a share link opens (#s=…) — loaded only when there is one.
const SharedSolveView = lazy(() => import("./components/SharedSolveView"));

type Tab = "solve" | "training" | "attack" | "trainer" | "bld" | "recognition" | "versus" | "analyze" | "stats" | "insights" | "academy" | "debug";

/** The pages a 2x2 has (GLOSSARY: Puzzle); the rest are about the 3x3 and its methods. */
const POCKET_TABS: ReadonlySet<Tab> = new Set<Tab>(["solve", "training", "attack", "trainer", "bld", "recognition", "versus", "academy", "debug", "stats", "analyze", "insights"]);

/** A page's line in the menu where a 2x2's is another. */
const POCKET_HINT: Partial<Record<Tab, string>> = { analyze: "Short Ortega, CLL, EG, TCLL and LS solutions" };

/** The menu for a puzzle: a 2x2's without the pages it hasn't got, a menu of one page as that page. */
function navFor(puzzle: Puzzle): NavEntry<Tab>[] {
  if (puzzle === "3x3") return NAV;
  return NAV.flatMap((entry): NavEntry<Tab>[] => {
    if (entry.item) return POCKET_TABS.has(entry.item.id) ? [entry] : [];
    const items = entry.menu!.items.filter((i) => POCKET_TABS.has(i.id)).map((i) => (POCKET_HINT[i.id] ? { ...i, hint: POCKET_HINT[i.id] } : i));
    return items.length === 0 ? [] : items.length === 1 ? [{ item: { id: items[0].id, label: items[0].label } }] : [{ menu: { ...entry.menu!, items } }];
  });
}

const NAV: NavEntry<Tab>[] = [
  { item: { id: "solve", label: "Solve" } },
  {
    menu: {
      label: "Practice",
      items: [
        { id: "training", label: "Algorithms", hint: "Learn and drill sets: F2L, OLL, PLL, CMLL…" },
        { id: "trainer", label: "Steps", hint: "Cross, pairs, blocks — against the shortest" },
        { id: "recognition", label: "Recognition", hint: "Name the case fast, no turning" },
        { id: "bld", label: "Blindfolded", hint: "Memo, letter pairs, whole blind solves" },
        { id: "attack", label: "Time Attack", hint: "A whole set in one run, against the clock" },
      ],
    },
  },
  { item: { id: "versus", label: "Versus" } },
  {
    menu: {
      label: "Analyze",
      items: [
        { id: "analyze", label: "Analyze a scramble", hint: "Short CFOP, Roux and ZZ solutions" },
        { id: "stats", label: "Stats", hint: "How fast you are on every case" },
        { id: "insights", label: "Insights", hint: "Where your time goes, what to practise" },
      ],
    },
  },
  { item: { id: "academy", label: "Academy", icon: <AcademyIcon /> } },
];

export default function App() {
  return (
    <SmartCubeProvider>
      <PuzzleProvider>
        <AppShell />
      </PuzzleProvider>
    </SmartCubeProvider>
  );
}

function AppShell() {
  const puzzle = usePuzzle();
  const nav = navFor(puzzle);
  const [openTab, setTab] = useState<Tab>("solve");
  // A page the puzzle hasn't got: Solve instead.
  const tab: Tab = puzzle === "2x2" && !POCKET_TABS.has(openTab) ? "solve" : openTab;
  // Settings: a panel over the page, from the header's top-right corner; Back closes it.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = () => setSettingsOpen(true);
  // A data action in Settings (clear history, reset progress, import) changed storage under
  // the page, which still holds the old data and would write it back: re-read it on close.
  const [pageEpoch, setPageEpoch] = useState(0);
  const dataChanged = useRef(false);
  const closeSettings = () => {
    setSettingsOpen(false);
    if (dataChanged.current) {
      dataChanged.current = false;
      // The page starts afresh: not on what a link opened there before.
      setDrillRequest(null);
      setTrainerRequest(null);
      setPageEpoch((n) => n + 1);
    }
  };
  const theme = useTheme();
  const season = useSeason();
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
  // A scramble asked about on one puzzle is no question on the other.
  useEffect(() => setAnalyzeRequest(null), [puzzle]);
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
      <TimerDeviceProvider>
      <CubeLookProvider>
      <div className="min-h-dvh flex flex-col">
        <header className="app-header sticky top-0 z-50 h-(--header-h) pt-[env(safe-area-inset-top)] flex items-center px-2 sm:px-6 bg-gray-950/95">
          {/* One row. Phones: the name, the devices and the pages' menu. ≥sm: the tabs in the middle. */}
          <div className="w-full flex sm:grid sm:grid-cols-[1fr_auto_1fr] items-center min-w-0">
            <div className="flex items-center min-w-0">
              <button onClick={() => goTo("solve")} title="Speed Solve" className="flex items-center gap-2 rounded-xl px-1 sm:px-0 text-gray-300 hover:text-white">
                <span className="relative hidden sm:block shrink-0">
                  <AppLogo className="size-12" />
                  {season && <SeasonalHat season={season} />}
                </span>
                <Wordmark className="sm:hidden xl:block h-[min(1.9rem,8.5vw)] xl:h-10 w-auto" />
              </button>
            </div>
            <div className="hidden sm:block min-w-0 overflow-x-auto nav-scroll">
              <NavBar entries={nav} tab={tab} onSelect={goTo} />
            </div>
            <div className="ml-auto flex items-center justify-end gap-1.5 shrink-0">
              <PuzzleSwitch />
              <DeviceButtons />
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
              <span className="sm:hidden flex">
                <NavMenu entries={nav} tab={tab} onSelect={goTo} />
              </span>
            </div>
          </div>
          {season === "christmas" && <HeaderLights />}
        </header>
        {/* (The puzzle in the key: a page starts afresh on the other one.) */}
        <Suspense key={`${pageEpoch}:${puzzle}`} fallback={null}>
          {tab === "solve" && <SolvePage />}
          {tab === "training" && <TrainingPage request={drillRequest} />}
          {tab === "attack" && <AttackPage />}
          {tab === "trainer" && <TrainersPage request={trainerRequest} />}
          {tab === "bld" && (puzzle === "2x2" ? <PocketBldPage /> : <BldTrainerPage />)}
          {tab === "recognition" && (puzzle === "2x2" ? <PocketRecognitionPage /> : <RecognitionPage />)}
          {tab === "versus" && <VersusPage />}
          {tab === "analyze" && (puzzle === "2x2" ? <PocketAnalyzePage request={analyzeRequest} /> : <AnalyzePage request={analyzeRequest} />)}
          {tab === "stats" && (puzzle === "2x2" ? <PocketCaseStatsPage /> : <CaseStatsPage />)}
          {tab === "insights" && <InsightsPage />}
          {tab === "academy" && (puzzle === "2x2" ? <PocketAcademyPage /> : <AcademyPage />)}
          {tab === "debug" && <DebugPage />}
        </Suspense>

        {season && (
          <Suspense fallback={null}>
            <SeasonalLook season={season} />
          </Suspense>
        )}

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

        {updateAvailable && <UpdateNotice />}
        {!updateAvailable && dataUpdateAvailable && !dataNoticeDismissed && (
          <AlgorithmDataUpdateNotice onClose={() => setDataNoticeDismissed(true)} />
        )}
      </div>
      </CubeLookProvider>
      </TimerDeviceProvider>
  );
}
