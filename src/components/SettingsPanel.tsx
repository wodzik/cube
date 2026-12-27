/**
 * Settings — a panel over whatever page you're on (opened from the header's
 * top-right corner), so a change shows on the cube behind it: appearance,
 * cube look, smart cube, my cubes, data reset, backup. Debug is linked at
 * the bottom.
 *
 * localStorage-only app (no backend): the backup is every declared key
 * (services/storageKeys).
 */

import { detourNoteOn, setDetourNote } from "../services/toLearnStore";
import { type CostWeights, DEFAULT_COST_WEIGHTS } from "../logic/algCost";
import { MAX_COST_WEIGHT, type OWN_COST_WEIGHTS, saveCostWeights, useCostWeights } from "../hooks/useCostWeights";
import { OverlayModal } from "./OverlayModal";
import { useSeasonPreference } from "../hooks/useSeason";
import type { ThemePreference, UseThemeReturn } from "../hooks/useTheme";
import type { SeasonPreference } from "../logic/season";
import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Trash2, Download, Upload, CheckCircle2, Bluetooth, ChevronDown, Bug, Moon, Sun, Monitor } from "lucide-react";
import { SKINS } from "@wodzik/cubecore/render";
import { skinForCube } from "@wodzik/cubecore/bluetooth";
import { type KnownCube, cubeName, forgetCube, listCubes, onCubesChange, updateCube } from "../services/cubeRegistry";
import { clearSolveHistory, getSolves, gyroTracksBackupEntry, importGyroTracks, pruneGyroTracks, importSolvesToIndexedDb, solveStorageMode, solvesBackupEntry } from "../services/solveStore";
import { GYRO_TRACKS_ENTRY, exportBackup, gyroTracksOf, importBackup, splitSolves } from "../services/storageKeys";
import { APP_LOGO, type StoredLogo, addLogo, listLogos, onLogosChange, removeLogo } from "../services/logoStore";
import { getTrainerAttempts } from "../services/trainerStore";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { useSolveAnimation } from "../hooks/useSolveAnimation";
import { type ArrowMode, useTurnArrows } from "../hooks/useTurnArrows";
import { GYRO_SMOOTHING_LEVELS, type GyroSmoothing, useGyro, useGyroSmoothing } from "../hooks/useGyro";
import { SLICE_MOVES, WIDE_MOVES, setMoveReading, useMoveReading } from "../hooks/useMoveReading";
import { useShareRotations } from "../hooks/useShareRotations";
import { setTurningHand, useTurningHand } from "../hooks/useTurningHand";
import { listGroups, migrateAlgorithmStorage, resetAlgorithmStorageMigration, resetBuiltInGroup } from "../services/algGroupRegistry";
import { lookForCube, resolveSkin, useCubeLook, type CubeLook, type SkinName } from "../hooks/useCubeLook";
import { CubeVisualisation } from "./CubeVisualisation";

/** Names for the skins (cubecore presets). */
const SKIN_LABELS: Record<SkinName, string> = {
  default: "Default — stickerless",
  gan: "GAN — stickerless",
  qiyiSC: "QiYi Smart Cube",
  moyu: "MoYu (WCU) — stickerless",
  defaultStickers: "Default — stickers",
  ganStickers: "GAN — stickers",
  moyuStickers: "MoYu — stickers",
  qiyiStickersRounded: "QiYi — black, rounded",
  qiyiStickersSquare: "QiYi — black, square",
};
const STICKERS: [CubeLook["stickers"], string][] = [["", "As the skin is"], ["raised", "Stickered: raised"], ["thin", "Stickered: thin"], ["flat", "Stickered: flat print"]];
const FINISHES: [CubeLook["finish"], string][] = [["", "The skin's own"], ["matte", "Matte"], ["uv", "UV-coated (glossy)"]];

const selectClass = "bg-white/[0.04] border border-white/10 rounded-lg px-2.5 py-1.5 text-sm text-white";

