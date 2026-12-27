/**
 * GuidePage — renders one Academy guide (data/guides) as a single
 * scrolling page: title + intro, then every section in order, with a
 * sticky table of contents on wide screens that tracks the section
 * currently in view. Replaces the earlier slide carousel: a tutorial is
 * something you read, skim back through and jump around in, which a
 * scrolling page with anchors does and a deck of slides doesn't.
 *
 * Blocks (see GuideBlock) render as: paragraphs/lists with inline
 * notation (`R U R' U'`) and **bold**; callouts (tip / checkpoint /
 * warning / note, optionally with a picture); single demos and demo
 * grids; case cards (recognise → hold → algorithm, with a playable demo);
 * and buttons that jump into the Academy drill or to another guide.
 */

import { isPageKey } from "../services/modalStack";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, BookOpen, CheckCircle2, Clock, Dumbbell, Flag, Info, Lightbulb, TriangleAlert, X } from "lucide-react";
import { GuideCubeDemo } from "./GuideCubeDemo";
import { openTab } from "../services/tabNav";
import { ACADEMY_SECTIONS } from "../data/academySections";
import type { StageId } from "../data/academyPath";
import type { PocketStageId } from "../data/pocketAcademy";
import { guideById, guidesIn, type Guide, type GuideBlock, type GuideCase, type GuideDemo } from "../data/guides";

interface GuidePageProps {
  guide: Guide;
  /** Back to the guides index. */
  onBack: () => void;
  /** Leave the guides entirely — back to the Academy drill. */
  onClose: () => void;
  /** Where Close leads, said on the button ("Back to practice"). */
  closeLabel: string;
  onOpenGuide: (guideId: string) => void;
  onPractice: (lessonId: string, stepId: string) => void;
  onStage: (stageId: StageId | PocketStageId) => void;
  /** The section to open at. */
  section?: string;
}

/** `code` → notation, **text** → bold. Nothing else — guide text is our own, not user input. */
/** Practice → Blindfolded, in its Letter pairs / Setups mode, with `method`. */
function openBldTrainer(method: string, mode: "letters" | "setups"): void {
  try {
    localStorage.setItem("nact_bld_mode", mode);
    const key = mode === "setups" ? "nact_bld_setups" : "nact_bld_letters";
    const prev = JSON.parse(localStorage.getItem(key) ?? "{}") as object;
    localStorage.setItem(key, JSON.stringify({ ...prev, method }));
  } catch {
    // opens with whatever was kept
  }
  openTab("bld");
}

export function renderInline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="font-mono text-[0.92em] px-1 py-0.5 rounded bg-white/[0.07] text-white whitespace-nowrap">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-gray-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

const CALLOUT_STYLE = {
  tip: { border: "border-sky-400/40", bg: "bg-sky-400/[0.06]", text: "text-sky-300", icon: Lightbulb, label: "Tip" },
  checkpoint: { border: "border-emerald-400/40", bg: "bg-emerald-400/[0.06]", text: "text-emerald-300", icon: CheckCircle2, label: "Checkpoint" },
  warning: { border: "border-amber-400/40", bg: "bg-amber-400/[0.06]", text: "text-amber-300", icon: TriangleAlert, label: "Watch out" },
  note: { border: "border-white/15", bg: "bg-white/[0.03]", text: "text-gray-300", icon: Info, label: "Note" },
} as const;

