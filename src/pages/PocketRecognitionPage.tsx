/**
 * Recognition on a 2x2 (Practice → Recognition in 2x2 puzzle mode) — naming a
 * case of an algorithm set from the cube's picture, nothing turned (GLOSSARY:
 * Recognition; logic/pocketRecognition). A mode per set: Ortega OLL, Ortega
 * PBL, CLL, EG-1, EG-2, LEG-1, TCLL+, TCLL−, LS-1 to LS-9. The names to choose from are
 * buttons with the case from the top (PBL: the name alone — its case is both
 * layers); but for the Ortega sets they are the selected cases of the same shape. Number keys answer.
 *
 * The same run as the 3x3's page (RecognitionPage): nothing until Start
 * (the button, Space or Enter), Stop or Escape ends it; a right answer moves
 * on by itself, a wrong one shows the answer and waits. Results per case are
 * kept per mode, apart from the 3x3's.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { buildMask, solvedState } from "@wodzik/cubecore/core";
import { CFOP_MASKS } from "@wodzik/cubecore/cfop";
import { renderSvg } from "@wodzik/cubecore/image";
import { useCubeLook } from "../hooks/useCubeLook";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { ChoiceRow, PageOptions } from "../components/OptionRows";
import { PageBar } from "../components/PageBar";
import { RecogCasePicker } from "../components/RecogCasePicker";
import { Tabs } from "../components/Tabs";
import { TrainerPanel } from "../components/TrainerPanel";
import { formatTimeMs } from "../logic/statistics";
import { timerTime } from "../logic/timerState";
import { frameForBottom } from "../logic/trainerCatalog";
import { isPageKey } from "../services/modalStack";
import { type RecogResults, resultSummary, withAnswer } from "../logic/recognition";
import {
  POCKET_RECOG_MODES,
  type PocketRecogCase,
  type PocketRecogMode,
  drawPocketRecogCase,
  isPocketRecogMode,
  pocketRecogCases,
  pocketRecogGroups,
  pocketRecogLabel,
  pocketRecogPicture,
  pocketRecogPlayable,
  pocketRecogPool,
} from "../logic/pocketRecognition";
import { read, write } from "./BldLettersTrainer";

const SETTINGS_KEY = "nact_recognition_2x2";
const RESULTS_KEY = "nact_recognition_results_2x2";

interface Settings {
  mode: PocketRecogMode;
  /** Selected cases per mode (absent or null: all). */
  selected: Partial<Record<PocketRecogMode, string[] | null>>;
  /** The cube: 3D (seen from a corner, not turnable), or a flat picture from there. */
  look: "2d" | "3d";
}
const DEFAULTS: Settings = { mode: "2x2-cll", selected: {}, look: "3d" };

/** The 3D camera: from over the front-right corner — the top and two sides. */
const CAMERA = { latitude: 30, longitude: 45 };
/**
 * Ortega OLL is told by where the top colour's stickers are, whatever the rest
 * is: only they are in colour (the 3x3's OLL mask, held bottom colour down —
 * a 2x2's corners are a 3x3's).
 */
const OLL_MASK = buildMask(CFOP_MASKS.oll, frameForBottom("D"));
/** A right answer stays on screen this long. */
const NEXT_AFTER_MS = 600;
/** Before Start the names are shown only when they are this few (a whole CLL would be 40). */
const NAMES_BEFORE_START = 9;
/** Answer buttons don't take focus: Space (next case) would press the focused one again. */
const noFocus = (e: { preventDefault: () => void }) => e.preventDefault();

interface Answered {
  given: string;
  right: boolean;
  ms: number;
}

