/**
 * RecognitionPage (Practice → Recognition) — naming last-layer cases from
 * their 2-side view, nothing turned (GLOSSARY: Recognition). Modes: PLL (the
 * name, among the selected cases), AUF (the case named: the U turn before
 * your default algorithm — arrow keys or the arrow buttons) and OLL (the
 * name, among the selected cases of its group — number keys). The names to
 * choose from are buttons with the case from the top; a name needs another
 * to be told from, so Start waits for two cases (OLL: two of one group).
 *
 * Nothing runs until Start (the button, Space or Enter); Stop or Escape ends
 * it, the case on screen uncounted. A right answer moves on by itself; a wrong one shows the answer and the
 * case from the top, and waits (Space / Enter / Next). Results per case
 * (share right, average time of right answers) are kept per mode.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { buildMask, solvedState, type Face } from "@wodzik/cubecore/core";
import { CFOP_MASKS } from "@wodzik/cubecore/cfop";
import { renderSvg } from "@wodzik/cubecore/image";
import { useCubeLook } from "../hooks/useCubeLook";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { BottomColourRow } from "../components/BottomColourRow";
import { ChoiceRow, PageOptions, SwitchRow } from "../components/OptionRows";
import { PageBar } from "../components/PageBar";
import { RecogCasePicker } from "../components/RecogCasePicker";
import { Tabs } from "../components/Tabs";
import { TrainerPanel } from "../components/TrainerPanel";
import { formatTimeMs } from "../logic/statistics";
import { timerTime } from "../logic/timerState";
import { frameForBottom } from "../logic/trainerCatalog";
import { isPageKey } from "../services/modalStack";
import { loadAlgGroup } from "../services/algorithmStore";
import {
  RECOG_MODES,
  type RecogCase,
  type RecogMode,
  type RecogResults,
  drawRecogCase,
  ollPicture,
  pllPicture,
  recogGroups,
  recogPlayable,
  recogPool,
  resultSummary,
  withAnswer,
} from "../logic/recognition";
import { read, write } from "./BldLettersTrainer";

const SETTINGS_KEY = "nact_recognition";
const RESULTS_KEY = "nact_recognition_results";

interface Settings {
  mode: RecogMode;
  /** The cross colour's face (down). */
  bottom: Face;
  /** Selected cases per mode (null: all). */
  selected: Record<RecogMode, string[] | null>;
  /** The cube: 3D (seen from the 2-side picture's corner, not turnable), or that flat picture. (Kept as `view` while the flat one was the default.) */
  look: "2d" | "3d";
  /** AUF: the back faces shown too (3D). */
  back: boolean;
}
const DEFAULTS: Settings = { mode: "pll", bottom: "U", selected: { pll: null, auf: null, oll: null }, look: "3d", back: false };

/** The 3D camera: from over the front-right corner, as in the 2-side picture. */
const CAMERA = { latitude: 30, longitude: 45 };

const MODE_LABEL: Record<RecogMode, string> = { pll: "PLL", auf: "AUF", oll: "OLL" };
/** A right answer stays on screen this long. */
const NEXT_AFTER_MS = 600;

/** AUF answers as arrows (the way the front face moves): ← U, → U', ↑ U2, ↓ none. */
const AUF_KEYS: Record<string, string> = { ArrowLeft: "U", ArrowRight: "U'", ArrowUp: "U2", ArrowDown: "" };
/** Answer buttons don't take focus: Space (next case) would press the focused one again. */
const noFocus = (e: { preventDefault: () => void }) => e.preventDefault();
const aufLabel = (a: string) => (a === "" ? "none" : a);

interface Answered {
  given: string;
  right: boolean;
  ms: number;
}

/** The user's default variant of each PLL case (Practice → Algorithms), by case name. */
function defaultPllAlgs(): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of loadAlgGroup("pll")) {
    const v = c.algList.find((x) => x.isDefault) ?? c.algList[0];
    if (v) map.set(c.name, v.alg);
  }
  return map;
}

