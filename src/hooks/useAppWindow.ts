/**
 * The app in a window of its own: installed from the browser (a shortcut that
 * opens it without the browser's bars), or the page put on the whole screen.
 * Both are the browser's to offer — where it doesn't, there's nothing to show.
 */

import { useCallback, useEffect, useState } from "react";

/** Chrome's "this page can be installed" event (not in lib.dom). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser offers it once, early — often before any component is there to hear it.
let offered: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // (Not prevented: the browser's own offer stays, for screens that have no menu.)
    offered = e as InstallPromptEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    offered = null;
    tell();
  });
}

export interface AppWindow {
  /** Install the app (the browser asks); absent where it can't be, or is already. */
  install?: () => void;
  /** Put the page on the whole screen or back; absent where the browser has no such thing. */
  toggleFullScreen?: () => void;
  fullScreen: boolean;
}

export function useAppWindow(): AppWindow {
  const [, redraw] = useState(0);
  const [fullScreen, setFullScreen] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const again = () => redraw((n) => n + 1);
    listeners.add(again);
    const changed = () => setFullScreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      listeners.delete(again);
      document.removeEventListener("fullscreenchange", changed);
    };
  }, []);

  const install = useCallback(() => {
    const e = offered;
    if (!e) return;
    // One offer, one asking: the browser sends another if this one is turned down.
    offered = null;
    tell();
    void e.prompt().catch(() => {});
  }, []);
  const toggleFullScreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  }, []);

  return {
    install: offered ? install : undefined,
    toggleFullScreen: typeof document !== "undefined" && document.fullscreenEnabled ? toggleFullScreen : undefined,
    fullScreen,
  };
}
