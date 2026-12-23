/** While `open`, the phone's Back calls `onBack` instead of leaving the page (services/backStack). */

import { useEffect, useRef } from "react";
import { backLayer } from "../services/backStack";

export function useBackLayer(open: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  useEffect(() => {
    if (!open) return;
    return backLayer(() => onBackRef.current());
  }, [open]);
}
