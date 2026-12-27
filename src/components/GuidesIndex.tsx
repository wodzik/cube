/**
 * GuidesIndex — the Academy's list of guides (data/guides) by section
 * (academySections), then the reference pages; each a card with a looping cube
 * preview. Only "Layer by layer" is numbered: it's the one read in order.
 */

import { ArrowLeft, ArrowRight, Clock } from "lucide-react";
import { ACADEMY_SECTIONS } from "../data/academySections";
import { type Guide, guidesIn } from "../data/guides";
import { GuideCubeDemo } from "./GuideCubeDemo";
import { PageBar } from "./PageBar";

interface GuidesIndexProps {
  onOpen: (guideId: string) => void;
  /** Back to the Academy drill. */
  onBack: () => void;
}

export function GuideCard({ guide, step, onOpen }: { guide: Guide; step?: number; onOpen: () => void }) {
  return (
    <button onClick={onOpen} data-tour={step === 1 ? "first-guide" : undefined} className="panel p-5 text-left flex gap-5 hover:bg-white/[0.05] transition-colors group">
      <div className="w-24 sm:w-28 shrink-0">
        {guide.preview && <GuideCubeDemo demo={guide.preview} />}
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        {step !== undefined && <p className="text-[10px] font-bold text-[var(--accent-bright)] uppercase tracking-widest mb-1">Part {step}</p>}
        <h3 className="text-base font-bold text-white group-hover:text-[var(--accent-bright)] transition-colors">{guide.title}</h3>
        <p className="text-sm text-gray-400 mt-1.5 leading-relaxed">{guide.tagline}</p>
        <p className="flex items-center gap-3 text-[11px] text-gray-600 mt-auto pt-3">
          <span className="flex items-center gap-1">
            <Clock size={11} /> {guide.readingTime}
          </span>
          <span className="flex items-center gap-1 ml-auto text-gray-500 group-hover:text-white transition-colors">
            Open <ArrowRight size={12} />
          </span>
        </p>
      </div>
    </button>
  );
}

export function GuidesIndex({ onOpen, onBack }: GuidesIndexProps) {
  const reference = guidesIn("reference");
  const sections = [
    ...ACADEMY_SECTIONS.map((s) => ({ ...s, guides: guidesIn(s.id), numbered: s.id === "basics" })),
    ...(reference.length ? [{ id: "reference", title: "Reference", about: "", guides: reference, numbered: false }] : []),
  ];
  return (
    <>
      <PageBar
        title="Guides"
        right={
          <button onClick={onBack} data-tour="guides-back" className="btn-secondary">
            <ArrowLeft size={13} /> Back to practice
          </button>
        }
      />
      <div className="max-w-5xl mx-auto px-4 sm:px-8 pb-10">
        {sections.map((s) => (
          <section key={s.id} className="pt-8 first:pt-6">
            <h2 className="text-lg font-bold text-white">{s.title}</h2>
            {s.about && <p className="text-sm text-gray-400 mt-1 max-w-2xl">{s.about}</p>}
            <div className="grid gap-3 mt-3">
              {s.guides.map((g, i) => (
                <GuideCard key={g.id} guide={g} step={s.numbered ? i + 1 : undefined} onOpen={() => onOpen(g.id)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
