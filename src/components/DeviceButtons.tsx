/**
 * The smart cube and the timer in the app's header, on every page: connect,
 * or — connected — its name, battery and Disconnect in a small window (a
 * tap by accident doesn't cut it off). Phones: just the icons.
 */

import { BatteryFull, BatteryLow, BatteryMedium, Bluetooth, Timer, Unplug } from "lucide-react";
import type { ReactNode } from "react";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { useTimerConnection } from "../hooks/useTimerDevice";
import type { DeviceConnection } from "../types/hardware";
import { ActionRow } from "./OptionRows";
import { Popover } from "./Popover";

const BASE = "shrink-0 flex items-center gap-1.5 rounded-xl p-2 lg:px-3 lg:py-1.5 text-xs font-semibold border transition-colors";

function Battery({ level }: { level: number }) {
  const Icon = level > 60 ? BatteryFull : level > 25 ? BatteryMedium : BatteryLow;
  return (
    <span className={`flex items-center gap-1 text-[11px] font-medium tabular-nums ${level > 25 ? "text-gray-400" : "text-red-400"}`}>
      <Icon size={13} /> {level}%
    </span>
  );
}

function DeviceButton({ device, label, icon, onConnect, onDisconnect }: { device: DeviceConnection; label: string; icon: ReactNode; onConnect: () => void; onDisconnect: () => void }) {
  if (!device.connected) {
    return (
      <button onClick={onConnect} title={`Connect a ${label.toLowerCase()}`} aria-label={`Connect a ${label.toLowerCase()}`} className={`${BASE} text-gray-400 border-white/10 hover:text-white hover:bg-white/[0.06]`}>
        {icon}
        <span className="hidden lg:inline">{label}</span>
      </button>
    );
  }
  const name = device.deviceName ?? label;
  return (
    <Popover
      label={`${label}: ${name}, connected`}
      onPage
      trigger={
        <>
          {icon}
          <span className="hidden lg:inline max-w-24 truncate">{name}</span>
        </>
      }
      buttonClassName={`${BASE} text-emerald-300 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 aria-expanded:bg-emerald-500/20`}
      className="w-60 p-1.5"
    >
      {(close) => (
        <>
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0 truncate text-sm font-medium text-gray-100">{name}</span>
            {device.battery !== null && <Battery level={device.battery} />}
          </div>
          <ActionRow
            icon={<Unplug size={14} />}
            label="Disconnect"
            onClick={() => {
              close();
              onDisconnect();
            }}
          />
        </>
      )}
    </Popover>
  );
}

export function DeviceButtons() {
  const cube = useSmartCubeConnection();
  const timer = useTimerConnection();
  if (!cube) return null;
  return (
    <>
      <DeviceButton device={cube} label="Cube" icon={<Bluetooth size={15} />} onConnect={() => void cube.connect()} onDisconnect={() => void cube.disconnect()} />
      <DeviceButton device={timer} label="Timer" icon={<Timer size={15} />} onConnect={() => void timer.connect()} onDisconnect={() => void timer.disconnect()} />
    </>
  );
}