export default function RecognitionPage() {
  const { cubeRef } = useCubeViewRefs();
  const { skin } = useCubeLook();
  const [settings, setSettingsState] = useState<Settings>(() => {
    const s = read(SETTINGS_KEY, DEFAULTS);
    return { ...DEFAULTS, ...s, selected: { ...DEFAULTS.selected, ...s.selected } };
  });
  const setSettings = (patch: Partial<Settings>) =>
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      write(SETTINGS_KEY, next);
      return next;
    });
  const { mode, bottom } = settings;
  const [results, setResults] = useState<Record<RecogMode, RecogResults>>(() => read(RESULTS_KEY, { pll: {}, auf: {}, oll: {} }));
  const [algs] = useState(defaultPllAlgs);
  const pool = useMemo(() => recogPool(mode, settings.selected[mode]), [mode, settings.selected]);
  /** The selected cases that can be asked: each has another to be told from. */
  const playable = useMemo(() => recogPlayable(mode, pool), [mode, pool]);
  const canStart = playable.length > 0;

  const [shown, setShown] = useState<RecogCase | null>(null);
  const [shownAt, setShownAt] = useState(0);
  const [answered, setAnswered] = useState<Answered | null>(null);
  /** This visit's right answers per mode (for the chart). */
  const [times, setTimes] = useState<Record<RecogMode, number[]>>({ pll: [], auf: [], oll: [] });

  const next = useCallback(() => {
    setShown(drawRecogCase(mode, pool, bottom, (id) => algs.get(id)));
    setShownAt(performance.now());
    setAnswered(null);
  }, [mode, pool, bottom, algs]);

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

  // The picture: the case as held, the last layer in colour (OLL: only the top colour's stickers).
  useEffect(() => {
    cubeRef.current?.setState(shown?.state ?? solvedState());
  }, [shown, cubeRef]);
  const mask = useMemo(() => (shown ? buildMask(shown.mode === "oll" ? CFOP_MASKS.oll : CFOP_MASKS.pll, shown.frame) : null), [shown]);

  const answer = useCallback(
    (given: string) => {
      if (!shown || answered) return;
      const ms = performance.now() - shownAt;
      const right = shown.correct.includes(given);
      setAnswered({ given, right, ms });
      setResults((prev) => {
        const nextResults = { ...prev, [shown.mode]: withAnswer(prev[shown.mode] ?? {}, shown.caseId, right, ms) };
        write(RESULTS_KEY, nextResults);
        return nextResults;
      });
      if (right) setTimes((prev) => ({ ...prev, [shown.mode]: [...prev[shown.mode], ms] }));
    },
    [shown, answered, shownAt]
  );

  // A right answer moves on by itself.
  useEffect(() => {
    if (!answered?.right) return;
    const t = setTimeout(next, NEXT_AFTER_MS);
    return () => clearTimeout(t);
  }, [answered, next]);

  // Keys: AUF arrows, OLL numbers, Space / Enter for the next case after a wrong answer.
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
    if (shown.mode === "auf" && e.key in AUF_KEYS) {
      e.preventDefault();
      answer(AUF_KEYS[e.key]);
    } else if (shown.mode === "oll" && /^[1-9]$/.test(e.key)) {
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
    if (shown.correct.includes(id)) return "btn-secondary !bg-emerald-500/25 !text-emerald-200";
    if (id === answered.given) return "btn-secondary !bg-red-500/25 !text-red-200";
    return "btn-secondary opacity-40";
  };

  // Answer pictures: each case from the top, in the chosen colours — PLL with only the stickers
  // that tell it in colour, OLL with the top colour's.
  const pictures = useMemo(() => {
    const frame = frameForBottom(bottom);
    const map = new Map<string, string>();
    if (mode === "auf") return map;
    const ollMask = buildMask(CFOP_MASKS.oll, frame);
    for (const id of recogPool(mode, null)) {
      const p = mode === "oll" ? ollPicture(id, frame) : null;
      const q = mode === "pll" ? pllPicture(id, frame) : null;
      const state = p?.state ?? q?.state;
      if (state) map.set(id, renderSvg(state, { view: "top", frame, mask: q?.mask ?? ollMask, skin: skin ?? undefined, size: 80 }));
    }
    return map;
  }, [mode, bottom, skin]);

  // PLL and OLL: the names to choose from as buttons with the case's picture, across the page above
  // the cube. Before Start: PLL's selected cases (OLL's would be up to 57 — its are the case's group).
  const nameMode = shown?.mode ?? mode;
  const nameChoices = shown ? shown.choices : nameMode === "pll" ? playable : [];
  const nameButtons =
    nameMode !== "auf" && nameChoices.length > 0 ? (
      <div className="flex flex-wrap justify-center gap-1 sm:gap-1.5 max-w-5xl">
        {nameChoices.map((id, i) => (
          <button key={id} onMouseDown={noFocus} onClick={() => answer(id)} disabled={!shown} title={nameMode === "oll" && i < 9 ? `${id} (key ${i + 1})` : id} className={`${choiceClass(id)} flex flex-col items-center gap-0.5 p-0.5 sm:p-1.5 w-[2.9rem] sm:w-[4.25rem]`}>
            {pictures.get(id) && <span className="block size-8 sm:size-14 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: pictures.get(id)! }} />}
            <span className="text-[10px] sm:text-xs font-semibold">
{id}
            </span>
          </button>
        ))}
      </div>
    ) : undefined;

  const answerButtons = !shown ? null : shown.mode === "auf" ? (
    <div className="grid grid-cols-3 gap-1.5 w-48" aria-label="AUF">
      {(
        [
          ["U2", "↑", "col-start-2"],
          ["U", "←", "col-start-1"],
          ["U'", "→", "col-start-3"],
          ["", "↓", "col-start-2"],
        ] as const
      ).map(([a, arrow, col]) => (
        <button key={arrow} onMouseDown={noFocus} onClick={() => answer(a)} className={`${choiceClass(a)} ${col} text-sm py-2`} title={`${aufLabel(a)} (${arrow})`}>
          {arrow} <span className="font-mono">{aufLabel(a)}</span>
        </button>
      ))}
    </div>
  ) : null;

  // The answer, after a wrong one: the case from the top, as held.
  const topPicture = useMemo(
    () => (shown && answered && !answered.right ? renderSvg(shown.state, { view: "top", frame: shown.frame, skin: skin ?? undefined, mask: mask ?? undefined, size: 120 }) : null),
    [shown, answered, skin, mask]
  );
  const rightAnswer = shown ? (shown.mode === "auf" ? shown.correct.map(aufLabel).join(" or ") : shown.caseId) : "";

  const groups = useMemo(() => recogGroups(mode), [mode]);
  const selected = settings.selected[mode];
  const isOn = (id: string) => selected === null || selected.includes(id);
  const setOn = (ids: string[], on: boolean) => {
    const all = recogPool(mode, null);
    const now = new Set(selected ?? all);
    for (const id of ids) if (on) now.add(id);
    else now.delete(id);
    setSettings({ selected: { ...settings.selected, [mode]: now.size === all.length ? null : all.filter((id) => now.has(id)) } });
  };

  const modeResults = results[mode] ?? {};
  const withBack = mode === "auf" && settings.back;
  const threeD = settings.look === "3d" || withBack;

  return (
    <TrainerPanel
      // The space kept above the timer (so the result under the case doesn't shift it) is per mode: PLL's
      // answer buttons are much taller than AUF's case name. By the case shown — it changes a render
      // after the mode does.
      holdSequenceSpace
      sequenceSpaceKey={shown?.mode ?? mode}
      header={
        <PageBar
          title="Recognition"
          tabs={<Tabs label="What to recognise" items={RECOG_MODES.map((m) => ({ id: m, label: MODE_LABEL[m] }))} value={mode} onChange={(m) => {
                if (m === mode) return;
                stop();
                setSettings({ mode: m });
              }} />}
          right={
            <PageOptions>
              <BottomColourRow label="Colour down" value={bottom} onChange={(face) => setSettings({ bottom: face })} />
              <ChoiceRow
                label="The cube"
                items={[
                  { id: "3d", label: "3D", title: "In 3D from the same corner (not turnable)" },
                  { id: "2d", label: "2D", title: "A flat picture" },
                ]}
                value={settings.look}
                onChange={(look) => setSettings({ look })}
              />
              {mode === "auf" && <SwitchRow label="Back faces" hint="The cube from behind too (in 3D)" on={settings.back} onToggle={() => setSettings({ back: !settings.back })} />}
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
            <p className="text-sm text-gray-400">{mode === "oll" ? "Pick at least two cases of one group — a case is told from the others of its group" : "Pick at least two cases — a case is told from the others"}</p>
          ) : !shown ? (
            nameButtons ?? <p className="text-lg text-gray-300">{mode === "auf" ? "Which U turn before the algorithm?" : "Which OLL?"}</p>
          ) : shown.mode === "auf" ? (
            <>
              <p className="font-bold text-3xl text-white">{shown.caseId}</p>
              <p className="font-mono text-sm text-gray-300">{shown.alg}</p>
            </>
          ) : (
            nameButtons
          )}
        </div>
      }
      summary={
        answered && shown ? (
          <div className="flex items-center gap-3">
            {topPicture && <span className="shrink-0" dangerouslySetInnerHTML={{ __html: topPicture }} />}
            <p className={`text-sm font-mono tabular-nums ${answered.right ? "text-emerald-300" : "text-red-300"}`}>
              {answered.right ? "Right" : `It's ${rightAnswer}`} · {formatTimeMs(answered.ms)}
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
          : shown?.mode === "auf"
            ? "The U turn before this algorithm: ← U · → U' · ↑ U2 · ↓ none"
            : shown?.mode === "oll"
              ? `The same shape, told by the sides — keys 1–${Math.min(9, shown.choices.length)}`
              : null
      }
      controls={
        <div className="flex flex-col items-center gap-3">
          {!running && (
            <button onClick={() => setStarted(true)} disabled={!canStart} className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-40 transition-colors">
              <Play size={15} /> Start
            </button>
          )}
          {answerButtons}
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
      visualization={threeD ? "3D" : "iso"}
      dragInput="none"
      followGyro={false}
      backView={withBack ? "top-right" : "none"}
      cameraLatitude={CAMERA.latitude}
      cameraLongitude={CAMERA.longitude}
      cubeMask={mask}
      cubeOrientation={shown?.frame ?? null}
      cubeSkin={skin}
      timesMs={times[mode]}
      statsLabel={`${MODE_LABEL[mode]} recognition`}
      showAo12={false}
      layout="side"
      leftAside={
        <RecogCasePicker groups={groups} isOn={isOn} onChange={setOn} />
      }
      statsAside={
        <div className="panel p-4 h-full flex flex-col gap-2 text-xs overflow-auto">
          <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Results · {MODE_LABEL[mode]}</p>
          <table className="w-full font-mono tabular-nums">
            <thead>
              <tr className="text-gray-600 text-left">
                <th className="font-normal">Case</th>
                <th className="font-normal text-right">Right</th>
                <th className="font-normal text-right">Avg</th>
              </tr>
            </thead>
            <tbody>
              {recogPool(mode, null).map((id) => {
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

