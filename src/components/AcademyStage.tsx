/**
 * One stage of the first solve done on a case: the case is on the screen
 * (as a trainer's Recognize), a smart cube's turns move it, and the stage
 * is ticked off the moment it's done there. Without a smart cube it's done
 * on the user's own cube and ticked off by hand.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, Check, Dumbbell, RefreshCw } from "lucide-react";
import { type State, applyMoves } from "@wodzik/cubecore/core";
import { FIRST_SOLVE, type PathItem, type PathStage, stageAlgorithms } from "../data/academyPath";
import { renderInline } from "./GuidePage";
import { itemDone, nextItem, stageCase, stageDone } from "../logic/academyPath";
import { WHITE_DOWN } from "../logic/heldAs";
import { timerTime } from "../logic/timerState";
import { useSmartCube } from "../hooks/useSmartCube";
import { useCaseViewPrefs } from "../hooks/useCaseViewPrefs";
import { useCubeViewRefs } from "../hooks/useCubeViewRefs";
import { markPathDone, useAcademyProgress } from "../services/academyProgress";
import { TrainerPanel } from "./TrainerPanel";

/** The note that this cube isn't the one in the user's hands, once read. */
const NOTE_READ_KEY = "nact_academy_stage_note_read";
function noteRead(): boolean {
  try {
    return localStorage.getItem(NOTE_READ_KEY) === "true";
  } catch {
    return false;
  }
}

interface AcademyStageProps {
  stage: PathStage;
  header: ReactNode;
  onOpenGuide: (guideId: string, section: string) => void;
  onDrill: (lessonId: string, stepId: string) => void;
  onOpen: (item: PathItem) => void;
  /** Something is over the page: turns aren't taken. */
  paused?: boolean;
}

