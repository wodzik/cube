/**
 * One algorithm case: how it went in your solves, and every algorithm you
 * have for it in Algorithms (Practice) with its drill stats — ⚡ the fastest
 * single, 🏆 the best average (the most consistent) — and a Drill button
 * that opens Algorithms on that algorithm.
 */

import { useMemo, useState } from "react";
import { Dumbbell, Trophy, Zap } from "lucide-react";
import { OverlayModal } from "./OverlayModal";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";
import { getGroupMeta, resolveDisplayConfig, resolveStickeringProps } from "../services/algGroupRegistry";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { openDrill } from "../services/drillNav";
import { getSolves } from "../services/solveStore";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { SLOT_NAME } from "../logic/f2lUsed";
import { type CaseKind, CASE_KIND_LABEL, SLOT_SUBGROUP, caseLocation, caseTitle } from "../logic/solveCases";
import { type CaseRecognizeStats, type CaseSolveStats, caseKey, collectCaseStats, drillCase, fmtMs, fmtSec, recognizeStats, variantStats } from "../logic/caseStats";
import { getTrainerAttempts } from "../services/trainerStore";
import { formatRelativeTime } from "../logic/statistics";
import { alsoWrittenAs, isAlgorithmSet, writtenAs } from "../logic/algorithmTurns";
import { useUsedAlgorithms } from "../hooks/useUsedAlgorithms";
import { f2lPlaces, writeDefaultAs } from "../services/usedAlgorithms";
import { AlsoWrittenAs, UsedAlgorithmOffer } from "./UsedAlgorithm";
import { MY_ALGS, OTHER_ALGS, isMyAlg, splitMyAlgs } from "../logic/myAlgs";
import { triedAlgs } from "../services/triedAlgs";
import { ListHeading } from "./ListHeading";
import { CostMark } from "./CostMark";
import { algCost } from "../logic/algCost";
import { costRuleOf } from "../services/algCostRule";
import { useTurningHand } from "../hooks/useTurningHand";
import { useCostWeights } from "../hooks/useCostWeights";

interface CaseAlgorithmsModalProps {
  kind: CaseKind;
  name: string;
  /** F2L: the slot's folder (default the front-right one). */
  subgroup?: string;
  onClose: () => void;
  /** This case's stats from solves, if the caller has them (else computed from all solves). */
  solveStats?: CaseSolveStats | null;
  /** Its Recognize stats from the trainers, if the caller has them (else computed). */
  recognizeStats?: CaseRecognizeStats | null;
  /** Called before switching to Algorithms (e.g. to close the modal it was opened from). */
  onNavigate?: () => void;
  /** The offer was answered or a default chosen here (`changed`: there's another default now). */
  onDefaultChange?: (changed: boolean) => void;
  layerClassName?: string;
}

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex flex-col" title={title}>
      <span className="text-[10px] uppercase tracking-widest text-gray-500">{label}</span>
      <span className="text-sm font-mono tabular-nums text-gray-100">{value}</span>
    </div>
  );
}

