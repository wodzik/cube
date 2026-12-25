/**
 * The header's tabs: a few top-level entries, the rest grouped in menus
 * (Practice ▾, Analyze ▾, ⚙ ▾) so the strip fits narrower screens. A group
 * lights up while you're on one of its pages (its menu marks which).
 *
 * Menus open as `fixed` popovers under their button. Phones have no strip:
 * every page is in one menu behind a button (NavMenu), beside the devices.
 */

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronDown, Download, GraduationCap, Maximize, Menu as MenuIcon, Minimize } from "lucide-react";
import { useAppWindow } from "../hooks/useAppWindow";
import { Popover } from "./Popover";

export interface NavItem<T extends string> {
  id: T;
  label: string;
  /** Shown instead of the label on phones (the label from `sm` up). */
  icon?: ReactNode;
  /** In a menu: what the page is for, under its name. */
  hint?: string;
}

export interface NavEntry<T extends string> {
  /** A plain tab… */
  item?: NavItem<T>;
  /** …or a menu of tabs. */
  menu?: { label: ReactNode; title?: string; items: NavItem<T>[]; iconOnly?: boolean };
}

function Menu<T extends string>({ entry, tab, onSelect }: { entry: NonNullable<NavEntry<T>["menu"]>; tab: T; onSelect: (t: T) => void }) {
  const [open, setOpen] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = entry.items.find((i) => i.id === tab);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const onResize = () => setOpen(null);
    // Scrolling (the tab strip on phones, or the page — the header stays put) keeps the menu under its button.
    const onScroll = () => {
      const button = buttonRef.current;
      if (button) setOpen(button.getBoundingClientRect());
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen(open ? null : (buttonRef.current?.getBoundingClientRect() ?? null))}
        title={entry.title}
        aria-haspopup="menu"
        aria-expanded={!!open}
        className={`nav-tab flex items-center gap-1 ${current ? "nav-tab-active" : "nav-tab-inactive"} ${entry.iconOnly ? "!px-2.5" : ""}`}
      >
        {entry.label}
        {!entry.iconOnly && <ChevronDown size={13} className={`opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[60] w-72 p-1 rounded-xl border border-white/10 bg-gray-900 shadow-2xl shadow-black/60 flex flex-col"
          style={{ top: open.bottom + 6, left: Math.max(8, Math.min(open.left, window.innerWidth - 296)) }}
        >
          {entry.items.map((i) => (
            <button
              key={i.id}
              role="menuitem"
              onClick={() => {
                onSelect(i.id);
                setOpen(null);
              }}
              className={`text-left px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                i.id === tab ? "text-white bg-white/10" : "text-gray-400 hover:text-gray-100 hover:bg-white/5"
              }`}
            >
              {i.label}
              {i.hint && <span className="block text-xs font-normal text-gray-500 mt-0.5">{i.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function NavBar<T extends string>({ entries, tab, onSelect }: { entries: NavEntry<T>[]; tab: T; onSelect: (t: T) => void }) {
  return (
    <div className="nav-pill gap-0.5 sm:gap-1 w-max mx-auto">
      {entries.map((e, i) =>
        e.item ? (
          <button
            key={e.item.id}
            onClick={() => onSelect(e.item!.id)}
            title={e.item.icon ? e.item.label : undefined}
            className={`nav-tab flex items-center ${tab === e.item.id ? "nav-tab-active" : "nav-tab-inactive"}`}
          >
            {e.item.icon ? (
              <>
                <span className="sm:hidden">{e.item.icon}</span>
                <span className="hidden sm:inline">{e.item.label}</span>
              </>
            ) : (
              e.item.label
            )}
          </button>
        ) : e.menu ? (
          <Menu key={i} entry={e.menu} tab={tab} onSelect={onSelect} />
        ) : null
      )}
    </div>
  );
}

/** Phones: every page in one menu behind a button, the groups as headings. */
export function NavMenu<T extends string>({ entries, tab, onSelect }: { entries: NavEntry<T>[]; tab: T; onSelect: (t: T) => void }) {
  const appWindow = useAppWindow();
  return (
    <Popover
      label="Menu"
      onPage
      trigger={<MenuIcon size={19} />}
      buttonClassName="shrink-0 p-2 rounded-xl text-gray-300 hover:text-white hover:bg-white/5 aria-expanded:bg-white/10 aria-expanded:text-white transition-colors"
      className="w-72 p-1.5"
    >
      {(close) => {
        const row = (i: NavItem<T>, inGroup: boolean) => (
          <button
            key={i.id}
            onClick={() => {
              close();
              onSelect(i.id);
            }}
            aria-current={i.id === tab ? "page" : undefined}
            className={`w-full text-left px-3 py-2.5 rounded-lg text-[15px] font-semibold transition-colors ${inGroup ? "pl-5" : ""} ${
              i.id === tab ? "text-white bg-white/10" : "text-gray-300 hover:text-white hover:bg-white/5"
            }`}
          >
            {i.label}
            {i.hint && <span className="block text-xs font-normal text-gray-500 mt-0.5">{i.hint}</span>}
          </button>
        );
        return (
          <nav aria-label="Pages" className="flex flex-col">
            {entries.map((e, n) =>
              e.item ? (
                row(e.item, false)
              ) : e.menu ? (
                <div key={n} className="flex flex-col">
                  <p className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-gray-500">{e.menu.label}</p>
                  {e.menu.items.map((i) => row(i, true))}
                </div>
              ) : null
            )}
            {/* The app's window, under the pages: out of the way, there when wanted. */}
            {(appWindow.install || appWindow.toggleFullScreen) && (
              <div className="mt-1.5 pt-1.5 border-t border-white/10 flex flex-col">
                {appWindow.install && (
                  <button
                    onClick={() => {
                      close();
                      appWindow.install?.();
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg text-[15px] font-semibold text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <Download size={16} className="shrink-0 text-gray-500" />
                    <span>
                      Install app
                      <span className="block text-xs font-normal text-gray-500 mt-0.5">Opens without the browser's bars</span>
                    </span>
                  </button>
                )}
                {appWindow.toggleFullScreen && (
                  <button
                    onClick={() => {
                      close();
                      appWindow.toggleFullScreen?.();
                    }}
                    aria-pressed={appWindow.fullScreen}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg text-[15px] font-semibold text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    {appWindow.fullScreen ? <Minimize size={16} className="shrink-0 text-gray-500" /> : <Maximize size={16} className="shrink-0 text-gray-500" />}
                    {appWindow.fullScreen ? "Leave full screen" : "Full screen"}
                  </button>
                )}
              </div>
            )}
          </nav>
        );
      }}
    </Popover>
  );
}

export const AcademyIcon = () => <GraduationCap size={17} />;
