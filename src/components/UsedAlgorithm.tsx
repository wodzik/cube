/**
 * The algorithm you really use for a case, offered as its default, and the
 * other ways an algorithm is written (the same turns).
 */

import { useState } from "react";
import { ChevronDown, Repeat } from "lucide-react";
import { SLOT_NAME } from "../logic/f2lUsed";
import type { UsedAlgorithm } from "../logic/usedAlgorithm";
import { type UsedIn, acceptUsed, keepMine } from "../services/usedAlgorithms";
import type { AlgorithmVariant } from "../types/algorithm";

const times = (used: UsedAlgorithm) => (used.count === used.of ? `the last ${used.of} times` : `${used.count} of the last ${used.of} times`);

const usedTitle = (used: UsedAlgorithm) =>
  used.mirrorOf
    ? `${used.variant.alg} mirrors what you do in ${SLOT_NAME[used.mirrorOf.slot]} (${used.mirrorOf.caseName}). Open the case to choose`
    : `You did ${used.variant.alg} ${times(used)}, not the default. Open the case to choose`;

export function UsedAlgorithmOffer({ list, caseName, used, onAnswer }: { list: UsedIn; caseName: string; used: UsedAlgorithm; onAnswer: (changed: boolean) => void }) {
  const answer = (act: typeof acceptUsed) => (e: React.MouseEvent) => {
    e.stopPropagation();
    act(list, caseName, used);
    onAnswer(act === acceptUsed);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-2.5 py-2 rounded-lg bg-sky-500/10 text-xs text-gray-200" onClick={(e) => e.stopPropagation()}>
      <Repeat size={13} className="shrink-0 text-sky-300" />
      <p className="flex-1 basis-48 min-w-0">
        {used.mirrorOf ? (
          <>
            Mirror of what you do in {SLOT_NAME[used.mirrorOf.slot]} ({used.mirrorOf.caseName}): <span className="font-mono text-white break-words">{used.variant.alg}</span>
          </>
        ) : (
          <>
            You did <span className="font-mono text-white break-words">{used.variant.alg}</span> {times(used)}, not your default{list.subgroup ? ` in ${list.subgroup.replace("-", " ")}` : ""}.
          </>
        )}
      </p>
      <div className="flex items-center gap-2 shrink-0">
        <button onClick={answer(acceptUsed)} className="btn-secondary text-[11px] py-1" title={`Make it the default algorithm of ${caseName}`}>
          Set as default
        </button>
        <button onClick={answer(keepMine)} className="text-[11px] font-semibold text-gray-400 hover:text-white transition-colors px-1 py-1" title="Don't offer this algorithm for this case again">
          Keep mine
        </button>
      </div>
    </div>
  );
}

/** On a case whose used algorithm isn't its default: opens the case to choose. */
export function UsedAlgorithmBadge({ used, onOpen, className = "" }: { used: UsedAlgorithm; onOpen: () => void; className?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      title={usedTitle(used)}
      aria-label={usedTitle(used)}
      className={`icon-hit shrink-0 rounded text-sky-300 hover:text-sky-200 transition-colors ${className}`}
    >
      <Repeat size={12} />
    </button>
  );
}

/** "Also written as (n)": the same turns in other notation; a click makes one the default. */
export function AlsoWrittenAs({ variants, onPick, className = "" }: { variants: readonly AlgorithmVariant[]; onPick: (variant: AlgorithmVariant) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!variants.length) return null;
  return (
    <div className={className}>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-200 transition-colors" title="The same turns, written or held differently">
        Also written as ({variants.length}) <ChevronDown size={11} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <ul className="mt-1 flex flex-col items-start gap-0.5 max-h-40 overflow-y-auto">
          {variants.map((v) => (
            <li key={v.id}>
              <button onClick={() => onPick(v)} className="text-left text-[11px] font-mono text-gray-300 hover:text-white rounded px-1.5 py-0.5 -mx-1.5 hover:bg-white/[0.06] transition-colors" title="Make this way of writing it the default">
                {v.alg}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