function Callout({ tone, title, text, demo }: { tone: keyof typeof CALLOUT_STYLE; title?: string; text: string[]; demo?: GuideDemo }) {
  const s = CALLOUT_STYLE[tone];
  const Icon = s.icon;
  return (
    <div className={`rounded-xl border ${s.border} ${s.bg} p-4 flex flex-col sm:flex-row gap-4`}>
      <div className="flex-1 min-w-0">
        <p className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest ${s.text} mb-1.5`}>
          <Icon size={13} /> {title ?? s.label}
        </p>
        <div className="space-y-2">
          {text.map((t, i) => (
            <p key={i} className="text-sm text-gray-300 leading-relaxed">
              {renderInline(t)}
            </p>
          ))}
        </div>
      </div>
      {demo && <GuideCubeDemo demo={demo} className="w-40 sm:w-44 shrink-0 mx-auto sm:mx-0" />}
    </div>
  );
}

function CaseCard({ c }: { c: GuideCase }) {
  // A position to recognise on your cube; else a move sequence and what it's for (triggers, blindfolded swaps).
  const isPosition = !c.demo.loop && !!c.demo.setup?.startsWith("z2");
  return (
    <div className="panel p-4 flex flex-col gap-3">
      <h4 className="text-base font-bold text-white">{c.name}</h4>
      <GuideCubeDemo demo={c.demo} tryTitle={c.name} />
      <dl className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm text-gray-300 leading-relaxed">
        <CaseRow label={isPosition ? "See" : "What"}>{renderInline(c.recognise)}</CaseRow>
        {c.hold && <CaseRow label="Hold">{renderInline(c.hold)}</CaseRow>}
        <CaseRow label="Do">
          <span className="font-mono text-base font-bold text-white break-words">{c.alg}</span>
        </CaseRow>
      </dl>
      {c.note && <p className="text-xs text-gray-400 leading-relaxed">{renderInline(c.note)}</p>}
    </div>
  );
}

function CaseRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-[10px] font-bold uppercase tracking-wider text-gray-500 leading-[1.4rem]">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Block({ block, onOpenGuide, onPractice, onStage }: { block: GuideBlock; onOpenGuide: GuidePageProps["onOpenGuide"]; onPractice: GuidePageProps["onPractice"]; onStage: GuidePageProps["onStage"] }) {
  switch (block.kind) {
    case "p":
      return <p className="text-[15px] text-gray-300 leading-relaxed max-w-3xl">{renderInline(block.text)}</p>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={`${block.ordered ? "list-decimal" : "list-disc"} pl-5 space-y-1.5 max-w-3xl`}>
          {block.items.map((item, i) => (
            <li key={i} className="text-[15px] text-gray-300 leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </Tag>
      );
    }
    case "callout":
      return <Callout tone={block.tone} title={block.title} text={block.text} demo={block.demo} />;
    case "demo":
      return (
        <div className="flex flex-col sm:flex-row gap-4 items-start">
          <GuideCubeDemo demo={block.demo} className="w-56 shrink-0 mx-auto sm:mx-0" />
          {block.caption && (
            <div className="space-y-2">
              {block.caption.map((t, i) => (
                <p key={i} className="text-sm text-gray-300 leading-relaxed">
                  {renderInline(t)}
                </p>
              ))}
            </div>
          )}
        </div>
      );
    case "demoGrid":
      return (
        <div className={`grid gap-4 ${block.columns === 2 ? "grid-cols-2 max-w-md" : "grid-cols-2 sm:grid-cols-3 max-w-2xl"}`}>
          {block.demos.map((d, i) => (
            <GuideCubeDemo key={i} demo={d} />
          ))}
        </div>
      );
    case "cases":
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {block.cases.map((c) => (
            <CaseCard key={c.id} c={c} />
          ))}
        </div>
      );
    case "practice":
      return (
        <button onClick={() => onPractice(block.lessonId, block.stepId)} className="btn-primary text-xs w-fit">
          <Dumbbell size={14} /> {block.label}
        </button>
      );
    case "stage":
      return (
        <button onClick={() => onStage(block.stageId)} className="btn-primary text-xs w-fit">
          <Flag size={14} /> {block.label}
        </button>
      );
    case "table":
      return (
        <div className="overflow-x-auto max-w-3xl">
          <table className="text-sm border-collapse">
            <thead>
              <tr>
                {block.columns.map((c, i) => (
                  <th key={i} className="text-left text-[10px] font-bold text-gray-500 uppercase tracking-widest pb-2 pr-6">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-white/[0.05]">
                  {row.map((cell, c) => (
                    <td key={c} className={`py-1.5 pr-6 align-top ${c === 0 ? "font-bold text-white" : "text-gray-300"}`}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "bldTrainer":
      return (
        <button
          onClick={() => openBldTrainer(block.method, block.mode ?? "letters")}
          className="flex items-center gap-3 text-left panel px-4 py-3 hover:bg-white/[0.05] transition-colors w-full max-w-xl"
        >
          <Dumbbell size={16} className="text-[var(--accent-bright)] shrink-0" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-white">{block.label}</span>
            {block.text && <span className="block text-xs text-gray-500 mt-0.5">{block.text}</span>}
          </span>
          <ArrowRight size={14} className="ml-auto text-gray-600 shrink-0" />
        </button>
      );
    case "guideLink": {
      const target = guideById(block.guideId);
      if (!target) return null;
      return (
        <button
          onClick={() => onOpenGuide(block.guideId)}
          className="flex items-center gap-3 text-left panel px-4 py-3 hover:bg-white/[0.05] transition-colors w-full max-w-xl"
        >
          <BookOpen size={16} className="text-[var(--accent-bright)] shrink-0" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-white">{block.label}</span>
            {block.text && <span className="block text-xs text-gray-500 mt-0.5">{block.text}</span>}
          </span>
          <ArrowRight size={14} className="ml-auto text-gray-600 shrink-0" />
        </button>
      );
    }
  }
}

function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      // The active section is the last one whose top has scrolled past the
      // upper third of the viewport.
      const threshold = window.innerHeight / 3;
      let current: string | null = ids[0] ?? null;
      for (const id of ids) {
        const el = document.getElementById(`guide-${id}`);
        if (el && el.getBoundingClientRect().top <= threshold) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);
  return active;
}

function scrollToSection(id: string) {
  document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function GuidePage({ guide, onBack, onClose, closeLabel, onOpenGuide, onPractice, onStage, section: openAt }: GuidePageProps) {
  const sectionIds = useMemo(() => guide.sections.map((s) => s.id), [guide]);
  const active = useActiveSection(sectionIds);
  const topRef = useRef<HTMLDivElement>(null);

  // A new guide starts at its top, not wherever the previous one was scrolled to.
  useEffect(() => {
    const at = openAt && document.getElementById(`guide-${openAt}`);
    if (at) at.scrollIntoView({ block: "start" });
    else window.scrollTo({ top: 0 });
  }, [guide.id, openAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isPageKey(e)) onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  // Before / after it in its own section: the sections aren't steps after each other.
  const siblings = guidesIn(guide.category);
  const index = siblings.findIndex((g) => g.id === guide.id);
  const prev = siblings[index - 1] ?? null;
  const next = siblings[index + 1] ?? null;
  const section = ACADEMY_SECTIONS.find((s) => s.id === guide.category)?.title ?? (guide.category === "pocket" ? "2x2" : "Reference");
  const activeSection = guide.sections.find((s) => s.id === active);

  return (
    <div ref={topRef} className="max-w-7xl mx-auto px-4 sm:px-8 pb-6">
      {/* Sticky guide bar, right under the app header: where you are, and
          the two ways out (up to the index, or out of the guides
          entirely). Stays put while the long page scrolls. */}
      <div className="sticky top-(--header-h) z-40 -mx-4 sm:-mx-8 px-4 sm:px-8 py-2 mb-4 bg-gray-950/95 border-b border-white/[0.06] flex items-center gap-2">
        <button onClick={onBack} className="flex items-center gap-1.5 text-xs font-semibold text-gray-400 hover:text-white transition-colors shrink-0" title="All guides (Esc)">
          <ArrowLeft size={14} /> Guides
        </button>
        <span className="text-gray-700 text-xs shrink-0">/</span>
        <span className="text-xs font-semibold text-white truncate">{guide.title}</span>
        {activeSection && (
          <>
            <span className="hidden sm:inline text-gray-700 text-xs shrink-0">/</span>
            <span className="hidden sm:inline text-xs text-gray-500 truncate">
              {activeSection.eyebrow ? `${activeSection.eyebrow} · ` : ""}
              {activeSection.title}
            </span>
          </>
        )}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="p-1.5 rounded-lg text-gray-500 hover:text-white hover:bg-white/5 transition-colors" title="Back to top">
            <ArrowUp size={14} />
          </button>
          <button onClick={onClose} data-tour="guide-close" className="btn-secondary text-xs" title="Close the guide">
            <X size={13} /> {closeLabel}
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        <aside className="hidden lg:block">
          <nav className="sticky top-[calc(var(--header-h)+3rem)] max-h-[calc(100dvh-var(--header-h)-4rem)] overflow-y-auto pr-2">
            <p className="text-[10px] font-bold text-gray-600 uppercase tracking-widest mb-2">Contents</p>
            <ol className="space-y-0.5">
              {guide.sections.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => scrollToSection(s.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      active === s.id ? "bg-white/[0.08] text-white" : "text-gray-500 hover:text-gray-200 hover:bg-white/[0.03]"
                    }`}
                  >
                    {s.eyebrow && <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-600">{s.eyebrow}</span>}
                    <span className="font-semibold">{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <article className="min-w-0">
          <header className="mb-10">
            <div className="flex flex-col md:flex-row gap-6 md:items-start">
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold text-[var(--accent-bright)] uppercase tracking-widest mb-2">
                  {guide.category === "basics" || guide.category === "pocket" ? `${section} · Part ${index + 1}` : section}
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">{guide.title}</h1>
                <p className="text-sm text-gray-400 mt-2 max-w-2xl">{guide.tagline}</p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className="flex items-center gap-1 text-[11px] text-gray-500">
                    <Clock size={12} /> {guide.readingTime}
                  </span>
                  {guide.prerequisites?.map((id) => {
                    const p = guideById(id);
                    return p ? (
                      <button key={id} onClick={() => onOpenGuide(id)} className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.05] text-gray-400 hover:text-white transition-colors">
                        Before this: {p.title}
                      </button>
                    ) : null;
                  })}
                </div>
                <div className="space-y-3 mt-5 max-w-3xl">
                  {guide.intro.map((t, i) => (
                    <p key={i} className="text-[15px] text-gray-300 leading-relaxed">
                      {renderInline(t)}
                    </p>
                  ))}
                </div>
              </div>
              {guide.hero && <GuideCubeDemo demo={guide.hero} className="w-48 md:w-56 shrink-0 mx-auto md:mx-0" />}
            </div>

            {/* Compact contents for narrow screens (the sidebar is lg-only). */}
            <nav className="lg:hidden mt-6 flex flex-wrap gap-1.5">
              {guide.sections.map((s) => (
                <button key={s.id} onClick={() => scrollToSection(s.id)} className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/[0.04] text-gray-400 hover:text-white transition-colors">
                  {s.eyebrow ? `${s.eyebrow} · ` : ""}
                  {s.title}
                </button>
              ))}
            </nav>
          </header>

          <div className="space-y-14">
            {guide.sections.map((s) => (
              <section key={s.id} id={`guide-${s.id}`} className="scroll-mt-[calc(var(--header-h)+3rem)]">
                {s.eyebrow && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">{s.eyebrow}</p>}
                <h2 className="text-2xl font-bold text-white tracking-tight mb-5">{s.title}</h2>
                <div className="space-y-5">
                  {s.blocks.map((b, i) => (
                    <Block key={i} block={b} onOpenGuide={onOpenGuide} onPractice={onPractice} onStage={onStage} />
                  ))}
                </div>
              </section>
            ))}
          </div>

          <footer className="mt-16 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row gap-3 sm:justify-between">
            {prev ? (
              <button onClick={() => onOpenGuide(prev.id)} className="btn-secondary text-xs">
                <ArrowLeft size={14} /> {prev.title}
              </button>
            ) : (
              <span />
            )}
            {next && (
              <button onClick={() => onOpenGuide(next.id)} className="btn-secondary text-xs">
                {next.title} <ArrowRight size={14} />
              </button>
            )}
          </footer>
        </article>
      </div>
    </div>
  );
}
