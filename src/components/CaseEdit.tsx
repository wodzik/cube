/**
 * CaseEdit — modal editor for a single algorithm case.
 *
 * Lets the user: change which variant is default, edit variant name/alg/
 * YouTube URL, add a new variant, clear a variant's times, delete a
 * non-default variant. A built-in case's own algorithms are read-only (only
 * the default choice and your times are yours); variants you add to it are
 * fully yours; the case itself is hidden rather than deleted. The preview cube updates live as the selected
 * variant's algorithm is edited.
 *
 * onSave receives the fully updated AlgorithmCase — the caller persists it
 * via caseList(…).update().
 *
 * Prev/next navigation (header chevrons + ←/→ keys) jumps to the adjacent
 * case in the caller's list. Like Cancel, it DISCARDS unsaved edits — the
 * caller remounts this component (key= the case name) with the new case.
 * Arrow keys are ignored while typing in an input or while a sub-modal
 * (variant test / playback) is open.
 */

import { useEffect, useMemo, useState, useRef } from "react";
import { useModalLayer } from "../hooks/useModalLayer";
import { X, Star, Trash2, Plus, Check, ChevronLeft, ChevronRight, RotateCcw, ExternalLink, Play, Video, ChevronDown, Eye, EyeOff, GraduationCap } from "lucide-react";
import type { AlgorithmCase, AlgorithmVariant, AlgGroup, DisplayConfig } from "../types/algorithm";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";
import { AlgWindow, type AlgWindowTab } from "./AlgWindow";
import { DisplayConfigFields } from "./DisplayConfigFields";
import { formatTime } from "../logic/statistics";
import { algCost, byCost } from "../logic/algCost";
import { MY_ALGS, OTHER_ALGS, isMyAlg, splitMyAlgs } from "../logic/myAlgs";
import { noteTried, triedAlgs } from "../services/triedAlgs";
import { ListHeading } from "./ListHeading";
import { CostMark } from "./CostMark";
import { costRuleOf } from "../services/algCostRule";
import { useTurningHand } from "../hooks/useTurningHand";
import { useCostWeights } from "../hooks/useCostWeights";
import { resolveStickeringProps } from "../services/algGroupRegistry";

interface CaseEditProps {
  case_: AlgorithmCase;
  group: AlgGroup;
  /** The group's (or subgroup's) resolved display config — the baseline this case's Advanced section can override. */
  groupDisplayConfig: DisplayConfig;
  onSave: (updated: AlgorithmCase) => void;
  onClose: () => void;
  /**
   * Persist WITHOUT closing the modal — the star (set-default) click saves
   * immediately through this, so a changed default is never lost to a
   * forgotten Save. Persists the current draft (committed edits + added
   * variants), not just the flag: the starred variant may BE a just-added
   * one, so the draft and the flag can't be split.
   */
  onAutoSave?: (updated: AlgorithmCase) => void;
  /** Deletes the whole case (not just a variant) — for a built-in case, hides it. Omit to hide the affordance. */
  onDelete?: () => void;
  /** Shows a hidden (built-in) case again. */
  onShow?: () => void;
  /** Jump to the previous case in the list (undefined = at the start). */
  onPrev?: () => void;
  /** Jump to the next case in the list (undefined = at the end). */
  onNext?: () => void;
  /** Shown between the chevrons as "index+1/total". */
  position?: { index: number; total: number };
  /** To learn (GLOSSARY): whether the case is on the list, and putting it on or taking it off by hand. Omit to hide it. */
  toLearn?: { on: boolean; set: (on: boolean) => void };
}

interface NewVariantForm {
  name: string;
  alg: string;
  youtubeUrl: string;
}

const EMPTY_FORM: NewVariantForm = { name: "", alg: "", youtubeUrl: "" };

const inputClass =
  "w-full bg-gray-950/60 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[var(--accent)] transition-colors";

