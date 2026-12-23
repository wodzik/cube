/**
 * PairSolutions — an F2L case's ways through, one above the other: all pairs
 * at once (shortest first), pair by pair with your algorithms, and the fewest
 * turns of any face where that's shorter still.
 */

import type { ReactNode } from "react";
import type { F2LSolutions } from "../logic/pairSolutions";

const moves = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;

function Way({ title, length, children }: { title: string; length: number; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-white/[0.04] px-3 py-2 text-left">
      <p className="flex items-baseline justify-between gap-4 text-[11px] text-gray-400">
        <span className="font-semibold">{title}</span>
        <span className="font-mono tabular-nums shrink-0">{moves(length)}</span>
      </p>
      {children}
    </div>
  );
}

const Alg = ({ children }: { children: string }) => <p className="text-sm font-mono font-semibold text-amber-200 break-words">{children}</p>;

export function PairSolutions({ solutions }: { solutions: F2LSolutions }) {
  const { together, pairByPair, fewest, pairs } = solutions;
  return (
    <div className="flex flex-col gap-1.5 w-full max-w-md">
      {together.map((s) => (
        <Way key={s.alg} title={pairs === 1 ? (s.rul ? "Only R, U, L" : "With R, U, L and F") : `${pairs === 2 ? "Both" : "All"} pairs at once${s.rul ? " · only R, U, L" : ""}`} length={s.length}>
          <Alg>{s.alg}</Alg>
        </Way>
      ))}
      {fewest && (
        <Way title="Fewest moves, any face" length={fewest.length}>
          <Alg>{fewest.alg}</Alg>
        </Way>
      )}
      {pairByPair && pairByPair.steps.length > 0 && (
        <Way title={pairByPair.steps.length > 1 ? "Pair by pair, your algorithms" : "Your algorithm"} length={pairByPair.length}>
          {pairByPair.steps.map((s) => (
            <div key={s.slot ?? "back"} className="mt-0.5">
              <p className="text-[11px] text-gray-500">
                {s.slot ? `${s.slot} · ${s.name ?? "no standard case"}` : "Back to the cross first"}
              </p>
              <Alg>{s.alg}</Alg>
            </div>
          ))}
        </Way>
      )}
    </div>
  );
}