export default function PocketRecognitionPage() {
  const { cubeRef } = useCubeViewRefs();
  const { skin } = useCubeLook();
  const [settings, setSettingsState] = useState<Settings>(() => {
    const s = read(SETTINGS_KEY, DEFAULTS);
    return { ...DEFAULTS, ...s, mode: isPocketRecogMode(s.mode) ? s.mode : DEFAULTS.mode, selected: { ...s.selected } };
  });
  const setSettings = (patch: Partial<Settings>) =>
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      write(SETTINGS_KEY, next);
      return next;
    });
  const { mode } = settings;
  const label = pocketRecogLabel(mode);
  const mask = mode === "2x2-ortega-oll" ? OLL_MASK : null;
  const [results, setResults] = useState<Partial<Record<PocketRecogMode, RecogResults>>>(() => read(RESULTS_KEY, {}));
  // The set's cases as they are now (read once per mode: hidden cases and default algorithms change on the Algorithms page, not here).
  const cases = useMemo(() => pocketRecogCases(mode), [mode]);
  const selected = settings.selected[mode] ?? null;
  const pool = useMemo(() => pocketRecogPool(cases, selected), [cases, selected]);
  /** The selected cases that can be asked: each has another of its shape to be told from. */
  const playable = useMemo(() => pocketRecogPlayable(pool), [pool]);
  const canStart = playable.length > 0;

  const [shown, setShown] = useState<PocketRecogCase | null>(null);
  const [shownAt, setShownAt] = useState(0);
  const [answered, setAnswered] = useState<Answered | null>(null);
  /** This visit's right answers per mode (for the chart). */
  const [times, setTimes] = useState<Partial<Record<PocketRecogMode, number[]>>>({});

  const next = useCallback(() => {
    setShown(drawPocketRecogCase(pool));
    setShownAt(performance.now());
    setAnswered(null);
  }, [pool]);

  // Started: a case, and a new one when what's asked for changes. Stopped: none.
  const [started, setStarted] = useState(false);
  const running = started && canStart;
  const stop = useCallback(() => setStarted(false), []);
  useEffect(() => {
    if (running) return next();
    // No cases left: it's over, not waiting for the next one picked.
    setStarted(false);
    setShown(null);
    setAnswered(null);
  }, [running, next]);

  useEffect(() => {
    cubeRef.current?.setState(shown?.state ?? solvedState());
  }, [shown, cubeRef]);

  const answer = useCallback(
    (given: string) => {
      if (!shown || answered) return;
      const ms = performance.now() - shownAt;
      const right = given === shown.caseId;
      setAnswered({ given, right, ms });
      setResults((prev) => {
        const nextResults = { ...prev, [mode]: withAnswer(prev[mode] ?? {}, shown.caseId, right, ms) };
        write(RESULTS_KEY, nextResults);
        return nextResults;
      });
      if (right) setTimes((prev) => ({ ...prev, [mode]: [...(prev[mode] ?? []), ms] }));
    },
    [shown, answered, shownAt, mode]
  );

  // A right answer moves on by itself.
  useEffect(() => {
    if (!answered?.right) return;
    const t = setTimeout(next, NEXT_AFTER_MS);
    return () => clearTimeout(t);
  }, [answered, next]);

  // Keys: numbers answer, Space / Enter start and go on after a wrong answer, Escape stops.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e: KeyboardEvent) => {
    if (!isPageKey(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!running) {
      // On a focused button they press it.
      if ((e.key === " " || e.key === "Enter") && canStart && !(e.target as HTMLElement).closest?.("button, a, select, summary")) {
        e.preventDefault();
        setStarted(true);
      }
      return;
    }
    if (e.key === "Escape") return stop();
    if (!shown) return;
    if (answered) {
      if (!answered.right && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        next();
      }
      return;
    }
    if (/^[1-9]$/.test(e.key)) {
      const id = shown.choices[Number(e.key) - 1];
      if (id) answer(id);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // ─── pieces of the page ───

  const choiceClass = (id: string) => {
    if (!shown) return "btn-secondary opacity-40";
    if (!answered) return "btn-secondary";
    if (id === shown.caseId) return "btn-secondary !bg-emerald-500/25 !text-emerald-200";
    if (id === answered.given) return "btn-secondary !bg-red-500/25 !text-red-200";
    return "btn-secondary opacity-40";
  };

  // Answer pictures: each case from the top with its side stickers, as its algorithm starts. Not PBL's: its case is both layers.
  const pictures = useMemo(() => {
    const map = new Map<string, string>();
    if (mode === "2x2-ortega-pbl") return map;
    for (const c of cases) map.set(c.id, renderSvg(pocketRecogPicture(c), { view: "top", cubeSize: 2, mask: mask ?? undefined, skin: skin ?? undefined, size: 80 }));
    return map;
  }, [mode, cases, skin, mask]);

  const nameChoices = shown ? shown.choices : playable.length <= NAMES_BEFORE_START ? playable.map((c) => c.id) : [];
  const nameButtons =
    nameChoices.length > 0 ? (
      <div className="flex flex-wrap justify-center gap-1 sm:gap-1.5 max-w-5xl">
        {nameChoices.map((id, i) => (
          <button
            key={id}
            onMouseDown={noFocus}
            onClick={() => answer(id)}
            disabled={!shown}
            title={i < 9 ? `${id} (key ${i + 1})` : id}
            className={`${choiceClass(id)} flex flex-col items-center gap-0.5 p-0.5 sm:p-1.5 min-w-[2.9rem] sm:min-w-[4.25rem]`}
          >
            {pictures.get(id) && <span className="block size-8 sm:size-14 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: pictures.get(id)! }} />}
            <span className="text-[10px] sm:text-xs font-semibold whitespace-nowrap px-1">{id}</span>
          </button>
        ))}
      </div>
    ) : undefined;

  // The answer, after a wrong one: the case from the top, as shown.
  const topPicture = useMemo(
    () => (shown && answered && !answered.right ? renderSvg(shown.state, { view: "top", cubeSize: 2, mask: mask ?? undefined, skin: skin ?? undefined, size: 120 }) : null),
    [shown, answered, skin, mask]
  );

  const groups = useMemo(() => pocketRecogGroups(cases), [cases]);
  const isOn = (id: string) => selected === null || selected.includes(id);
  const setOn = (ids: string[], on: boolean) => {
    const all = cases.map((c) => c.id);
    // Only the cases there are now: a stored name of one hidden since must not count towards "all selected".
    const now = new Set(selected === null ? all : all.filter((id) => selected.includes(id)));
    for (const id of ids) if (on) now.add(id);
    else now.delete(id);
    setSettings({ selected: { ...settings.selected, [mode]: now.size === all.length ? null : all.filter((id) => now.has(id)) } });
  };

  const modeResults = results[mode] ?? {};
  const byShape = groups.length > 1;

  return (
    <TrainerPanel
      // The space kept above the timer (so the result under the case doesn't shift it) is per mode: the answer buttons differ in height.
      holdSequenceSpace
      sequenceSpaceKey={mode}
      header={
        <PageBar
          title="Recognition"
          tabs={
            <Tabs
              label="What to recognise"
              items={POCKET_RECOG_MODES.map((m) => ({ id: m.id, label: m.label }))}
              value={mode}
              onChange={(m) => {
                if (m === mode) return;
                stop();
                setSettings({ mode: m });
              }}
            />
          }
          right={
            <PageOptions>
              <ChoiceRow
                label="The cube"
                items={[
                  { id: "3d", label: "3D", title: "In 3D from a corner (not turnable)" },
                  { id: "2d", label: "2D", title: "A flat picture" },
                ]}
                value={settings.look}
                onChange={(look) => setSettings({ look })}
              />
            </PageOptions>
          }
        />
      }
      moves={[]}
      progress={null}
      sequenceContent={
        <div className="scramble-card flex flex-col items-center gap-1 py-2 min-h-[4.5rem] justify-center">
          {pool.length === 0 ? (
            <p className="text-sm text-gray-400">No cases selected — pick some in the list</p>
          ) : !canStart ? (
            <p className="text-sm text-gray-400">{byShape ? "Pick at least two cases of one shape — a case is told from the others of its shape" : "Pick at least two cases — a case is told from the others"}</p>
          ) : (
            (nameButtons ?? <p className="text-lg text-gray-300">Which {label} case?</p>)
          )}
        </div>
      }
      summary={
        answered && shown ? (
          <div className="flex items-center gap-3">
            {topPicture && <span className="shrink-0" dangerouslySetInnerHTML={{ __html: topPicture }} />}
            <p className={`text-sm font-mono tabular-nums ${answered.right ? "text-emerald-300" : "text-red-300"}`}>
              {answered.right ? "Right" : `It's ${shown.caseId}`} · {formatTimeMs(answered.ms)}
            </p>
          </div>
        ) : undefined
      }
      time={timerTime(shown ? shownAt : null, answered ? shownAt + answered.ms : null, !!shown && !answered)}
      timerState={shown && !answered ? "solving" : "idle"}
      hintText={
        !running
          ? canStart
            ? "Start, or press Space"
            : null
          : answered && !answered.right
            ? "Space or Enter for the next case"
            : shown
              ? `${byShape ? "The same shape, told by the sides" : mode === "2x2-ortega-oll" ? "Told by the top colour's stickers" : "Told by the sides"} — keys 1–${Math.min(9, shown.choices.length)}`
              : null
      }
      controls={
        <div className="flex flex-col items-center gap-3">
          {!running && (
            <button
              onClick={() => setStarted(true)}
              disabled={!canStart}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-40 transition-colors"
            >
              <Play size={15} /> Start
            </button>
          )}
          {answered && !answered.right && (
            <button onMouseDown={noFocus} onClick={next} className="btn-secondary text-xs">
              Next
            </button>
          )}
          {running && (
            <button onMouseDown={noFocus} onClick={stop} title="Stop (Esc)" className="btn-secondary text-xs">
              <Square size={11} /> Stop
            </button>
          )}
        </div>
      }
      cubeRef={cubeRef}
      visualization={settings.look === "3d" ? "3D" : "iso"}
      dragInput="none"
      followGyro={false}
      cameraLatitude={CAMERA.latitude}
      cameraLongitude={CAMERA.longitude}
      cubeMask={mask}
      cubeSkin={skin}
      timesMs={times[mode] ?? []}
      statsLabel={`${label} recognition`}
      showAo12={false}
      layout="side"
      leftAside={<RecogCasePicker groups={groups} isOn={isOn} onChange={setOn} wide={!byShape} />}
      statsAside={
        <div className="panel p-4 h-full flex flex-col gap-2 text-xs overflow-auto">
          <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Results · {label}</p>
          <table className="w-full font-mono tabular-nums">
            <thead>
              <tr className="text-gray-600 text-left">
                <th className="font-normal">Case</th>
                <th className="font-normal text-right">Right</th>
                <th className="font-normal text-right">Avg</th>
              </tr>
            </thead>
            <tbody>
              {cases.map(({ id }) => {
                const r = modeResults[id];
                const s = resultSummary(r);
                return (
                  <tr key={id} className={isOn(id) ? "text-gray-300" : "text-gray-600"}>
                    <td>{id}</td>
                    <td className="text-right">{s.accuracy === null ? "—" : `${Math.round(s.accuracy * 100)}% (${r!.n})`}</td>
                    <td className="text-right">{s.avgMs === null ? "—" : formatTimeMs(s.avgMs)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      }
    />
  );
}
