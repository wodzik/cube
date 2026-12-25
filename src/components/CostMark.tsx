import { formatCost } from "../logic/algCost";

/** An algorithm's execution cost, beside its name. */
export function CostMark({ cost }: { cost: number }) {
  return (
    <span className="shrink-0 text-[10px] font-mono tabular-nums text-gray-500" title="Execution cost: how awkward it is to turn as written (fingering, regrips, rotations). Lower is easier. Settings → Algorithms sets the hand.">
      cost <span className="text-gray-300">{formatCost(cost)}</span>
    </span>
  );
}