function CubeLookSection() {
  const { look, setLook, autoSkin, cubeLook } = useCubeLook();
  return (
    <Section title="Cube look">
      <div className="flex flex-col sm:flex-row gap-5 py-4 border-b border-white/[0.06] sm:items-center">
        <div className="size-40 shrink-0 self-center sm:self-auto">
          <CubeVisualisation cameraLatitude={28} cameraLongitude={32} />
        </div>
        <p className="text-xs text-gray-500">
          How the cube is drawn everywhere in the app. <strong className="text-gray-300">Auto</strong> picks the skin that suits the
          connected smart cube (GAN, QiYi, MoYu…) by its name — now: {SKIN_LABELS[autoSkin]}. With a cube connected it always gets the skin that suits it, unless you gave it its own (My cubes).
          {cubeLook && (
            <span className="block mt-1.5 text-sky-300/80">The connected cube has its own look (My cubes, below) — that's what's drawn now.</span>
          )}
        </p>
      </div>
      <SettingsRow
        title="Skin"
        description="The cube's shapes and colours when no smart cube is connected — a connected cube gets the skin that suits it (or its own, in My cubes)."
        action={
          <select className={selectClass} value={look.skin} onChange={(e) => setLook({ skin: e.target.value as CubeLook["skin"] })}>
            <option value="auto">Auto — the connected cube</option>
            {(Object.keys(SKIN_LABELS) as SkinName[]).map((k) => (
              <option key={k} value={k}>
                {SKIN_LABELS[k]}
              </option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title="Stickers"
        description="Show the same cube with stickers on black plastic."
        action={
          <select className={selectClass} value={look.stickers} onChange={(e) => setLook({ stickers: e.target.value as CubeLook["stickers"] })}>
            {STICKERS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title="Finish"
        description="Matte or glossy plastic."
        action={
          <select className={selectClass} value={look.finish} onChange={(e) => setLook({ finish: e.target.value as CubeLook["finish"] })}>
            {FINISHES.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
      <LogoRow value={look.logo} onChange={(logo) => setLook({ logo })} />
    </Section>
  );
}

/** Which slices / wide moves a solve's moves are read as (from the gyroscope, or the moves alone): the rest stay face turns and a rotation. */
function MoveReadingRow() {
  const reading = useMoveReading();
  const toggle = (kind: "wide" | "slices", m: string) => {
    const list = reading[kind];
    setMoveReading({ ...reading, [kind]: list.includes(m) ? list.filter((x) => x !== m) : [...list, m] });
  };
  const chip = (on: boolean) =>
    `w-8 py-1 rounded-md text-xs font-mono font-semibold transition-colors ${on ? "bg-white/10 text-white" : "text-gray-600 hover:text-gray-300 hover:bg-white/[0.04]"}`;
  return (
    <SettingsRow
      title="Slices and wide moves"
      description="Which moves a solve shows as one slice or wide move (a smart cube reports them as face turns while its centres turn — M as R L' and the centres turning). The rest show as the face turns and a rotation: a u is usually a U turn and a y regrip, an l in the cross may be a peek. Applies to every solve, recorded before too."
      action={
        <div className="flex flex-wrap items-center gap-1">
          {WIDE_MOVES.map((m) => (
            <button key={m} onClick={() => toggle("wide", m)} className={chip(reading.wide.includes(m))} title={`${m}: ${reading.wide.includes(m) ? "read as a wide move" : "a face turn and a rotation"}`}>
              {m}
            </button>
          ))}
          <span className="w-2" />
          {SLICE_MOVES.map((m) => (
            <button key={m} onClick={() => toggle("slices", m)} className={chip(reading.slices.includes(m))} title={`${m}: ${reading.slices.includes(m) ? "read as a slice" : "two face turns and a rotation"}`}>
              {m}
            </button>
          ))}
        </div>
      }
    />
  );
}

/** Turn arrows: off, round, or along the edges (also switched by the cube; a cube can have its own). */
function TurnArrowsSection() {
  const { appMode, setAppMode } = useTurnArrows();
  const { appGyro, setAppGyro } = useGyro();
  const [shareRotations, setShareRotations] = useShareRotations();
  const [smoothing, setSmoothing] = useGyroSmoothing();
  return (
    <Section title="Smart cube">
      <SettingsRow
        title="Gyroscope"
        description="Turn the 3D cube as you hold your smart cube (cubes with a gyroscope: most GAN, MoYu AI…). Also switched under the cube (Cube options), where Reset gyro sets the cube as you hold it now as the cube as shown; a cube can have its own (My cubes). Off only stops the picture turning: solves still record your cube rotations (x, y, z) and read slices and wide moves from the gyroscope — once it knows how you hold the cube: hold it white top, green front and press Reset gyro (under the cube)."
        action={
          <select className={selectClass} value={appGyro ? "on" : "off"} onChange={(e) => setAppGyro(e.target.value === "on")}>
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        }
      />
      <SettingsRow
        title="Gyro smoothing"
        description="How the 3D cube follows the gyroscope: Off jumps with every reading (smart cubes send ~16 a second), Strong glides but lags behind. Only the picture — counted rotations use the gyro as read."
        action={
          <select className={selectClass} value={smoothing} onChange={(e) => setSmoothing(e.target.value as GyroSmoothing)}>
            {GYRO_SMOOTHING_LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        }
      />
      <MoveReadingRow />
      <SettingsRow
        title="Rotations in share links"
        description="Experimental. A shared solve carries its cube rotations, so it opens with the moves as you saw them (M, not two face turns). The link gets longer. Needs a cube with a gyroscope."
        action={
          <select className={selectClass} value={shareRotations ? "on" : "off"} onChange={(e) => setShareRotations(e.target.value === "on")}>
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        }
      />
      <SettingsRow
        title="Turn arrows"
        description="While a smart cube is connected: the next move of the scramble or algorithm drawn on the 3D cube — and the way back after a slip (red), or the right face turned the wrong way (orange). Also switched by the cube; a cube can have its own (My cubes)."
        last
        action={
          <select className={selectClass} value={appMode} onChange={(e) => setAppMode(e.target.value as ArrowMode)}>
            {ARROW_MODES.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
    </Section>
  );
}

const ARROW_MODES: [ArrowMode, string][] = [["off", "Off"], ["circle", "Round"], ["box", "Along the edges"]];

/** The logos to choose from: the app's, and images added in this browser. */
function useLogos(): StoredLogo[] {
  const [logos, setLogos] = useState(listLogos);
  useEffect(() => onLogosChange(() => setLogos(listLogos())), []);
  return logos;
}

function LogoOptions({ logos }: { logos: StoredLogo[] }) {
  return (
    <>
      <option value="">No logo</option>
      <option value={APP_LOGO}>App logo</option>
      {logos.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </>
  );
}

/** Logo on the white centre: choose, add an image of your own, remove added ones. */
function LogoRow({ value, onChange }: { value: string; onChange: (logo: string) => void }) {
  const logos = useLogos();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <SettingsRow
      title="Logo"
      description={
        <>
          On the white centre. Add an image of your own (e.g. your cube's brand logo) — it stays in this browser only.
          {logos.length > 0 && (
            <span className="flex flex-wrap gap-1.5 mt-2">
              {logos.map((l) => (
                <span key={l.id} className="flex items-center gap-1.5 pl-1 pr-1.5 py-0.5 rounded-lg bg-white/[0.04] text-[11px] text-gray-300">
                  <img src={l.image} alt="" className="size-5 object-contain" />
                  {l.name}
                  <button onClick={() => removeLogo(l.id)} className="text-gray-500 hover:text-red-400" title="Remove this logo">
                    <Trash2 size={11} />
                  </button>
                </span>
              ))}
            </span>
          )}
          {error && <span className="block text-red-400 mt-1">{error}</span>}
        </>
      }
      last
      action={
        <div className="flex items-center gap-2">
          <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
            <LogoOptions logos={logos} />
          </select>
          <button onClick={() => input.current?.click()} className="btn-secondary text-xs" title="Add an image as a logo">
            <Upload size={13} /> Add
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setError(null);
              try {
                const logo = await addLogo(f);
                onChange(logo.id);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not read the image");
              }
            }}
          />
        </div>
      }
    />
  );
}

/** A select value for "follow the app's setting" (no per-cube value). */
const APP = "__app";

/**
 * The smart cubes this browser has connected (remembered on every
 * connection): a name of your own and a look per cube — each part either
 * its own or the app's (Cube look, above).
 */
function MyCubesSection() {
  const logos = useLogos();
  const [cubes, setCubes] = useState<KnownCube[]>(listCubes);
  useEffect(() => onCubesChange(() => setCubes(listCubes())), []);
  const connectedId = useSmartCubeConnection()?.cubeId ?? null;
  const [confirmForget, setConfirmForget] = useState<string | null>(null);
  // One cube open at a time: the connected one (or the only one) to begin with.
  const [openId, setOpenId] = useState<string | null>(() => connectedId ?? (cubes.length === 1 ? cubes[0].id : null));
  // Records per cube (solves + trainer attempts) — so you know what a cube's history holds.
  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of [...getSolves(), ...getTrainerAttempts()]) if (r.cube) n.set(r.cube, (n.get(r.cube) ?? 0) + 1);
    return n;
  }, []);
  const sorted = [...cubes].sort((a, b) => b.lastSeen - a.lastSeen);

  const setLookPart = (c: KnownCube, part: keyof CubeLook, value: string) => {
    const look = { ...c.look, [part]: value === APP ? undefined : value };
    updateCube(c.id, { look });
  };

  return (
    <Section title="My cubes">
      {sorted.length === 0 ? (
        <p className="py-4 text-xs text-gray-500">No cube connected yet — every smart cube you connect is remembered here, with its own settings.</p>
      ) : (
        sorted.map((c, i) => (
          <KnownCubeCard
            key={c.id}
            cube={c}
            last={i === sorted.length - 1}
            connected={connectedId === c.id}
            records={counts.get(c.id) ?? 0}
            logos={logos}
            open={openId === c.id}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
            confirmForget={confirmForget === c.id}
            onForget={() => {
              if (confirmForget === c.id) {
                forgetCube(c.id);
                setConfirmForget(null);
              } else setConfirmForget(c.id);
            }}
            onLookPart={(part, value) => setLookPart(c, part, value)}
          />
        ))
      )}
    </Section>
  );
}

/**
 * One remembered cube: its name and records, and — opened — its look laid
 * out exactly like Cube look / Turn arrows above: a preview and the same
 * rows, each either the cube's own or as set above.
 */
function KnownCubeCard({
  cube: c,
  last,
  connected,
  records,
  logos,
  open,
  onToggle,
  confirmForget,
  onForget,
  onLookPart,
}: {
  cube: KnownCube;
  last: boolean;
  connected: boolean;
  records: number;
  logos: StoredLogo[];
  open: boolean;
  onToggle: () => void;
  confirmForget: boolean;
  onForget: () => void;
  onLookPart: (part: keyof CubeLook, value: string) => void;
}) {
  const { look: appLook } = useCubeLook();
  // The skin this cube gets drawn with: its own look over the app's; "auto" = the one that suits it.
  const skin = useMemo(() => {
    const suits = skinForCube({ protocol: { id: c.protocol }, name: c.deviceName });
    const auto = ((Object.keys(SKINS) as SkinName[]).find((k) => SKINS[k] === suits) ?? "default") as SkinName;
    return resolveSkin(lookForCube(appLook, c.look), auto);
  }, [appLook, c.look, c.protocol, c.deviceName]);
  const own = (part: keyof CubeLook) => c.look?.[part];
  return (
    <div className={`py-3 ${last ? "" : "border-b border-white/[0.06]"}`}>
      <div className="flex items-center gap-3">
        <Bluetooth size={15} className={connected ? "text-emerald-400 shrink-0" : "text-gray-600 shrink-0"} />
        <div className="flex-1 min-w-0">
          <input
            className="w-full bg-transparent border-b border-transparent hover:border-white/10 focus:border-white/20 text-sm font-semibold text-white outline-none"
            defaultValue={c.label ?? ""}
            placeholder={c.deviceName}
            onBlur={(e) => updateCube(c.id, { label: e.target.value.trim() || undefined })}
            title="Your name for this cube"
          />
          <p className="text-[11px] text-gray-500 mt-0.5 truncate">
            {c.deviceName} · {c.size === 2 ? "2×2 · " : ""}{c.protocol} · last used {new Date(c.lastSeen).toLocaleDateString()} · {records} records
          </p>
        </div>
        {connected && <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">connected</span>}
        <button onClick={onToggle} className="btn-secondary text-xs" aria-expanded={open} title={open ? "Hide this cube's settings" : "This cube's settings"}>
          Settings <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button
          onClick={onForget}
          className={`p-1.5 transition-colors ${confirmForget ? "text-red-400" : "text-gray-600 hover:text-red-500"}`}
          title={confirmForget ? "Click again to forget this cube (its records stay)" : "Forget this cube"}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {open && (
        <div className="mt-2 sm:pl-7">
          <div className="flex flex-col sm:flex-row gap-4 py-3 border-b border-white/[0.06] sm:items-center">
            <div className="size-32 shrink-0 self-center sm:self-auto">
              <CubeVisualisation skin={skin} cameraLatitude={28} cameraLongitude={32} />
            </div>
            <p className="text-xs text-gray-500">
              How this cube is drawn while it's connected. Each setting is its own, or <strong className="text-gray-300">as in Cube look</strong> above — the skin by
              default the one that suits it.
            </p>
          </div>
          <SettingsRow
            title="Skin"
            description="Its shapes and colours."
            action={
              <select className={selectClass} value={own("skin") && own("skin") !== "auto" ? own("skin") : APP} onChange={(e) => onLookPart("skin", e.target.value)}>
                <option value={APP}>The one that suits it</option>
                {(Object.keys(SKIN_LABELS) as SkinName[]).map((k) => (
                  <option key={k} value={k}>
                    {SKIN_LABELS[k]}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Stickers"
            description="Stickers on black plastic, or as the skin is."
            action={
              <select className={selectClass} value={own("stickers") ?? APP} onChange={(e) => onLookPart("stickers", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                {STICKERS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Finish"
            description="Matte or glossy plastic."
            action={
              <select className={selectClass} value={own("finish") ?? APP} onChange={(e) => onLookPart("finish", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                {FINISHES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Logo"
            description="On the white centre (add images in Cube look)."
            action={
              <select className={selectClass} value={own("logo") ?? APP} onChange={(e) => onLookPart("logo", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                <LogoOptions logos={logos} />
              </select>
            }
          />
          <SettingsRow
            title="Gyroscope"
            description="The 3D cube turns as you hold it (if the cube has one)."
            action={
              <select
                className={selectClass}
                value={c.gyro === undefined ? APP : c.gyro ? "on" : "off"}
                onChange={(e) => updateCube(c.id, { gyro: e.target.value === APP ? undefined : e.target.value === "on" })}
              >
                <option value={APP}>As in Smart cube</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            }
          />
          <SettingsRow
            title="Rotations in solves"
            description="Cube rotations (x, y, z), slices and wide moves read from its gyroscope. Off for a cube whose gyroscope reads wrong."
            action={
              <select className={selectClass} value={c.rotations === false ? "off" : "on"} onChange={(e) => updateCube(c.id, { rotations: e.target.value === "off" ? false : undefined })}>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            }
          />
          <SettingsRow
            title="Turn arrows"
            description="The next move drawn on the cube."
            last
            action={
              <select
                className={selectClass}
                value={c.arrows ?? APP}
                onChange={(e) => updateCube(c.id, { arrows: e.target.value === APP ? undefined : (e.target.value as ArrowMode) })}
              >
                <option value={APP}>As in Smart cube</option>
                {ARROW_MODES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
        </div>
      )}
    </div>
  );
}

async function exportData(): Promise<void> {
  const backup = exportBackup();
  // Solves in IndexedDB (ADR 8): the backup carries them under nact_solves_v2, as before — old builds import it too.
  const solves = solvesBackupEntry();
  if (solves !== null) {
    backup.entries.nact_solves_v2 = solves;
    delete backup.entries.nact_solves;
  }
  // Their gyro tracks (GLOSSARY), for the replays — an entry old builds leave out.
  const tracks = await gyroTracksBackupEntry().catch(() => null);
  if (tracks !== null) backup.entries[GYRO_TRACKS_ENTRY] = tracks;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `act-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importData(file: File): Promise<void> {
  const text = await file.text();
  const data: unknown = JSON.parse(text);
  if (solveStorageMode() === "idb") {
    // Solves in IndexedDB (ADR 8): its solves (if any) go straight there — bigger than localStorage would hold — the rest as before.
    // All or nothing: if the rest fails (quota, a bad file), the solves go back as they were.
    const { solves, rest } = splitSolves(data);
    const undo = solves.v2 !== undefined || solves.old !== undefined ? await importSolvesToIndexedDb(solves.v2, solves.old) : null;
    try {
      importBackup(rest);
    } catch (err) {
      await undo?.();
      throw err;
    }
    // Gyro tracks (not a localStorage key: importBackup leaves them out).
    const tracks = gyroTracksOf(data);
    if (tracks) await importGyroTracks(tracks).catch((err) => console.error("act: the backup's gyro tracks couldn't be imported", err));
    // The replaced solves' tracks go (once the import can't be undone any more).
    if (undo) await pruneGyroTracks().catch((err) => console.error("act: old gyro tracks couldn't be removed", err));
  } else importBackup(data);
  // A backup from before built-in sets became read-only: move it to the current storage.
  resetAlgorithmStorageMigration();
  migrateAlgorithmStorage();
}

function SettingsRow({
  title,
  description,
  action,
  last = false,
}: {
  title: string;
  description: React.ReactNode;
  action: React.ReactNode;
  last?: boolean;
}) {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-x-4 gap-y-2 py-4 ${last ? "" : "border-b border-white/[0.06]"}`}>
      <div>
        <p className="text-sm font-medium text-white">{title}</p>
        <div className="text-xs text-gray-500 mt-0.5 max-w-md">{description}</div>
      </div>
      {action}
    </div>
  );
}

function AlgorithmsSection() {
  const hand = useTurningHand();
  const [note, setNote] = useState(detourNoteOn);
  return (
    <Section title="Algorithms">
      <SettingsRow
        title="Turning hand"
        description="The hand you turn with. It changes what an algorithm costs to turn — the number beside it, lower is easier — and the order a case's algorithms are listed in. Your algorithms stay as they are."
        action={
          <div role="radiogroup" aria-label="Turning hand" className="flex gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            {(["left", "right"] as const).map((h) => (
              <button
                key={h}
                role="radio"
                aria-checked={hand === h}
                onClick={() => setTurningHand(h)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${hand === h ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
              >
                {h === "left" ? "Left" : "Right"}
              </button>
            ))}
          </div>
        }
      />
      <CostWeightsRow />
      <SettingsRow
        title="Detour note after a solve"
        description="A line under a solve's result when a case was done the long way round, with a button to put it on your To learn list. Off: no line — the list still fills by itself after three detours on a case."
        last
        action={
          <div role="radiogroup" aria-label="Detour note after a solve" className="flex gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            {([true, false] as const).map((on) => (
              <button
                key={String(on)}
                role="radio"
                aria-checked={note === on}
                onClick={() => {
                  setDetourNote(on);
                  setNote(on);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${note === on ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
              >
                {on ? "On" : "Off"}
              </button>
            ))}
          </div>
        }
      />
    </Section>
  );
}

/** The execution cost's weights the user can set (hooks/useCostWeights: OWN_COST_WEIGHTS), as they're named here. */
const COST_WEIGHTS: readonly { key: (typeof OWN_COST_WEIGHTS)[number]; label: string; hint: string }[] = [
  { key: "wrist", label: "Wrist turn", hint: "A turn of the wrist (R, L). A flick of a finger is 1." },
  { key: "offHand", label: "Other hand's wrist", hint: "A wrist turn by the hand that isn't your turning hand (L, for the right), times the turning hand's." },
  { key: "push", label: "Push", hint: "A finger pushing a layer, the other way than a flick." },
  { key: "ring", label: "Ring finger", hint: "A turn made by the ring finger." },
  { key: "double", label: "Half turn", hint: "A half turn, times a quarter turn's cost." },
  { key: "slice", label: "S and E", hint: "An S or E turn, times a face turn's cost." },
  { key: "wide", label: "Wide u and d", hint: "What a wide u or d turn costs over a U or a D." },
  { key: "back", label: "B turn", hint: "What a B turn costs over the finger that makes it." },
  { key: "overwork", label: "Finger again", hint: "How long a finger needs before it can turn again: the higher, the more a repeated finger costs." },
  { key: "regrip", label: "Regrip", hint: "Changing the grip when no finger can make the next turn." },
  { key: "rotation", label: "Rotation", hint: "A y or z rotation of the whole cube." },
  { key: "trigger", label: "Trigger discount", hint: "Taken off the cost for each well-known trigger inside an algorithm (R U R' U', R' F R F', their inverses and mirrors; not one that ends on the last U of a last-layer algorithm). 0: nothing off." },
  { key: "twoGen", label: "Two kinds of turn, ×", hint: "An algorithm of two kinds of turn only (R and U, M and U) costs this many times its cost. 1: no different; 0.9: a tenth less." },
];

/** Advanced: the user's own weights for the execution cost — a change shows in every cost at once (nothing is stored with the algorithms). */
function CostWeightsRow() {
  const own = useCostWeights();
  const changed = Object.keys(own).length;
  // What is typed, until it's a number again (an empty field while retyping isn't a 0).
  const [typed, setTyped] = useState<Partial<Record<keyof CostWeights, string>>>({});
  const set = (key: keyof CostWeights, text: string) => {
    setTyped((t) => ({ ...t, [key]: text }));
    const value = Number(text.replace(",", "."));
    if (text.trim() === "" || !Number.isFinite(value) || value < 0 || value > MAX_WEIGHT) return;
    const { [key]: _before, ...rest } = own;
    saveCostWeights(value === DEFAULT_COST_WEIGHTS[key] ? rest : { ...rest, [key]: value });
  };
  return (
    <details className="py-4 border-b border-white/[0.06]">
      <summary className="cursor-pointer select-none text-sm font-medium text-gray-200">
        Advanced: cost weights
        {changed > 0 && <span className="ml-2 text-xs font-normal text-sky-300">{changed} changed</span>}
      </summary>
      <p className="mt-2 text-xs text-gray-500">
        What each kind of turn adds to an algorithm's cost, with a flick of a finger as 1. Raise what is hard for you, lower what is easy: every cost, and the order algorithms are offered in, follows at once. Your algorithms stay as they are. The last two work the other way: a discount, and a multiplier under 1, make algorithms cheaper.
      </p>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
        {COST_WEIGHTS.map(({ key, label, hint }) => {
          const value = own[key] ?? DEFAULT_COST_WEIGHTS[key];
          return (
            <label key={key} className="flex items-center justify-between gap-3 text-xs text-gray-300" title={`${hint} The model's: ${DEFAULT_COST_WEIGHTS[key]}.`}>
              <span>
                {label}
                {own[key] !== undefined && <span className="ml-1.5 text-gray-500">(was {DEFAULT_COST_WEIGHTS[key]})</span>}
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={MAX_WEIGHT}
                step={0.05}
                value={typed[key] ?? String(value)}
                onChange={(e) => set(key, e.target.value)}
                onBlur={() => setTyped(({ [key]: _done, ...rest }) => rest)}
                aria-label={label}
                className={`w-20 rounded-lg bg-white/[0.04] border px-2 py-1 text-right font-mono tabular-nums text-gray-100 ${own[key] !== undefined ? "border-sky-500/50" : "border-white/[0.08]"}`}
              />
            </label>
          );
        })}
      </div>
      <button
        onClick={() => {
          setTyped({});
          saveCostWeights({});
        }}
        disabled={changed === 0}
        className="btn-secondary text-xs mt-3 disabled:opacity-40"
      >
        Restore defaults
      </button>
    </details>
  );
}
const MAX_WEIGHT = MAX_COST_WEIGHT;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h2 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-2 px-1">{title}</h2>
      <div className="panel px-5">{children}</div>
    </section>
  );
}

const THEMES: Array<{ value: ThemePreference; label: string; icon: React.ReactNode }> = [
  { value: "dark", label: "Dark", icon: <Moon size={14} /> },
  { value: "light", label: "Light", icon: <Sun size={14} /> },
  { value: "system", label: "System", icon: <Monitor size={14} /> },
];

function AppearanceSection({ theme }: { theme: UseThemeReturn }) {
  const [solveAnimation, setSolveAnimation] = useSolveAnimation();
  const [season, setSeason] = useSeasonPreference();
  return (
    <Section title="Appearance">
      <SettingsRow
        title="Theme"
        description="System follows your device's light / dark setting."
        action={
          <div role="radiogroup" aria-label="Theme" className="flex gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            {THEMES.map((t) => (
              <button
                key={t.value}
                role="radio"
                aria-checked={theme.preference === t.value}
                onClick={() => theme.setPreference(t.value)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  theme.preference === t.value ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        }
      />
      <SettingsRow
        title="Seasonal look"
        description="Auto: Christmas from 6 December, New Year from the 29th to 1 January. Or keep one on all year."
        action={
          <select className={selectClass} value={season} onChange={(e) => setSeason(e.target.value as SeasonPreference)} aria-label="Seasonal look">
            <option value="auto">Auto</option>
            <option value="christmas">Christmas</option>
            <option value="newyear">New Year</option>
            <option value="off">Off</option>
          </select>
        }
      />
      <SettingsRow
        title="Solve animation"
        description="A short one on the cube when you finish a solve, a longer one for a new best. Not shown when your device is set to reduce motion."
        last
        action={
          <select className={selectClass} value={solveAnimation ? "on" : "off"} onChange={(e) => setSolveAnimation(e.target.value === "on")}>
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        }
      />
    </Section>
  );
}

export default function SettingsPanel({
  onClose,
  onOpenDebug,
  onDataChanged,
  theme,
}: {
  onClose: () => void;
  onOpenDebug: () => void;
  /** Stored data changed under the page behind (history cleared, progress reset, a backup imported): it re-reads on close. */
  onDataChanged: () => void;
  theme: UseThemeReturn;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const flash = (text: string) => {
    setMessage(text);
    setTimeout(() => setMessage(null), 2500);
  };

  return (
    <OverlayModal
      onClose={onClose}
      placement="right"
      className="sm:w-[42rem]"
      bodyClassName="px-4 sm:px-5 pb-8 overflow-y-auto overscroll-contain"
      header={<h2 className="text-sm font-semibold text-white">Settings</h2>}
    >
      <p className="text-xs text-gray-500 mb-5 px-1">Data is stored locally in this browser only — no account, no backend.</p>

      {message && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 text-sm text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 rounded-xl">
          <CheckCircle2 size={15} />
          {message}
        </div>
      )}

      <AppearanceSection theme={theme} />
      <CubeLookSection />
      <TurnArrowsSection />
      <MyCubesSection />
      <AlgorithmsSection />

      <Section title="Algorithm progress">
        <SettingsRow
          title="Reset all algorithm progress"
          description="Clears learning status and recorded times for every built-in group (OLL, PLL, F2L, Advanced F2L, VLS, ZBLL, CMLL, COLL, …) and reloads its cases from the bundled defaults. Custom groups are left alone."
          last
          action={
            <button
              onClick={() => {
                listGroups()
                  .filter((g) => g.isBuiltIn)
                  .forEach((g) => resetBuiltInGroup(g.id));
                onDataChanged();
                flash("Algorithm progress reset.");
              }}
              className="btn-danger"
            >
              <RotateCcw size={13} /> Reset
            </button>
          }
        />
      </Section>

      <Section title="Solve history">
        <SettingsRow
          title="Clear all solve history"
          description="Deletes every recorded solve and session. Algorithm times are not affected."
          last
          action={
            <button
              onClick={() =>
                void clearSolveHistory().then(
                  () => {
                    onDataChanged();
                    flash("Solve history cleared.");
                  },
                  () => flash("Couldn't clear the solve history — try again.")
                )
              }
              className="btn-danger"
            >
              <Trash2 size={13} /> Clear
            </button>
          }
        />
      </Section>

      <Section title="Backup">
        <SettingsRow
          title="Export data"
          description="Downloads your solves, sessions, algorithm and trainer progress, blindfolded and Versus data, and settings as a JSON file."
          action={
            <button onClick={() => void exportData()} className="btn-secondary">
              <Download size={13} /> Export
            </button>
          }
        />
        <SettingsRow
          title="Import data"
          description="Restores from a previously exported JSON file. Overwrites existing data with matching keys."
          last
          action={
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    await importData(file);
                    // Everything may have changed — theme, cube look, sessions: start the app afresh on it.
                    location.reload();
                  } catch {
                    flash("Import failed — not an act backup file.");
                  }
                  e.target.value = "";
                }}
              />
              <button onClick={() => fileInputRef.current?.click()} className="btn-secondary">
                <Upload size={13} /> Import
              </button>
            </>
          }
        />
      </Section>

      <button
        onClick={onOpenDebug}
        className="mt-8 mx-auto flex items-center gap-1.5 min-h-6 px-2 text-xs text-gray-500 hover:text-gray-300 transition-colors"
      >
        <Bug size={13} /> Debug
      </button>
    </OverlayModal>
  );
}
