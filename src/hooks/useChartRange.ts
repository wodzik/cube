/** How many of the last solves the stats charts draw — one choice for every chart, kept in this browser. */

import { useCallback, useEffect, useState } from "react";
import { CHART_RANGES, type ChartRange } from "../logic/chartSeries";

const KEY = "nact_chart_range";
const EVENT = "nact-chart-range";

const read = (): ChartRange => {
  try {
    const kept = localStorage.getItem(KEY);
    return CHART_RANGES.find((r) => String(r) === kept) ?? 100;
  } catch {
    return 100;
  }
};

export function useChartRange(): [ChartRange, (range: ChartRange) => void] {
  const [range, setRange] = useState(read);
  useEffect(() => {
    const sync = (e: Event) => setRange((e as CustomEvent<ChartRange>).detail);
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const choose = useCallback((next: ChartRange) => {
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // not kept
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  }, []);
  return [range, choose];
}
