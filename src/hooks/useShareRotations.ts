/**
 * Rotations in share links (Settings → Smart cube, experimental): a shared
 * solve carries its cube rotations, so it opens as it was seen — at the
 * price of a longer link. Off unless turned on.
 */

import { useState } from "react";

const KEY = "nact_share_rotations";

export const readShareRotations = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
};

export function useShareRotations(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readShareRotations);
  return [
    on,
    (next) => {
      try {
        localStorage.setItem(KEY, String(next));
      } catch {
        // not kept
      }
      setOn(next);
    },
  ];
}