export function CaseAlgorithmsModal({ kind, name, subgroup, onClose, solveStats, recognizeStats: recognizedIn, onNavigate, onDefaultChange, layerClassName }: CaseAlgorithmsModalProps) {
  const location = caseLocation(kind, subgroup);
  const hand = useTurningHand();
  useCostWeights(); // costs anew when the weights change
  const costRule = useMemo(() => costRuleOf(location.group), [location.group]);
  /** Bumped when a default is chosen here. */
  const [revision, setRevision] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kase = useMemo(() => drillCase(kind, name, subgroup), [kind, name, subgroup, revision]);
  const used = useUsedAlgorithms(kind, location.subgroup, revision, name).get(name);
  const chosen = (changed: boolean) => {
    setRevision((r) => r + 1);
    onDefaultChange?.(changed);
  };
  const stats = useMemo(() => (solveStats !== undefined ? solveStats : (collectCaseStats(getSolves()).cases.get(caseKey({ kind, name })) ?? null)), [kind, name, solveStats]);
  const variants = useMemo(() => (kase ? variantStats(kase) : null), [kase]);
  const recognized = useMemo(
    () => (recognizedIn !== undefined ? recognizedIn : (recognizeStats(getTrainerAttempts()).get(caseKey({ kind, name })) ?? null)),
    [kind, name, recognizedIn]
  );
  // Algorithms you've drilled (and the default one) first; the rest of the set on request.
  const [showAll, setShowAll] = useState(false);
  // How each algorithm went in your solves (by its place in the list; F2L: those done in this slot, as seen).
  const { by: inSolves, elsewhere } = useMemo(() => {
    const by = new Map<number | null, number[]>();
    const elsewhere = new Map<F2LSlot | null, number>();
    const placeOf = kind === "f2l" && kase ? f2lPlaces(name) : null;
    for (const s of stats?.seen ?? []) {
      let at: number | null | undefined;
      if (placeOf && kase) {
        if (!s.pair) continue;
        const { rotated, own, ...seen } = placeOf(s.pair);
        const here = [rotated, seen].find((p) => p?.slot && SLOT_SUBGROUP[p.slot] === location.subgroup);
        if (here) at = here.turns ? kase.algList.indexOf(writtenAs("f2l", kase, here.turns)[0]) : null;
        else if (own) at = null;
        else elsewhere.set(seen.slot, (elsewhere.get(seen.slot) ?? 0) + 1);
      } else at = s.variantIndex;
      if (at === undefined) continue;
      by.set(at, [...(by.get(at) ?? []), s.executionMs]);
    }
    return { by, elsewhere };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, kase, revision, location.subgroup]);
  const solveUse = (index: number | null) => {
    const xs = inSolves.get(index);
    return xs?.length ? { count: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length } : null;
  };
  const indexOf = (id: string) => kase?.algList.findIndex((v) => v.id === id) ?? -1;
  // One written like another in the list stands under it, unless you've drilled it as it is.
  const rows = useMemo(() => {
    if (!kase || !variants) return [];
    const under = new Set<string>();
    const all = variants.rows.map((r) => ({ ...r, folded: [] as string[], twins: isAlgorithmSet(kind) ? alsoWrittenAs(kind, kase, r.variant) : [] }));
    for (const r of [...all].sort((a, b) => Number(b.variant.isDefault) - Number(a.variant.isDefault) || b.count - a.count)) {
      if (under.has(r.variant.id)) continue;
      for (const t of r.twins)
        if (!t.isDefault && !t.times.length && !under.has(t.id)) {
          under.add(t.id);
          r.folded.push(t.id);
        }
    }
    return all.filter((r) => !under.has(r.variant.id));
  }, [kase, variants, kind]);
  const useOf = (r: (typeof rows)[number]) => solveUse(indexOf(r.variant.id)) ?? r.folded.map((id) => solveUse(indexOf(id))).find((u) => u) ?? null;
  const tried = useMemo(() => triedAlgs(location.group, name), [location.group, name]);
  // (Attempts in Time Attack count too; so does one an algorithm folded under this one has.)
  const mine = (r: (typeof rows)[number]) => !!kase && (useOf(r) !== null || [r.variant, ...r.folded.map((id) => kase.algList[indexOf(id)])].some((v) => isMyAlg(kase, v, tried)));
  const listed = rows.filter((r) => showAll || r.variant.isDefault || mine(r));
  const parts = splitMyAlgs(listed, mine, (r) => r.variant.isDefault);
  const ownWay = solveUse(null);
  const hidden = rows.length - listed.length;

  const groupMeta = getGroupMeta(location.group);
  const subgroupMeta = location.subgroup ? groupMeta?.subgroups?.find((s) => s.id === location.subgroup) : undefined;
  const display = resolveDisplayConfig(groupMeta, subgroupMeta?.displayConfig, kase?.displayConfigOverride);
  const pictureAlg = kase ? (getDefaultVariant(kase)?.alg ?? "").replace(/[()]/g, "").replace(/\s+/g, " ").trim() : "";

  const drill = (variantId?: string) => {
    onNavigate?.();
    onClose();
    openDrill({ group: location.group, subgroup: location.subgroup, caseName: name, variantId });
  };

  const algRow = (r: (typeof rows)[number]) => (
    <div key={r.variant.id} className="flex items-center gap-3 px-2.5 py-2 rounded-lg bg-white/[0.03]">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-300 truncate">{r.variant.name}</span>
          {r.variant.isDefault && <span className="text-[9px] uppercase tracking-wider text-gray-500">default</span>}
          {(() => {
            const cost = algCost(r.variant.alg, costRule, hand);
            return cost !== null ? <CostMark cost={cost} /> : null;
          })()}
          {variants?.fastest === r.variant.id && (
            <span title="Fastest single" className="text-amber-300">
              <Zap size={13} fill="currentColor" />
            </span>
          )}
          {variants?.mostConsistent === r.variant.id && (
            <span title="Best average (ao12, else ao5) — the most consistent" className="text-sky-300">
              <Trophy size={13} />
            </span>
          )}
        </div>
        <p className="text-[11px] font-mono text-gray-100 break-words">{r.variant.alg}</p>
        {(() => {
          const u = useOf(r);
          return u ? (
            <p className="text-[10px] text-emerald-300/80 mt-0.5" title={isAlgorithmSet(kind) ? "Recognised in your solves turn by turn (the AUF and slips aside)" : "Recognised in your solves by what the moves did (setups and slips aside)"}>
              in your solves: {u.count}× · execution {fmtMs(u.mean)} s
            </p>
          ) : null;
        })()}
        <AlsoWrittenAs
          className="mt-1"
          variants={r.twins}
          onPick={(v) => {
            writeDefaultAs(location.group, location.subgroup, name, v.id);
            chosen(true);
          }}
        />
      </div>
      <div className="shrink-0 grid grid-cols-5 gap-3 text-right text-[11px] font-mono tabular-nums">
        <Stat label="Tries" value={String(r.count)} />
        <Stat label="Best" value={fmtSec(r.best)} />
        <Stat label="Mean" value={fmtSec(r.mean)} />
        <Stat label="ao5" value={fmtSec(r.ao5)} />
        <Stat label="ao12" value={fmtSec(r.ao12)} />
      </div>
      <button onClick={() => drill(r.variant.id)} className="btn-secondary text-[11px] py-1 shrink-0" title="Drill this algorithm">
        <Dumbbell size={12} /> Drill
      </button>
    </div>
  );

  return (
    <OverlayModal
      onClose={onClose}
      layerClassName={layerClassName}
      className="w-[min(97vw,52rem)]"
      header={
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-white font-semibold text-base truncate">{caseTitle({ kind, name })}</h2>
          {kase?.category && <span className="text-xs text-gray-500 truncate">{kase.category}</span>}
        </div>
      }
    >
      <div className="flex flex-col sm:flex-row gap-5">
        <div className="sm:w-48 shrink-0 flex flex-col gap-3">
          {pictureAlg && (
            <div className="w-full aspect-square rounded-xl overflow-hidden bg-gray-950/50">
              <AlgCaseVisualisation
                alg={pictureAlg}
                setup={kase?.setup}
                visualization={display.cardVisualization}
                cameraLatitude={display.cameraLatitude}
                cameraLongitude={display.cameraLongitude}
                {...resolveStickeringProps(display.stickering)}
                className="size-full"
              />
            </div>
          )}
          {kase && (
            <button onClick={() => drill()} className="btn-primary text-xs w-full justify-center" title="Drill this case in Algorithms">
              <Dumbbell size={13} /> Drill this case
            </button>
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-5">
          <section>
            <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">In your solves</h3>
            {stats ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                <Stat label="Seen" value={`${stats.count}×`} />
                <Stat label="Average" value={`${fmtMs(stats.meanMs)}s`} title="Recognition + execution, average" />
                <Stat label="Best" value={`${fmtMs(stats.bestMs)}s`} />
                <Stat label="Moves" value={stats.meanMoves.toFixed(1)} title="Average moves" />
                <Stat label="Recognition" value={`${fmtMs(stats.meanRecognitionMs)}s`} title="Average pause before the first move" />
                <Stat label="Execution" value={`${fmtMs(stats.meanExecutionMs)}s`} title="Average time turning" />
                <Stat label="Last seen" value={formatRelativeTime(stats.lastAt)} />
              </div>
            ) : (
              <p className="text-xs text-gray-500">Not in your {kind === "cmll" ? "Roux" : "CFOP"} solves yet.</p>
            )}
          </section>

          {recognized && (
            <section>
              <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">In the trainer · Recognize</h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                <Stat label="Tries" value={String(recognized.count)} />
                <Stat label="Recognition" value={`${fmtMs(recognized.meanRecognitionMs)}s`} title="Average time from the case on the screen to your first turn" />
                <Stat label="Best recog." value={`${fmtMs(recognized.bestRecognitionMs)}s`} />
                <Stat label="Average" value={`${fmtMs(recognized.meanMs)}s`} title="Recognition + solving, average" />
              </div>
            </section>
          )}

          <section>
            <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">
              Algorithms <span className="normal-case tracking-normal text-gray-500">· Practice → Algorithms, {CASE_KIND_LABEL[kind]}</span>
            </h3>
            {!kase || !variants ? (
              <p className="text-xs text-gray-500">This case isn't in your Algorithms set.</p>
            ) : (
              <div className="flex flex-col gap-1">
                {used && isAlgorithmSet(kind) && <UsedAlgorithmOffer list={{ set: kind, subgroup: location.subgroup }} caseName={name} used={used} onAnswer={chosen} />}
                {parts ? (
                  <>
                    <ListHeading>{MY_ALGS}</ListHeading>
                    {parts.mine.map(algRow)}
                    <ListHeading line>{OTHER_ALGS}</ListHeading>
                    {parts.others.map(algRow)}
                  </>
                ) : (
                  listed.map(algRow)
                )}
                {(hidden > 0 || showAll) && rows.some((r) => !mine(r) && !r.variant.isDefault) && (
                  <button onClick={() => setShowAll((v) => !v)} className="text-[11px] text-gray-400 hover:text-gray-200 self-start px-2.5 py-1">
                    {showAll ? "Only my algs" : `Show all ${rows.length} algorithms (${hidden} not tried yet)`}
                  </button>
                )}
                {ownWay && (
                  <p className="text-[11px] text-gray-400 px-2.5" title="The moves did none of these algorithms — intuitive, or one you haven't added">
                    Your own way in solves: {ownWay.count}× · execution {fmtMs(ownWay.mean)} s
                  </p>
                )}
                {elsewhere.size > 0 && (
                  <p className="text-[11px] text-gray-400 px-2.5" title="The slot as you saw it. Without a gyroscope the same turns can be another slot's algorithm">
                    In solves, not in {location.subgroup?.replace("-", " ")}:{" "}
                    {[...elsewhere].map(([slot, count]) => `${slot ? SLOT_NAME[slot] : "slot not known"} ${count}×`).join(" · ")}
                  </p>
                )}
                <p className="text-[10px] text-gray-500 mt-1 flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <Zap size={11} className="text-amber-300" fill="currentColor" /> fastest single
                  </span>
                  <span className="flex items-center gap-1">
                    <Trophy size={11} className="text-sky-300" /> best average
                  </span>
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </OverlayModal>
  );
}
