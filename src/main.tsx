import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import App from "./App";
import { prepareScrambles } from "./services/scrambleQueue";
import { healStageBoundaries } from "./services/stageHeal";
import { countEarlierSolves } from "./services/toLearnSolves";
import { loadCostWeights } from "./hooks/useCostWeights";
import { migrateAlgorithmStorage } from "./services/algGroupRegistry";
import { initSolveStore } from "./services/solveStore";

// Built-in algorithm sets became read-only (stable ids): move stored progress over, once, before anything reads it.
migrateAlgorithmStorage();

// The user's own cost weights, before any cost is shown.
loadCostWeights();

// Start the solver worker right away (its tables take a moment) and keep a scramble ready.
prepareScrambles();
// Older solves' CFOP / LBL stages with the current detection — once, in the background.
// Then To learn: the detours of the solves from before it was built — once too.
setTimeout(
  () =>
    void healStageBoundaries()
      .catch(() => undefined)
      // (Not handed the heal's count: its own argument is a time.)
      .then(() => countEarlierSolves())
      .catch(() => undefined),
  4000,
);

// Solves from IndexedDB into memory (moved there from localStorage the first time) before anything reads them — ADR 8.
// Moved, but IndexedDB won't open now: say so instead of running without them (or on the stale localStorage copy).
void initSolveStore().then((mode) =>
  createRoot(document.getElementById("app")!).render(
    <StrictMode>{mode === "unavailable" ? <SolvesUnavailable /> : <App />}</StrictMode>
  )
);

function SolvesUnavailable() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-black text-gray-200 p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-lg font-semibold">Your solves couldn't be loaded</h1>
        <p className="text-sm text-gray-400">
          The browser's storage (IndexedDB) didn't open. Nothing was changed. Close other tabs of this app and reload; if it keeps happening, restart the browser.
        </p>
        <button className="btn-secondary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    </div>
  );
}
