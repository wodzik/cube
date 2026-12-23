import { useEffect, useState } from "react";
import { isLastLayerSet } from "../logic/algorithmTurns";
import type { UsedAlgorithm } from "../logic/usedAlgorithm";
import { usedAlgorithms } from "../services/usedAlgorithms";

const NONE: ReadonlyMap<string, UsedAlgorithm> = new Map();

/**
 * Per case of a set: the algorithm you really use where it isn't the default
 * (services/usedAlgorithms); again when `revision` changes. Worked out after
 * the page is drawn (it replays your solves the first time).
 */
export function useUsedAlgorithms(set: string | null, revision: unknown, only?: string): ReadonlyMap<string, UsedAlgorithm> {
  const [found, setFound] = useState<{ set: string | null; used: ReadonlyMap<string, UsedAlgorithm> }>({ set: null, used: NONE });
  useEffect(() => {
    if (!set || !isLastLayerSet(set)) return;
    const timer = setTimeout(() => setFound({ set, used: usedAlgorithms(set, only) }), 50);
    return () => clearTimeout(timer);
  }, [set, revision, only]);
  return found.set === set ? found.used : NONE;
}
