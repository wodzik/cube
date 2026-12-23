/**
 * The GAN Smart Timer (BT) — one connection for the whole app, like the smart
 * cube's (useSmartCube): it's connected from the header, on any page, and
 * stays across pages. Only a page that times by it listens (useTimerDevice —
 * Solve): the timer's RUNNING / STOPPED become signalStart / signalStop.
 *
 * ADAPTER PATTERN — no business logic. Inactive unless timer-device is
 * configured as the start or stop method.
 *
 * The physical timer's own firmware already implements the "hold both hands
 * down for a grace delay, then lift to start" mechanic (see GanTimerState:
 * HANDS_ON -> GET_SET -> RUNNING, or HANDS_ON -> HANDS_OFF if lifted too
 * early) — unlike spacebar, there is no JS-side minimum-hold logic to add
 * here, the hardware enforces it. pressState just mirrors those intermediate
 * states for UI feedback, using the same "idle" | "holding" | "armed"
 * vocabulary as useSpacebar so SolvePage can show one unified indicator
 * regardless of which input method is active.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { connectGanTimer, GanTimerState, type GanTimerConnection } from "@wodzik/cubecore/bluetooth";
import { useSession } from "../state/sessionContext";
import type { DeviceConnection } from "../types/hardware";
import { INITIAL_DEVICE_CONNECTION } from "../types/hardware";

export type TimerPressState = "idle" | "holding" | "armed";

type TimerListener = (state: GanTimerState) => void;

interface TimerConnection extends DeviceConnection {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  addListener: (fn: TimerListener) => () => void;
}

const TimerContext = createContext<TimerConnection | null>(null);

/** Mount once at the app root, above any tab switching. */
export function TimerDeviceProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<DeviceConnection>(INITIAL_DEVICE_CONNECTION);
  const listeners = useRef(new Set<TimerListener>());
  const connRef = useRef<GanTimerConnection | null>(null);
  const subRef = useRef<{ unsubscribe: () => void } | null>(null);

  const addListener = useCallback((fn: TimerListener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const drop = useCallback(() => {
    subRef.current?.unsubscribe();
    subRef.current = null;
    connRef.current = null;
    setConnection(INITIAL_DEVICE_CONNECTION);
    for (const fn of listeners.current) fn(GanTimerState.DISCONNECT);
  }, []);

  const disconnect = useCallback(async () => {
    const conn = connRef.current;
    drop();
    conn?.disconnect();
  }, [drop]);

  const connect = useCallback(async () => {
    try {
      const conn = await connectGanTimer();
      connRef.current = conn;
      setConnection({ connected: true, deviceName: "GAN Timer", protocolId: "gan-timer", battery: null });
      subRef.current = conn.events$.subscribe((event) => {
        if (event.state === GanTimerState.DISCONNECT) drop();
        else for (const fn of listeners.current) fn(event.state);
      });
    } catch (err) {
      // Mostly the browser's device list closed without a choice.
      console.warn("Timer not connected:", err);
    }
  }, [drop]);

  useEffect(
    () => () => {
      subRef.current?.unsubscribe();
      connRef.current?.disconnect();
    },
    []
  );

  const value = useMemo(() => ({ ...connection, connect, disconnect, addListener }), [connection, connect, disconnect, addListener]);
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

/** The timer's connection (the header's button). */
export function useTimerConnection(): TimerConnection {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error("useTimerConnection must be used within a TimerDeviceProvider (mount it in App.tsx)");
  return ctx;
}

/** This page's session starts and stops by the timer; returns how it's pressed now. */
export function useTimerDevice(): { pressState: TimerPressState } {
  const { addListener } = useTimerConnection();
  const session = useSession();
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [pressState, setPressState] = useState<TimerPressState>("idle");

  useEffect(
    () =>
      addListener((timerState) => {
        const { state, signalStart, signalStop } = sessionRef.current;
        switch (timerState) {
          case GanTimerState.HANDS_ON:
            setPressState("holding");
            break;
          case GanTimerState.GET_SET:
            setPressState("armed");
            break;
          case GanTimerState.RUNNING:
            setPressState("idle");
            if (state.config.startMethod.includes("timer-device")) signalStart("timer-device");
            break;
          case GanTimerState.STOPPED:
            if (state.config.stopMethod.includes("timer-device")) signalStop("timer-device");
            break;
          case GanTimerState.HANDS_OFF:
          case GanTimerState.IDLE:
          case GanTimerState.DISCONNECT:
            setPressState("idle");
            break;
        }
      }),
    [addListener]
  );

  return { pressState };
}
