/**
 * After a solve: its detours on cases that aren't on To learn yet (GLOSSARY)
 * — a line each, nothing to answer. The case opens in Algorithms; the button
 * puts it on the list now, without waiting for the third detour.
 */

import { useEffect, useState } from "react";
import { GraduationCap } from "lucide-react";
import { caseTitle } from "../logic/solveCases";
import { openDrill } from "../services/drillNav";
import { type DetourNote, isToLearn, onToLearnChange, setToLearn } from "../services/toLearnStore";

export function DetourNotes({ notes }: { notes: readonly DetourNote[] }) {
  // What the list says now: put on here, in Algorithms or in another tab — or not kept (storage full).
  const [, redraw] = useState(0);
  useEffect(() => onToLearnChange(() => redraw((n) => n + 1)), []);
  if (!notes.length) return null;
  return (
    <ul className="flex flex-col items-center gap-0.5 rounded-lg bg-gray-950/80 px-2 py-0.5 text-xs text-gray-400">
      {notes.map((n) => {
        const key = `${n.group}/${n.subgroup ?? ""}/${n.name}`;
        const on = isToLearn(n.group, n.subgroup, n.name);
        return (
          <li key={key} className="flex items-center gap-1.5 whitespace-nowrap">
            <button
              onClick={() => openDrill({ group: n.group, ...(n.subgroup ? { subgroup: n.subgroup } : {}), caseName: n.name })}
              title="Open the case in Algorithms"
              className="font-semibold text-gray-300 hover:text-white underline-offset-2 hover:underline"
            >
              {n.title ?? (n.kind ? caseTitle({ kind: n.kind, name: n.name }) : n.name)}
            </button>
            {on ? (
              <span className="flex items-center gap-1 text-sky-300">
                → <GraduationCap size={12} /> To learn
              </span>
            ) : (
              <>
                <span className="text-red-300">detour</span>
                <button
                  onClick={() => {
                    setToLearn(n.group, n.subgroup, n.name, true);
                  }}
                  title="Put it on your To learn list now — it goes there by itself after three detours"
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-gray-300 hover:text-white hover:bg-white/10"
                >
                  + To learn
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