export function AcademyStage({ stage, header, onOpenGuide, onDrill, onOpen, paused = false }: AcademyStageProps) {
  const { cubeRef, flatCubeRef, view } = useCubeViewRefs();
  const viewPrefs = useCaseViewPrefs(false, "academy");
  const progress = useAcademyProgress();
  const [round, setRound] = useState(0);
  const start = useMemo(() => stageCase(stage.id, WHITE_DOWN), [stage.id, round]); // eslint-disable-line react-hooks/exhaustive-deps -- round: another case
  const stateRef = useRef<State>(start);
  const [times, showTimes] = useState<{ start: number | null; end: number | null }>({ start: null, end: null });
  /** This visit's times for the stage. */
  const [solved, setSolved] = useState<number[]>([]);
  // The ref is what the next move reads: two can come before the page is drawn again.
  const timesRef = useRef(times);
  const setTimes = useCallback((next: typeof times) => {
    timesRef.current = next;
    showTimes(next);
  }, []);
  const [read, setRead] = useState(noteRead);
  const confirmRead = () => {
    setRead(true);
    try {
      localStorage.setItem(NOTE_READ_KEY, "true");
    } catch {
      // Storage off: read for this visit.
    }
  };

  useEffect(() => {
    stateRef.current = start;
    setTimes({ start: null, end: null });
    view.setState(start);
  }, [start, view, setTimes]);

  const cube = useSmartCube({
    onMove: (move, timestamp) => {
      if (!readRef.current || pausedRef.current) return; // the note, or the tour, is still over the cube
      if (timesRef.current.end !== null) return; // done: the next turns belong to the next case
      stateRef.current = applyMoves(stateRef.current, move);
      view.addMove(move);
      const startedAt = timesRef.current.start ?? timestamp;
      if (stageDone(stage.id, stateRef.current, WHITE_DOWN)) {
        setTimes({ start: startedAt, end: timestamp });
        setSolved((all) => [...all, timestamp - startedAt]);
        markPathDone(stage.id);
      } else if (timesRef.current.start === null) setTimes({ start: startedAt, end: null });
    },
  });

  // Only a connected cube turns this one: without it there's nothing to explain yet.
  const noteShown = cube.connected && !read;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const readRef = useRef(!noteShown);
  readRef.current = !noteShown;

  const another = useCallback(() => setRound((r) => r + 1), []);
  const done = itemDone(stage, progress);
  const justDone = times.end !== null;
  const next = nextItem(progress, stage);
  const number = FIRST_SOLVE.indexOf(stage) + 1;

  const hintText = justDone
    ? "Done on this one. Try another, or go on."
    : !cube.connected
      ? "Connect a smart cube to do it here — or do it on your own cube and tick it off"
      : times.start === null
        ? `Hold your cube white down${stage.rule ? ", yellow up" : ""}, green in front. Your turns move this one.`
        : null;

  return (
    <TrainerPanel
      layout="side"
      header={header}
      moves={[]}
      progress={null}
      sequenceContent={
        <div className="flex flex-col items-center gap-1.5 max-w-2xl mx-auto text-center">
          <p className="text-base sm:text-lg font-semibold text-gray-100 leading-snug">{stage.goal}</p>
          {/* A stage with a rule is done with one algorithm: it's given, the step is using it on whatever comes. */}
          {stage.rule &&
            stageAlgorithms(stage).map((a) => (
              <p key={a.id} className="text-sm text-gray-300">
                {stage.algorithm}: <span className="font-mono font-semibold text-white whitespace-nowrap">{a.alg}</span>
              </p>
            ))}
        </div>
      }
      centerTop={
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
            Step {number} of {FIRST_SOLVE.length}
          </p>
          <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white">{stage.title}</h2>
          <span className={`flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md ${done ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.06] text-gray-300"}`}>
            {done ? (
              <>
                <Check size={12} strokeWidth={3} /> done
              </>
            ) : (
              "not done yet"
            )}
          </span>
          <div className="flex flex-wrap justify-center gap-1.5 mt-1">
            <button onClick={() => onOpenGuide(stage.guide.id, stage.guide.section)} className="btn-secondary text-xs" title="The guide's section on this step">
              <BookOpen size={13} /> How it's done
            </button>
            {stage.drill && (
              <button onClick={() => onDrill(stage.drill!.lessonId, stage.drill!.stepId)} className="btn-secondary text-xs" title="Its cases one at a time, with the moves shown">
                <Dumbbell size={13} /> Drill its cases
              </button>
            )}
          </div>
          {stage.rule && (
            <ul className="flex flex-col gap-1 mt-1 max-w-sm text-left text-[13px] text-gray-300 leading-snug">
              {stage.rule.map((line, i) => (
                <li key={line} className={i === 0 ? "text-gray-400" : "pl-3 border-l border-white/15"}>
                  {renderInline(line)}
                </li>
              ))}
            </ul>
          )}
        </div>
      }
      time={timerTime(times.start, times.end, times.start !== null && times.end === null)}
      timerState={justDone ? "solved" : times.start !== null ? "solving" : "idle"}
      hintText={hintText}
      controls={
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={another} className="btn-secondary text-xs">
            <RefreshCw size={13} /> Another case
          </button>
          {!cube.connected && (
            <button onClick={() => markPathDone(stage.id, !done)} className={done ? "btn-secondary text-xs" : "btn-primary text-xs"}>
              <Check size={13} /> {done ? "Not done after all" : "I did it on my cube"}
            </button>
          )}
          {done && next && (
            <button onClick={() => onOpen(next)} className="btn-primary text-xs">
              Next: {next.title} <ArrowRight size={13} />
            </button>
          )}
        </div>
      }
      cubeOverlay={
        noteShown ? (
          <div className="flex flex-col items-center gap-3 px-6 text-center max-w-sm">
            <p className="text-base font-bold text-white">This cube isn't the one in your hands</p>
            <p className="text-sm text-gray-300 leading-relaxed">
              The stickers here won't match yours, and that's fine. Watch this cube and turn yours: turning your <strong className="text-white">white</strong> face turns the white face
              here, your green one the green one, and so on.
            </p>
            <p className="text-sm text-gray-300 leading-relaxed">Hold yours the same way: white down, green in front.</p>
            <button onClick={confirmRead} className="btn-primary text-xs">
              <Check size={13} /> Got it
            </button>
          </div>
        ) : undefined
      }
      cubeRef={cubeRef}
      visualization="3D"
      cubeOrientation={WHITE_DOWN}
      hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
      hintFaceletsElevation={viewPrefs.hintElevation}
      backView={viewPrefs.backView}
      flatCubeRef={flatCubeRef}
      showFlatView={viewPrefs.flatView}
      viewPrefs={viewPrefs}
      cameraLatitude={35}
      cameraLongitude={30}
      cubeSetupAlg=""
      timesMs={solved}
      statsLabel={`This visit — ${stage.title}`}
      showAo12={false}
    />
  );
}
