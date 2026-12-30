/**
 * Stats on a 2x2: the cases that came up in your solves' steps (GLOSSARY:
 * Step of a 2x2 solve) — Ortega OLL and PBL, CLL, EG-1, EG-2 — with how each
 * went, and the first side. Told from the solves' own moves, so only solves
 * made with a smart cube count.
 */

import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { PageBar } from "../components/PageBar";
import { PocketCasePicture } from "../components/PocketSolveSteps";
import { Pills } from "../components/Tabs";
import { isShortLayerSet } from "../logic/pocketSets";
import { POCKET_STEP_SETS, type PocketCaseStats, type PocketStepSet, collectPocketCaseStats } from "../logic/pocketSolveSteps";
import { formatRelativeTime } from "../logic/statistics";
import { openDrill } from "../services/drillNav";
import { getSolves } from "../services/solveStore";
import { openTab } from "../services/tabNav";

const sec = (ms: number) => (ms / 1000).toFixed(2);

type SortId = "count" | "mean" | "recog" | "name";
const SORTS: { id: SortId; label: string }[] = [
  { id: "count", label: "Most seen" },
  { id: "mean", label: "Slowest" },
  { id: "recog", label: "Slowest to recognise" },
  { id: "name", label: "By name" },
];
const ORDER: Record<SortId, (a: PocketCaseStats, b: PocketCaseStats) => number> = {
  count: (a, b) => b.count - a.count || b.meanMs - a.meanMs,
  mean: (a, b) => b.meanMs - a.meanMs,
  recog: (a, b) => b.meanRecognitionMs - a.meanRecognitionMs,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
};

export default function PocketCaseStatsPage() {
  const stats = useMemo(() => collectPocketCaseStats(getSolves()), []);
  const counts = useMemo(() => {
    const out = Object.fromEntries(POCKET_STEP_SETS.map((s) => [s.id, 0])) as Record<PocketStepSet, number>;
    for (const c of stats.cases.values()) out[c.set] += c.count;
    return out;
  }, [stats]);
  // The set with the most to show first.
  const [set, setSet] = useState<PocketStepSet>(() => POCKET_STEP_SETS.reduce((best, s) => (counts[s.id] > counts[best] ? s.id : best), POCKET_STEP_SETS[0].id as PocketStepSet));
  const [sortBy, setSortBy] = useState<SortId>("count");
  const rows = useMemo(() => [...stats.cases.values()].filter((c) => c.set === set).sort(ORDER[sortBy]), [stats, set, sortBy]);
  const { side } = stats;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <PageBar title="Stats" />
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {stats.solves === 0 ? (
            <div className="rounded-xl bg-white/[0.03] px-5 py-10 text-center">
              <BarChart3 size={28} className="mx-auto text-gray-500" />
              <p className="mt-3 text-sm text-gray-300">No 2x2 solves with their moves yet.</p>
              <p className="mt-1 text-xs text-gray-500">The steps and cases of a solve are told from its moves: they come from a smart 2x2.</p>
              <button onClick={() => openTab("solve")} className="btn-secondary mt-4">
                Go to Solve
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-gray-500">
                {stats.solves} {stats.solves === 1 ? "solve" : "solves"} with moves
              </p>
              {side.count > 0 && (
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white/[0.03] px-4 py-3">
                  <div>
                    <dt className="text-xs text-gray-400">First side, average</dt>
                    <dd className="mt-0.5 text-lg font-mono tabular-nums text-gray-100">{sec(side.meanMs)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-400">Its moves</dt>
                    <dd className="mt-0.5 text-lg font-mono tabular-nums text-gray-100">{side.meanMoves.toFixed(1)}</dd>
                  </div>
                  <div title="Turns over the fewest there were from the scramble, on average">
                    <dt className="text-xs text-gray-400">Over the fewest</dt>
                    <dd className="mt-0.5 text-lg font-mono tabular-nums text-gray-100">+{side.meanOver.toFixed(1)}</dd>
                  </div>
                  <div title="How often the first side was a whole layer (else a face, its sides not agreeing)">
                    <dt className="text-xs text-gray-400">A whole layer</dt>
                    <dd className="mt-0.5 text-lg font-mono tabular-nums text-gray-100">{side.whole > 0 ? `${Math.round((side.layers / side.whole) * 100)}%` : "—"}</dd>
                  </div>
                </dl>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Pills<PocketStepSet> label="Set" items={POCKET_STEP_SETS.filter((s) => !isShortLayerSet(s.id) || counts[s.id] > 0).map((s) => ({ id: s.id, label: `${s.label}${counts[s.id] ? ` · ${counts[s.id]}` : ""}` }))} value={set} onChange={setSet} />
                <label className="ml-auto flex items-center gap-2 text-xs text-gray-400">
                  Sort
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortId)} className="rounded-lg bg-white/[0.04] border border-white/[0.08] px-2 py-1 text-gray-200">
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {rows.length === 0 ? (
                <p className="rounded-xl bg-white/[0.03] px-5 py-8 text-center text-sm text-gray-400">None of this set's cases came up in your solves yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500">
                        <th className="py-1 pr-3 font-medium">Case</th>
                        <th className="py-1 pr-3 font-medium text-right">Seen</th>
                        <th className="py-1 pr-3 font-medium text-right" title="Recognition + turning, average">
                          Average
                        </th>
                        <th className="py-1 pr-3 font-medium text-right">Best</th>
                        <th className="py-1 pr-3 font-medium text-right" title="Average pause before the first turn">
                          Recog.
                        </th>
                        <th className="py-1 pr-3 font-medium text-right hidden sm:table-cell" title="Your turns on average, and the turns of its algorithm (turns of the top before and after aside)">
                          Moves
                        </th>
                        <th className="py-1 font-medium text-right hidden sm:table-cell">Last</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {rows.map((c) => (
                        <tr key={c.name} className="text-gray-200">
                          <td className="py-1.5 pr-3">
                            <button onClick={() => openDrill({ group: c.set, caseName: c.name })} title="Open the case in Algorithms" className="flex items-center gap-3 text-left hover:text-white">
                              <PocketCasePicture set={c.set} name={c.name} />
                              <span className="font-semibold">{c.name}</span>
                            </button>
                          </td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{c.count}×</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums font-semibold text-white">{sec(c.meanMs)}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{sec(c.bestMs)}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{sec(c.meanRecognitionMs)}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums hidden sm:table-cell">
                            {c.meanMoves.toFixed(1)} <span className="text-gray-500">/ {c.length}</span>
                          </td>
                          <td className="py-1.5 text-right text-xs text-gray-400 hidden sm:table-cell">{c.lastAt ? formatRelativeTime(c.lastAt) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
