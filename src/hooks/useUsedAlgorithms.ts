import { useEffect, useState } from "react";
import { isAlgorithmSet } from "../logic/algorithmTurns";
import type { StageCase } from "../logic/solveCases";
import type { UsedAlgorithm } from "../logic/usedAlgorithm";
import { usedAlgorithms, usedInStage } from "../services/usedAlgorithms";

const NONE: ReadonlyMap<string, UsedAlgorithm> = new Map();

/**
 * Per case of a list: the algorithm you really use where it isn't the default
 * (services/usedAlgorithms); again when `revision` changes. Worked out after
 * the page is drawn (it replays your solves the first time).
 */
export function useUsedAlgorithms(set: string | null, subgroup: string | null | undefined, revision: unknown, only?: string): ReadonlyMap<string, UsedAlgorithm> {
  const id = `${set}/${subgroup ?? ""}/${only ?? ""}`;
  const [found, setFound] = useState<{ id: string; used: ReadonlyMap<string, UsedAlgorithm> }>({ id: "", used: NONE });
  useEffect(() => {
    if (!set || !isAlgorithmSet(set)) return;
    const timer = setTimeout(() => setFound({ id, used: usedAlgorithms({ set, subgroup }, only) }), 50);
    return () => clearTimeout(timer);
  }, [id, set, subgroup, revision, only]);
  return found.id === id ? found.used : NONE;
}

/** The same for one stage of a solve: only if it was done with that algorithm. */
export function useStageUsedAlgorithm(stageCase: StageCase, revision: unknown): ReturnType<typeof usedInStage> {
  const [found, setFound] = useState<{ stageCase: StageCase; used: ReturnType<typeof usedInStage> } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setFound({ stageCase, used: usedInStage(stageCase) }), 50);
    return () => clearTimeout(timer);
  }, [stageCase, revision]);
  return found?.stageCase === stageCase ? found.used : null;
}
