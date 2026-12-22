/** The order a drill goes in, remembered per kind of drill: your selection (down the list at first) and the weak cases (random at first — a known order would give the next case away). */

import { useState } from "react";
import type { DrillOrder } from "../logic/drillOrder";

const KEY = "nact_drill_order";
type Orders = { selection: DrillOrder; weak: DrillOrder };
const DEFAULTS: Orders = { selection: "list", weak: "random" };

function read(): Orders {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Orders> | null;
    const valid = (o: unknown, fallback: DrillOrder): DrillOrder => (o === "list" || o === "random" ? o : fallback);
    return { selection: valid(v?.selection, DEFAULTS.selection), weak: valid(v?.weak, DEFAULTS.weak) };
  } catch {
    return DEFAULTS;
  }
}

export function useDrillOrder(): [Readonly<Orders>, (kind: keyof Orders, order: DrillOrder) => void] {
  const [orders, setOrders] = useState(read);
  const set = (kind: keyof Orders, order: DrillOrder) => {
    const next = { ...orders, [kind]: order };
    setOrders(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // not remembered
    }
  };
  return [orders, set];
}