export function CaseEdit({ case_, group, groupDisplayConfig, onSave, onClose, onAutoSave, onDelete, onShow, onPrev, onNext, position, toLearn }: CaseEditProps) {
  const [variants, setVariants] = useState<AlgorithmVariant[]>(() => structuredClone(case_.algList));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBuf, setEditBuf] = useState<Partial<AlgorithmVariant>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newForm, setNewForm] = useState<NewVariantForm>(EMPTY_FORM);
  const [confirmClearId, setConfirmClearId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteCase, setConfirmDeleteCase] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(case_.displayConfigOverride));
  const [overrideEnabled, setOverrideEnabled] = useState(Boolean(case_.displayConfigOverride));
  const [overrideDraft, setOverrideDraft] = useState<DisplayConfig>(() => ({ ...groupDisplayConfig, ...case_.displayConfigOverride }));
  const resolvedConfig: DisplayConfig = overrideEnabled ? overrideDraft : groupDisplayConfig;
  // The picked variant's window (AlgWindow, stacked above this modal), opened on
  // "Watch" (show me how) or "Try" (before you set it as default) — for its
  // CURRENT draft algorithm, including unsaved edits.
  const [algWindow, setAlgWindow] = useState<{ variant: AlgorithmVariant; tab: AlgWindowTab } | null>(null);

  useEffect(() => {
    if (!onPrev && !onNext) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (algWindow) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft" && onPrev) {
        e.preventDefault();
        onPrev();
      } else if (e.key === "ArrowRight" && onNext) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onPrev, onNext, algWindow]);

  // Escape closes the innermost open thing first: a sub-modal is on the modal
  // stack above this one (it gets the Escape); an in-progress inline edit/add
  // form is cancelled rather than losing the whole case's draft; only then
  // does Escape close this modal.
  const cardRef = useRef<HTMLDivElement>(null);
  useModalLayer(() => {
    if (editingId) {
      cancelEdit();
    } else if (showAddForm) {
      setShowAddForm(false);
      setNewForm(EMPTY_FORM);
    } else {
      onClose();
    }
  }, cardRef);

  const defaultVariant = variants.find((v) => v.isDefault) ?? variants[0];
  const hand = useTurningHand();
  useCostWeights(); // costs anew when the weights change
  const costRule = useMemo(() => costRuleOf(group), [group]);
  // The order the editor opened with (the default on top, then easiest first): a row stays where it is while the
  // default is changed or an algorithm edited — it'd jump from under the pointer. What's added goes last.
  const [order] = useState(() => byCost(variants, costRule, hand).map((v) => v.id));
  const place = (v: AlgorithmVariant) => {
    const at = order.indexOf(v.id);
    return at < 0 ? Infinity : at;
  };
  const listed = variants.map((v, i) => ({ v, i })).sort((a, b) => place(a.v) - place(b.v) || a.i - b.i).map((x) => x.v);
  // My algs on top, a line, the rest of the set — by what was mine when the editor opened, for the same reason.
  const [mineIds] = useState(() => {
    const tried = triedAlgs(group, case_.name);
    return variants.filter((v) => isMyAlg(case_, v, tried)).map((v) => v.id);
  });
  const [defaultId] = useState(defaultVariant?.id);
  const parts = splitMyAlgs(listed, (v) => mineIds.includes(v.id) || (!!case_.builtIn && mineIds.length > 0 && !order.includes(v.id)), (v) => v.id === defaultId);
  const previewAlg = editingId === defaultVariant?.id ? (editBuf.alg ?? defaultVariant.alg) : (defaultVariant?.alg ?? "");
  const cleanPreviewAlg = previewAlg.replace(/[()]/g, "").replace(/\s+/g, " ").trim();

  function setDefault(id: string) {
    const next = variants.map((v) => ({ ...v, isDefault: v.id === id }));
    setVariants(next);
    onAutoSave?.({ ...case_, algList: next, displayConfigOverride: overrideEnabled ? overrideDraft : undefined });
  }

  function startEdit(v: AlgorithmVariant) {
    setEditingId(v.id);
    setEditBuf({ name: v.name, alg: v.alg, youtubeUrl: v.youtubeUrl ?? "" });
  }

  function commitEdit() {
    if (!editingId) return;
    setVariants((vs) => vs.map((v) => (v.id === editingId ? { ...v, ...editBuf } : v)));
    setEditingId(null);
    setEditBuf({});
  }

  function cancelEdit() {
    setEditingId(null);
    setEditBuf({});
  }

  function clearTimes(id: string) {
    if (confirmClearId !== id) {
      setConfirmClearId(id);
      return;
    }
    setVariants((vs) => vs.map((v) => (v.id === id ? { ...v, times: [], ao5: null, ao12: null, ao100: null, bestTime: null } : v)));
    setConfirmClearId(null);
  }

  function deleteVariant(id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setVariants((vs) => vs.filter((v) => v.id !== id));
    setConfirmDeleteId(null);
  }

  function addVariant() {
    if (!newForm.name.trim() || !newForm.alg.trim()) return;
    const v: AlgorithmVariant = {
      id: `u-${Date.now().toString(36)}`,
      name: newForm.name.trim(),
      alg: newForm.alg.trim(),
      isDefault: false,
      youtubeUrl: newForm.youtubeUrl.trim() || undefined,
      times: [],
      ao5: null,
      ao12: null,
      ao100: null,
      bestTime: null,
      learningStatus: "not-started",
    };
    setVariants((vs) => [...vs, v]);
    setNewForm(EMPTY_FORM);
    setShowAddForm(false);
  }

  function handleSave() {
    onSave({ ...case_, algList: variants, displayConfigOverride: overrideEnabled ? overrideDraft : undefined });
  }

  const variantRow = (v: AlgorithmVariant) => (
    <VariantRow
      key={v.id}
      variant={v}
      cost={algCost(v.alg, costRule, hand)}
      isEditing={editingId === v.id}
      editBuf={editBuf}
      isConfirmClear={confirmClearId === v.id}
      isConfirmDelete={confirmDeleteId === v.id}
      canDelete={variants.length > 1}
      mine={!!case_.builtIn && !v.builtIn}
      onSetDefault={() => setDefault(v.id)}
      onStartEdit={() => startEdit(v)}
      onCommitEdit={commitEdit}
      onCancelEdit={cancelEdit}
      onEditBufChange={(patch) => setEditBuf((b) => ({ ...b, ...patch }))}
      onClearTimes={() => clearTimes(v.id)}
      onDelete={() => deleteVariant(v.id)}
      onTest={() => setAlgWindow({ variant: v, tab: "try" })}
      onPlayback={() => setAlgWindow({ variant: v, tab: "watch" })}
    />
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" className="outline-none bg-gray-900 border border-white/10 rounded-2xl shadow-2xl shadow-black/60 w-full max-w-2xl max-h-full flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <div>
            <h2 className="text-white font-semibold text-base">{case_.name}</h2>
            <p className="text-gray-500 text-xs mt-0.5">{case_.category}</p>
          </div>
          <div className="flex items-center gap-0.5">
            {toLearn && (
              <button
                onClick={() => toLearn.set(!toLearn.on)}
                aria-pressed={toLearn.on}
                title={toLearn.on ? "On your To learn list — take it off" : "Put it on your To learn list"}
                className={`mr-1.5 flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  toLearn.on ? "bg-sky-600 text-white" : "bg-white/[0.04] text-gray-400 hover:text-gray-200"
                }`}
              >
                <GraduationCap size={12} /> To learn
              </button>
            )}
            {(onPrev || onNext) && (
              <>
                <button
                  onClick={onPrev}
                  disabled={!onPrev}
                  title="Previous algorithm (←)"
                  className="p-1.5 text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
                >
                  <ChevronLeft size={18} />
                </button>
                {position && (
                  <span className="text-[10px] text-gray-600 font-mono tabular-nums select-none">
                    {position.index + 1}/{position.total}
                  </span>
                )}
                <button
                  onClick={onNext}
                  disabled={!onNext}
                  title="Next algorithm (→)"
                  className="p-1.5 text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
                <div className="w-px h-5 bg-white/10 mx-1.5" />
              </>
            )}
            <button onClick={onClose} className="p-1.5 text-gray-500 hover:text-gray-200 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="hidden sm:flex flex-col items-center gap-3 p-5 border-r border-white/[0.06] w-44 shrink-0">
            <div className="w-36 h-36 rounded-xl overflow-hidden bg-gray-950/50">
              <AlgCaseVisualisation
                alg={cleanPreviewAlg}
                setup={case_.setup}
                visualization={resolvedConfig.cubeVisualization}
                cameraLatitude={resolvedConfig.cameraLatitude}
                cameraLongitude={resolvedConfig.cameraLongitude}
                {...resolveStickeringProps(resolvedConfig.stickering)}
                className="size-full"
              />
            </div>
            <p className="text-[10px] text-gray-500 text-center leading-tight font-mono break-all">{previewAlg || "—"}</p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {parts ? (
              <>
                <ListHeading>{MY_ALGS}</ListHeading>
                {parts.mine.map(variantRow)}
                <ListHeading line>{OTHER_ALGS}</ListHeading>
                {parts.others.map(variantRow)}
              </>
            ) : (
              listed.map(variantRow)
            )}

            {showAddForm ? (
              <div className="border border-white/10 rounded-xl p-3 space-y-2">
                <p className="text-xs text-gray-400 font-medium">New variant</p>
                <input
                  type="text"
                  placeholder="Name"
                  value={newForm.name}
                  onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Algorithm (e.g. R U R' U')"
                  value={newForm.alg}
                  onChange={(e) => setNewForm((f) => ({ ...f, alg: e.target.value }))}
                  className={`${inputClass} font-mono`}
                />
                <input
                  type="url"
                  placeholder="YouTube URL (optional)"
                  value={newForm.youtubeUrl}
                  onChange={(e) => setNewForm((f) => ({ ...f, youtubeUrl: e.target.value }))}
                  className={inputClass}
                />
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => {
                      setShowAddForm(false);
                      setNewForm(EMPTY_FORM);
                    }}
                    className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-300 transition-colors"
                  >
                    Cancel
                  </button>
                  <button onClick={addVariant} disabled={!newForm.name.trim() || !newForm.alg.trim()} className="btn-primary py-1.5">
                    <Plus size={13} /> Add
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowAddForm(true)}
                className="w-full flex items-center justify-center gap-1.5 py-2 text-sm text-gray-600 hover:text-gray-300 border border-dashed border-white/10 hover:border-white/20 rounded-xl transition-colors"
              >
                <Plus size={14} /> Add variant
              </button>
            )}

            <div className="border-t border-white/[0.06] pt-3">
              <button
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-gray-300 transition-colors"
              >
                <ChevronDown size={12} className={`transition-transform ${advancedOpen ? "" : "-rotate-90"}`} />
                Advanced{overrideEnabled ? " (overriding group display)" : ""}
              </button>

              {advancedOpen && (
                <div className="mt-2 border border-white/10 rounded-xl p-3 space-y-3">
                  <label className="flex items-center gap-2 text-xs text-gray-300">
                    <input
                      type="checkbox"
                      checked={overrideEnabled}
                      onChange={(e) => setOverrideEnabled(e.target.checked)}
                      className="w-3.5 h-3.5 rounded cursor-pointer"
                      style={{ accentColor: "var(--accent)" }}
                    />
                    Override this case's display (e.g. mask specific slots, different camera)
                  </label>
                  {overrideEnabled && <DisplayConfigFields config={overrideDraft} onChange={setOverrideDraft} />}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-white/[0.06]">
          <div>
            {case_.builtIn && case_.hidden && onShow ? (
              <button onClick={onShow} className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl text-gray-400 hover:text-gray-100 transition-colors" title="Show this case in its list again">
                <Eye size={14} /> Show case
              </button>
            ) : case_.builtIn && onDelete ? (
              <button
                onClick={onDelete}
                className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl text-gray-500 hover:text-gray-200 transition-colors"
                title="Built-in cases can't be deleted — hide it from the list (Show hidden brings it back)"
              >
                <EyeOff size={14} /> Hide case
              </button>
            ) : onDelete && (
              <button
                onClick={() => {
                  if (!confirmDeleteCase) {
                    setConfirmDeleteCase(true);
                    return;
                  }
                  onDelete();
                }}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl transition-colors ${
                  confirmDeleteCase ? "text-red-400 bg-red-500/10" : "text-gray-500 hover:text-red-400"
                }`}
              >
                <Trash2 size={14} /> {confirmDeleteCase ? "Click again to delete case" : "Delete case"}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors">
              Cancel
            </button>
            <button onClick={handleSave} className="btn-primary">
              <Check size={14} /> Save
            </button>
          </div>
        </div>
      </div>

      {algWindow && (
        <AlgWindow
          title={case_.name}
          subtitle={algWindow.variant.name}
          alg={algWindow.variant.alg}
          caseSetup={case_.setup}
          tab={algWindow.tab}
          onTried={() => noteTried(group, case_.name, algWindow.variant.alg)}
          camera={{ latitude: resolvedConfig.cameraLatitude, longitude: resolvedConfig.cameraLongitude }}
          {...resolveStickeringProps(resolvedConfig.stickering)}
          onClose={() => setAlgWindow(null)}
        />
      )}
    </div>
  );
}

// ─── VariantRow ───

interface VariantRowProps {
  variant: AlgorithmVariant;
  /** Its execution cost; null: none to give. */
  cost: number | null;
  isEditing: boolean;
  editBuf: Partial<AlgorithmVariant>;
  isConfirmClear: boolean;
  isConfirmDelete: boolean;
  canDelete: boolean;
  /** Your own variant on a built-in case. */
  mine?: boolean;
  onSetDefault: () => void;
  onStartEdit: () => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onEditBufChange: (patch: Partial<AlgorithmVariant>) => void;
  onClearTimes: () => void;
  onDelete: () => void;
  onTest: () => void;
  onPlayback: () => void;
}

function VariantRow({
  variant,
  isEditing,
  editBuf,
  isConfirmClear,
  isConfirmDelete,
  canDelete,
  mine,
  cost,
  onSetDefault,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  onEditBufChange,
  onClearTimes,
  onDelete,
  onTest,
  onPlayback,
}: VariantRowProps) {
  return (
    <div
      className="rounded-xl border transition-colors"
      style={
        variant.isDefault
          ? { borderColor: "rgba(99,102,241,0.35)", background: "rgba(99,102,241,0.06)" }
          : { borderColor: "rgba(255,255,255,0.06)", background: "rgba(255,255,255,0.02)" }
      }
    >
      {isEditing ? (
        <div className="p-3 space-y-2">
          <input
            type="text"
            value={editBuf.name ?? ""}
            onChange={(e) => onEditBufChange({ name: e.target.value })}
            placeholder="Variant name"
            className={inputClass}
          />
          <input
            type="text"
            value={editBuf.alg ?? ""}
            onChange={(e) => onEditBufChange({ alg: e.target.value })}
            placeholder="Algorithm"
            className={`${inputClass} font-mono`}
          />
          <input
            type="url"
            value={(editBuf.youtubeUrl as string) ?? ""}
            onChange={(e) => onEditBufChange({ youtubeUrl: e.target.value })}
            placeholder="YouTube URL (optional)"
            className={inputClass}
          />
          <div className="flex justify-end gap-2">
            <button onClick={onCancelEdit} className="px-3 py-1 text-xs text-gray-500 hover:text-gray-300 transition-colors">
              Cancel
            </button>
            <button onClick={onCommitEdit} className="flex items-center gap-1 px-3 py-1 text-xs btn-primary">
              <Check size={11} /> Done
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2 p-3">
          <button
            onClick={onSetDefault}
            title={variant.isDefault ? "Default variant" : "Set as default (saves immediately)"}
            className={`mt-0.5 shrink-0 transition-colors ${variant.isDefault ? "text-amber-400" : "text-gray-700 hover:text-amber-500"}`}
          >
            <Star size={14} fill={variant.isDefault ? "currentColor" : "none"} />
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {/* Its name opens how it's done. The algorithm's text under it doesn't: that is selected, to copy it. */}
              <button onClick={onPlayback} title="Show how to perform this algorithm" className="min-w-0 text-left text-sm text-white font-medium truncate hover:underline">
                {variant.name}
              </button>
              {mine && <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider text-sky-300/80">yours</span>}
              {cost !== null && <CostMark cost={cost} />}
              {variant.youtubeUrl && (
                <a
                  href={variant.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-600 hover:text-red-400 transition-colors shrink-0"
                  title="Watch on YouTube"
                >
                  <ExternalLink size={11} />
                </a>
              )}
            </div>
            <p className="text-xs text-gray-400 font-mono mt-0.5 break-all leading-relaxed">{variant.alg}</p>
            {variant.times.length > 0 && (
              <div className="flex items-center gap-3 mt-1.5 text-[10px] text-gray-500">
                <span>
                  {variant.times.length} solve{variant.times.length !== 1 ? "s" : ""}
                </span>
                {variant.bestTime !== null && (
                  <span>
                    PB <span className="text-emerald-400">{formatTime(variant.bestTime)}</span>
                  </span>
                )}
                {variant.ao5 !== null && (
                  <span>
                    Ao5 <span style={{ color: "var(--accent-bright)" }}>{formatTime(variant.ao5)}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={onPlayback}
              className="p-1.5 text-gray-600 hover:text-white transition-colors"
              title="Show how to perform this algorithm"
            >
              <Video size={13} />
            </button>
            <button
              onClick={onTest}
              className="p-1.5 text-gray-600 hover:text-emerald-400 transition-colors"
              title="Test this variant with your cube (attempts won't be saved)"
            >
              <Play size={13} />
            </button>
            {!variant.builtIn && (
              <button onClick={onStartEdit} className="p-1.5 text-gray-600 hover:text-gray-300 transition-colors" title="Edit variant">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
            )}

            {variant.times.length > 0 && (
              <button
                onClick={onClearTimes}
                className={`p-1.5 transition-colors ${isConfirmClear ? "text-amber-400 hover:text-amber-300" : "text-gray-700 hover:text-amber-500"}`}
                title={isConfirmClear ? "Click again to confirm" : "Clear times"}
              >
                <RotateCcw size={13} />
              </button>
            )}

            {canDelete && !variant.isDefault && !variant.builtIn && (
              <button
                onClick={onDelete}
                className={`p-1.5 transition-colors ${isConfirmDelete ? "text-red-400 hover:text-red-300" : "text-gray-700 hover:text-red-500"}`}
                title={isConfirmDelete ? "Click again to delete" : "Delete variant"}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
