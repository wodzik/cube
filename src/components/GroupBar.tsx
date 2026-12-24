/**
 * GroupBar — the page's bar (PageBar) of Practice → Algorithms and Time
 * Attack: the category, the groups in it, and — in a group with subgroups —
 * those, all read from services/algGroupRegistry.
 *
 * Algorithms passes `managementEnabled` (create/import/export/settings/delete
 * live there); Attack renders the same bar read-only.
 */

import { usePuzzle } from "../hooks/usePuzzle";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Plus, Upload, Settings } from "lucide-react";
import {
  listPuzzleGroups,
  listGroups,
  groupPuzzle,
  isAttackAvailable,
  createGroup,
  importGroup,
  exportGroup,
  duplicateGroup,
  deleteGroup,
  updateGroupMeta,
  resolveDisplayConfig,
  resolveStickeringProps,
} from "../services/algGroupRegistry";
import type { AlgGroupMeta, AlgCategory, DisplayConfig } from "../types/algorithm";
import { GroupSettingsModal } from "./GroupSettingsModal";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";
import { ActionRow, PageOptions } from "./OptionRows";
import { PageBar } from "./PageBar";
import { Pills, Tabs, pillClass } from "./Tabs";

interface GroupBarProps {
  title: string;
  activeId: string;
  onSelect: (id: string) => void;
  managementEnabled?: boolean;
  /** Attack-mode filtering: for a subgroup-less group, only show it with availableInAttack !== false; for a group with subgroups, only show it when at least one subgroup opts in (see AlgSubgroup.availableInAttack). */
  attackContext?: boolean;
  /** The page's own controls, at the right end. */
  right?: ReactNode;
  /** The page's own rows in the Options window, above the group ones. */
  options?: ReactNode;
  /** In a group with subgroups, one of them open: the subgroups to switch between, and the way back to all of them. */
  subgroups?: { items: { id: string; name: string }[]; activeId: string; onOpen: (id: string) => void; onBack: () => void };
}

/** Fixed display order — not a general user-extensible taxonomy, just the 3 folders the group-tab row is split into. */
const CATEGORIES: AlgCategory[] = ["CFOP", "Roux", "Other", "Blind"];
/** The 2x2 has the one folder, its own. */
const POCKET_CATEGORIES: AlgCategory[] = ["2x2"];

function groupCategory(g: AlgGroupMeta | undefined): AlgCategory {
  return g?.category ?? "Other";
}

