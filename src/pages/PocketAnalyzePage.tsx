/**
 * Analyze on a 2x2 — a scramble the ways a solver could go, by Ortega, CLL,
 * EG, TCLL and LS (logic/pocketAnalysis): every first side there is in each of the
 * six colours (up to two turns longer than the colour's shortest), then the
 * cases your sets have for what it leaves, by the algorithm of yours that
 * is shortest there. Each method's lines are listed shortest first, with
 * what they cost to turn beside; one is shown with its steps and plays on
 * the cube; the colours narrow the list to a first side. The fewest turns
 * there are (cubecore's solver) stand beside them. Opened from a solve, the
 * scramble comes filled in and your solve is shown too.
 */

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { type Face, type Move, applyMoves, formatAlg, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { pocketScramble, solvePocket } from "@wodzik/cubecore/solve";
import { CubeVisualisation } from "../components/CubeVisualisation";
import { PageBar } from "../components/PageBar";
import { PocketCasePicture } from "../components/PocketSolveSteps";
import { useCostWeights } from "../hooks/useCostWeights";
import { useTurningHand } from "../hooks/useTurningHand";
import { algCost, formatCost } from "../logic/algCost";
import { POCKET_METHODS, POCKET_METHOD_LABEL, type PocketLine, type PocketMethod, pocketLines, pocketRowText } from "../logic/pocketAnalysis";
import { pocketSetLabel } from "../logic/pocketSolveSteps";
import { formatTimeMs } from "../logic/statistics";
import type { AnalyzeRequest } from "../services/analyzeNav";
import { openDrill } from "../services/drillNav";
import { getSolves } from "../services/solveStore";
import { openTab } from "../services/tabNav";

const COLOUR: Record<Face, [string, string]> = {
  U: ["White", "#f4f4f5"],
  D: ["Yellow", "#facc15"],
  F: ["Green", "#22c55e"],
  B: ["Blue", "#3b82f6"],
  R: ["Red", "#ef4444"],
  L: ["Orange", "#f97316"],
};

const METHOD_HINT: Record<PocketMethod, string> = {
  ortega: "A face, the top one colour (OLL), the corners home (PBL)",
  cll: "A layer, the rest in one algorithm",
  eg: "A face, the rest in one algorithm (CLL, EG-1 or EG-2; LEG-1's for an EG-1 case where it is shorter, or as short and your default)",
  tcll: "A layer with one corner twisted in its place, the rest in one algorithm (TCLL+ or TCLL−)",
  ls: "A layer with one corner out of its place, the rest in one algorithm (LS-1 to LS-9)",
};

interface Analysed {
  scramble: string;
  lines: Record<PocketMethod, PocketLine[]>;
  optimal: Move[];
}

const turnsOf = (moves: readonly Move[]) => moves.filter((m) => !"xyz".includes(m.family)).length;
/** How many lines are listed at first, and how many more each time more are asked for. */
const LISTED = 10;
const NONE: Record<PocketMethod, number | null> = { ortega: null, cll: null, eg: null, tcll: null, ls: null };
/** "turns", or "turn" of one. */
const turnsWord = (n: number) => (n === 1 ? "turn" : "turns");

export default function PocketAnalyzePage({ request }: { request?: AnalyzeRequest | null }) {
  const [scramble, setScramble] = useState(request?.scramble ?? "");
  const [draft, setDraft] = useState(request?.scramble ?? "");
  const [solve, setSolve] = useState(request?.solve ?? null);
  const hasSolves = useMemo(() => getSolves().some((s) => s.puzzle === "2x2"), []);
  const [method, setMethod] = useState<PocketMethod>("ortega");
  // The line shown, by its place among the method's lines (null: the first listed); the colour the list is narrowed to; how many are listed.
  const [picked, setPicked] = useState<Record<PocketMethod, number | null>>(NONE);
  const [only, setOnly] = useState<Face | null>(null);
  const [listed, setListed] = useState(LISTED);
  const hand = useTurningHand();
  useCostWeights(); // costs anew when the weights change
  const [got, setGot] = useState<Analysed | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A new request (Analyze from a solve) fills the scramble in.
  useEffect(() => {
    if (!request) return;
    setScramble(request.scramble);
    setDraft(request.scramble);
    setSolve(request.solve ?? null);
  }, [request]);

  const text = scramble.trim();
  // Worked out after a paint (the first time builds cubecore's tables: a second or so), and only the latest asked.
  useEffect(() => {
    setError(null);
    setPicked(NONE);
    setOnly(null);
    setListed(LISTED);
    if (!text) {
      setGot(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      if (!current) return;
      try {
        parseAlg(text);
        const start = applyMoves(solvedState(), text);
        const lines = Object.fromEntries(POCKET_METHODS.map((m) => [m, pocketLines(text, m)])) as Analysed["lines"];
        setGot({ scramble: text, lines, optimal: solvePocket(start) });
      } catch {
        setGot(null);
        setError("Not a scramble — check the notation.");
      }
    }, 30);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const fresh = got?.scramble === text ? got : null;
  const busy = !!text && !fresh && !error;
  const lines = fresh?.lines[method] ?? [];
  // Each colour's shortest line, to narrow the list by (a colour with no line in this method narrows nothing).
  const colours = (Object.keys(COLOUR) as Face[]).map((face) => ({ face, best: lines.find((l) => l.faces.includes(face))?.length })).filter((c) => c.best !== undefined);
  const narrowed = only !== null && colours.some((c) => c.face === only) ? only : null;
  const within = lines.map((l, i) => ({ l, i })).filter((x) => !narrowed || x.l.faces.includes(narrowed));
  const at = picked[method] !== null && lines[picked[method]!] && (!narrowed || lines[picked[method]!]!.faces.includes(narrowed)) ? picked[method]! : (within[0]?.i ?? -1);
  const line = lines[at];
  const playAlg = line ? line.rows.map((r) => formatAlg(r.moves)).filter(Boolean).join(" ") : "";
  const costOf = (l: PocketLine) => algCost(formatAlg(l.rows.flatMap((r) => r.moves)), "whole", hand);
  /** The colour a line is shown in: the one the list is narrowed to, where it is of that one too. */
  const shownIn = (l: PocketLine): Face => (narrowed && l.faces.includes(narrowed) ? narrowed : l.face);

  return (
    <>
      <PageBar title="Analyze a scramble" />
      <main className="w-full min-w-0 px-4 sm:px-6 py-4 flex flex-col gap-4">
        <form
          className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            setScramble(draft);
            setSolve(null);
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Paste a 2x2 scramble, e.g. R U2 F' R2 U' F…"
            aria-label="Scramble"
            spellCheck={false}
            className="w-full sm:w-auto sm:flex-1 min-w-0 bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2 font-mono text-sm text-white outline-none focus-visible:border-[var(--accent)]"
          />
          <button type="submit" className="btn-secondary text-xs shrink-0">
            <Sparkles size={13} /> Analyze
          </button>
          <button
            type="button"
            onClick={() => {
              const s = formatAlg(pocketScramble().moves);
              setDraft(s);
              setScramble(s);
              setSolve(null);
            }}
            className="btn-secondary text-xs shrink-0"
            title="A random scramble"
          >
            <RefreshCw size={13} /> Random
          </button>
        </form>
        {error && <p className="text-xs text-red-400">{error}</p>}

        {error ? null : !text ? (
          <div className="text-sm text-gray-500 py-10 text-center flex flex-col items-center gap-2">
            <p>Paste a scramble (or take a random one) — or open a solve's analysis and press Analyze.</p>
            <button onClick={() => openTab("solve")} className="min-h-6 px-1 text-xs font-semibold text-[var(--accent-bright)] hover:underline">
              {hasSolves ? "Your solves are on the Solve tab →" : "No solves yet — make one on the Solve tab →"}
            </button>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start min-w-0">
            <div className="flex flex-col gap-4 min-w-0">
              {solve && (
                <div className="panel p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Your solve</p>
                    <p className="text-sm font-mono tabular-nums text-white">
                      {solve.timeMs !== undefined && `${formatTimeMs(solve.timeMs)} · `}
                      {solve.moveCount ?? solve.moves.length} moves
                    </p>
                  </div>
                  <p className="mt-2 text-xs font-mono text-gray-400 break-all">{solve.moves.join(" ")}</p>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1 bg-white/[0.04] rounded-xl p-1 w-fit max-w-full overflow-x-auto" role="tablist">
                  {POCKET_METHODS.map((m) => (
                    <button
                      key={m}
                      role="tab"
                      aria-selected={method === m}
                      onClick={() => setMethod(m)}
                      className={`shrink-0 flex items-baseline gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 rounded-lg text-sm font-bold transition-colors ${method === m ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
                    >
                      {POCKET_METHOD_LABEL[m]}
                      <span className="text-xs font-mono tabular-nums font-normal text-gray-500">{fresh?.lines[m][0]?.length ?? ""}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-500">{METHOD_HINT[method]}</p>
              </div>

              <div className="panel p-4">
                {busy && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-500">
                    <RefreshCw size={12} className="animate-spin" /> Analyzing… (the first time builds its tables)
                  </p>
                )}
                {fresh && !line && <p className="text-xs text-gray-500">No line: your sets have no case for what the first side leaves.</p>}
                {line && (
                  <>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-lg font-mono tabular-nums font-bold text-white">
                        {line.length} <span className="text-xs font-normal text-gray-500">{turnsWord(line.length)}</span>
                      </span>
                      <span className="text-xs text-gray-500">
                        first side{" "}
                        {line.faces.map((f, k) => (
                          <span key={f}>
                            {k > 0 && " and "}
                            <span style={{ color: COLOUR[f][1] }}>{COLOUR[f][0]}</span>
                          </span>
                        ))}
                      </span>
                      <span
                        className="text-xs text-gray-500"
                        title="What the line's steps cost to turn as they are written (fingering, regrips, turns of the cube; lower is easier — the 3x3's measure, not yet tuned for a 2x2)"
                      >
                        cost <span className="font-mono tabular-nums text-gray-300">{formatCost(costOf(line))}</span>
                      </span>
                    </div>
                    <div className="mt-3 flex flex-col divide-y divide-white/[0.04]">
                      {line.rows.map((r, i) => (
                        <div key={i} className="flex items-center gap-3 py-1.5">
                          <span className="w-16 sm:w-20 shrink-0 text-xs font-semibold text-gray-300">{r.label}</span>
                          <span className="flex-1 min-w-0">
                            <span className="block font-mono text-xs text-gray-200 break-words">{pocketRowText(r) || "—"}</span>
                            {r.detail && <span className="block text-[11px] text-gray-500 mt-0.5">{r.detail}</span>}
                            {r.joinsNext && <span className="block text-[11px] text-gray-500 mt-0.5">its last turn and the next step's first are of one face: one turn between them — or none, and then the turns behind them meet too</span>}
                            {r.case && (
                              <button
                                onClick={() => openDrill({ group: r.case!.set, caseName: r.case!.name })}
                                title="Open the case in Algorithms"
                                className="mt-0.5 block text-left text-[11px] text-gray-500 hover:text-gray-200 hover:underline underline-offset-2"
                              >
                                {pocketSetLabel(r.case.set)} · {r.case.name}
                                {r.other && <span className="text-amber-400/90"> · not your default algorithm</span>}
                              </button>
                            )}
                          </span>
                          {r.case && <PocketCasePicture set={r.case.set} name={r.case.name} className="size-9" />}
                          <span className="w-6 text-right text-[11px] font-mono tabular-nums text-gray-500 shrink-0">{turnsOf(r.moves)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {fresh && lines.length > 1 && (
                <div className="panel p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Lines</p>
                    <p className="text-[11px] text-gray-500">
                      {within.length} {narrowed ? `over ${COLOUR[narrowed][0].toLowerCase()}` : "in all"} · shortest first
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-2">
                    <span className="text-[9px] text-gray-600 uppercase tracking-wider mr-1">First side</span>
                    <button
                      onClick={() => {
                        setOnly(null);
                        setListed(LISTED);
                      }}
                      aria-pressed={narrowed === null}
                      className={`min-h-6 px-2 py-0.5 rounded-lg text-[11px] ${narrowed === null ? "bg-white/[0.08] text-white" : "text-gray-500 hover:text-gray-300"}`}
                    >
                      Any
                    </button>
                    {colours.map((c) => (
                      <button
                        key={c.face}
                        onClick={() => {
                          setOnly(c.face);
                          setListed(LISTED);
                        }}
                        aria-pressed={narrowed === c.face}
                        aria-label={`First side ${COLOUR[c.face][0]}: ${c.best} ${turnsWord(c.best ?? 0)} at the shortest`}
                        className={`flex items-center gap-1.5 min-h-6 px-2 py-0.5 rounded-lg text-[11px] font-mono tabular-nums ${narrowed === c.face ? "bg-white/[0.08] text-white" : "text-gray-500 hover:text-gray-300"}`}
                        title={`Only lines with the ${COLOUR[c.face][0].toLowerCase()} side first`}
                      >
                        <span className="size-2.5 rounded-sm" style={{ background: COLOUR[c.face][1] }} />
                        {c.best}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-col divide-y divide-white/[0.04]">
                    {within.slice(0, listed).map(({ l, i }) => (
                      <button
                        key={i}
                        onClick={() => setPicked((p) => ({ ...p, [method]: i }))}
                        aria-pressed={i === at}
                        className={`flex items-start gap-2 py-1.5 px-1 -mx-1 rounded-lg text-left ${i === at ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"}`}
                      >
                        <span className="mt-1 size-2.5 rounded-sm shrink-0" style={{ background: COLOUR[shownIn(l)][1] }} aria-hidden />
                        <span className="sr-only">
                          First side {l.faces.map((f) => COLOUR[f][0]).join(" and ")}, {l.length} {turnsWord(l.length)}{l.rows.some((r) => r.other) ? ", by an algorithm that is not your default" : ""}:
                        </span>
                        <span className="w-5 shrink-0 text-right text-xs font-mono tabular-nums font-bold text-white">{l.length}</span>
                        <span className="flex-1 min-w-0 font-mono text-[11px] text-gray-300 break-words">
                          {l.rows
                            .map(pocketRowText)
                            .filter(Boolean)
                            .map((t, k) => (
                              <span key={k} className={k % 2 ? "text-gray-400" : undefined}>
                                {k > 0 && " "}
                                {t}
                              </span>
                            ))}
                          {l.rows.some((r) => r.other) && (
                            <span className="text-amber-400/90" title="By an algorithm that is not the case's default one">
                              {" "}
                              *
                            </span>
                          )}
                        </span>
                        <span className="w-9 shrink-0 text-right text-[11px] font-mono tabular-nums text-gray-500" title="Cost to turn">
                          {formatCost(costOf(l))}
                        </span>
                      </button>
                    ))}
                  </div>
                  {within.length > listed && (
                    <button onClick={() => setListed((n) => n + 2 * LISTED)} className="mt-2 min-h-6 px-1 text-xs font-semibold text-[var(--accent-bright)] hover:underline">
                      Show more ({within.length - listed} left)
                    </button>
                  )}
                </div>
              )}

              {fresh && (
                <div className="panel p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Fewest turns there are</p>
                    <p className="text-sm font-mono tabular-nums text-white">{fresh.optimal.length}</p>
                  </div>
                  <p className="mt-2 text-xs font-mono text-gray-400 break-words">{formatAlg(fresh.optimal) || "—"}</p>
                </div>
              )}
            </div>

            <div className="lg:sticky lg:top-[calc(var(--header-h)+4.5rem)] flex flex-col items-center gap-2 min-w-0">
              <div className="w-full max-w-80 aspect-square">
                <CubeVisualisation key={`${text}|${playAlg}`} setupAlg={text} alg={playAlg} controlPanel="bottom-row" tempoScale={2} className="size-full" />
              </div>
              {line && (
                <p className="text-xs text-gray-400 text-center">
                  <span className="font-semibold text-gray-200">{POCKET_METHOD_LABEL[method]}</span> · {COLOUR[shownIn(line)][0]} · {line.length} {turnsWord(line.length)}
                </p>
              )}
              <p className="text-[11px] text-gray-600 font-mono text-center break-words px-2 max-w-full">{text}</p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