function downloadJson(filename: string, json: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function GroupBar({ title, activeId, onSelect, managementEnabled = false, attackContext = false, right, options, subgroups }: GroupBarProps) {
  // The puzzle the app is on: its groups only.
  const puzzle = usePuzzle();
  const ownCategories = puzzle === "2x2" ? POCKET_CATEGORIES : CATEGORIES;
  const [allGroups, setAllGroups] = useState<AlgGroupMeta[]>(() => listPuzzleGroups(puzzle));
  const groups = attackContext ? allGroups.filter(isAttackAvailable) : allGroups;
  const categories = attackContext ? ownCategories.filter((c) => groups.some((g) => groupCategory(g) === c)) : ownCategories;
  const [selectedCategory, setSelectedCategory] = useState<AlgCategory>(() => groupCategory(allGroups.find((g) => g.id === activeId)));
  const [settingsFor, setSettingsFor] = useState<AlgGroupMeta | "new" | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // The active group can change from outside a category-tab click (a fresh
  // page mount, a group getting deleted and falling back to another one) —
  // keep the category row in sync with wherever activeId actually landed.
  useEffect(() => {
    const cat = groupCategory(allGroups.find((g) => g.id === activeId));
    setSelectedCategory((prev) => (prev === cat ? prev : cat));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const refresh = () => setAllGroups(listPuzzleGroups(puzzle));

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const id = importGroup(text, file.name.replace(/\.json$/i, ""), selectedCategory);
      // A file exported on the other puzzle names a folder this one doesn't have: it goes in the open one.
      if (groupPuzzle(listGroups().find((g) => g.id === id)) !== puzzle) updateGroupMeta(id, { category: selectedCategory });
      refresh();
      onSelect(id);
      setImportError(null);
    } catch {
      setImportError(`Couldn't import "${file.name}" — not a recognised JSON file.`);
      setTimeout(() => setImportError(null), 4000);
    }
  };

  const handleExport = (g: AlgGroupMeta) => {
    downloadJson(`${g.id}.json`, exportGroup(g.id));
  };

  const handleDuplicate = (g: AlgGroupMeta) => {
    const id = duplicateGroup(g.id);
    refresh();
    setSettingsFor(null);
    onSelect(id);
  };

  const handleDelete = (id: string) => {
    if (!deleteGroup(id)) return;
    refresh();
    setSettingsFor(null);
    if (id === activeId) {
      const next = listPuzzleGroups(puzzle)[0];
      if (next) onSelect(next.id);
    }
  };

  const handleSaveSettings = (
    name: string,
    displayConfig: DisplayConfig,
    hasSubgroups: boolean,
    previewAlg: string,
    availableInAttack: boolean,
    category: AlgCategory
  ) => {
    if (settingsFor === "new") {
      const id = createGroup(name, displayConfig, hasSubgroups, previewAlg, category);
      // availableInAttack is meaningless for a subgroup-having group — see AlgSubgroup.availableInAttack.
      if (!hasSubgroups) updateGroupMeta(id, { availableInAttack });
      refresh();
      onSelect(id);
    } else if (settingsFor) {
      const patch: Partial<AlgGroupMeta> = { name, displayConfig, previewAlg, category };
      if (!settingsFor.hasSubgroups) patch.availableInAttack = availableInAttack;
      updateGroupMeta(settingsFor.id, patch);
      refresh();
    }
    setSettingsFor(null);
  };

  const visibleGroups = groups.filter((g) => groupCategory(g) === selectedCategory);

  const openCategory = (c: AlgCategory) => {
    setSelectedCategory(c);
    // The active group stays selected across a category switch
    // (so its content keeps showing while you browse), UNLESS
    // it isn't even in the category you just switched to — then
    // jump to that category's first group instead of leaving a
    // stale, unrelated group's content on screen with no visible
    // tab to explain it.
    if (groupCategory(allGroups.find((g) => g.id === activeId)) !== c) {
      const first = groups.find((g) => groupCategory(g) === c);
      if (first) onSelect(first.id);
    }
  };

  return (
    <>
      <PageBar
        title={title}
        tabs={categories.length > 1 && <Tabs label="Category" items={categories.map((c) => ({ id: c, label: c }))} value={selectedCategory} onChange={openCategory} />}
        right={
          <>
            {right}
            {(options || managementEnabled) && (
              <PageOptions>
                {options}
                {managementEnabled && (
                  <div className={options ? "mt-1.5 pt-1.5 border-t border-white/[0.06]" : ""}>
                    <ActionRow icon={<Plus size={14} />} label="New group" onClick={() => setSettingsFor("new")} />
                    <ActionRow icon={<Upload size={14} />} label="Import a group (JSON)" onClick={() => fileInputRef.current?.click()} />
                  </div>
                )}
              </PageOptions>
            )}
          </>
        }
      >
        <div className="nav-scroll flex items-center gap-1 max-w-full overflow-x-auto" role="group" aria-label="Group">
          {visibleGroups.map((g) => (
            <div key={g.id} className="relative group/tab shrink-0">
              <button onClick={() => onSelect(g.id)} aria-pressed={activeId === g.id} className={`${pillClass(activeId === g.id)} !pl-1.5 ${managementEnabled ? "!pr-7" : ""}`}>
                <span className="w-5 h-5 rounded-md overflow-hidden shrink-0 bg-gray-950/40">
                  <GroupTabIcon group={g} />
                </span>
                {g.name}
              </button>
              {managementEnabled && (
                <button
                  onClick={() => setSettingsFor(g)}
                  title="Group settings (rename, camera/stickering, export, delete)"
                  className={`icon-hit absolute right-0.5 top-1/2 -translate-y-1/2 rounded-md text-gray-600 hover:text-gray-200 transition-opacity ${
                    activeId === g.id ? "opacity-70 hover:opacity-100" : "opacity-0 group-hover/tab:opacity-100"
                  }`}
                >
                  <Settings size={11} />
                </button>
              )}
            </div>
          ))}
          {visibleGroups.length === 0 && (
            <p className="text-xs text-gray-600 py-1">No {attackContext ? "Attack-enabled " : ""}groups in {selectedCategory}.</p>
          )}
        </div>
        {subgroups && (
          <div className="w-full flex items-center gap-1 min-w-0">
            <button onClick={subgroups.onBack} title="All the subgroups" className={`${pillClass(false)} !pl-1`}>
              <ChevronLeft size={13} /> All
            </button>
            <span className="w-px h-5 bg-white/[0.1] mx-1 shrink-0" />
            <Pills label="Subgroup" items={subgroups.items.map((sg) => ({ id: sg.id, label: sg.name }))} value={subgroups.activeId} onChange={subgroups.onOpen} />
          </div>
        )}
        {importError && <p className="w-full text-[11px] text-red-400">{importError}</p>}
      </PageBar>
      {managementEnabled && (
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await handleImportFile(file);
            e.target.value = "";
          }}
        />
      )}

      {settingsFor && (
        <GroupSettingsModal
          group={settingsFor === "new" ? undefined : settingsFor}
          defaultCategory={selectedCategory}
          onSave={handleSaveSettings}
          onDelete={
            settingsFor !== "new" && !settingsFor.isBuiltIn ? () => handleDelete((settingsFor as AlgGroupMeta).id) : undefined
          }
          onExport={settingsFor !== "new" ? () => handleExport(settingsFor as AlgGroupMeta) : undefined}
          onDuplicate={settingsFor !== "new" && settingsFor.isBuiltIn ? () => handleDuplicate(settingsFor as AlgGroupMeta) : undefined}
          onClose={() => setSettingsFor(null)}
        />
      )}
    </>
  );
}

/** Small cube preview for a tab pill — same idea as a case/subgroup card, just tiny. Blank previewAlg -> solved cube. */
function GroupTabIcon({ group }: { group: AlgGroupMeta }) {
  const displayConfig = resolveDisplayConfig(group);
  return (
    <AlgCaseVisualisation
      alg={(group.previewAlg ?? "").replace(/[()]/g, "").replace(/\s+/g, " ").trim()}
      visualization={displayConfig.cardVisualization}
      cameraLatitude={displayConfig.cameraLatitude}
      cameraLongitude={displayConfig.cameraLongitude}
      {...resolveStickeringProps(displayConfig.stickering)}
      className="size-full"
    />
  );
}
