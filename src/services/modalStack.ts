/**
 * Which modals are open, top last — so keys reach the right layer:
 * Escape closes only the top modal, and a page's own keys (the timer's
 * Space, a guide's Escape, the letters read aloud) stay with the page only
 * while nothing is over it and no field is being typed in. Settings opens
 * over live pages, so without this a key pressed in it also hit the page.
 */

const stack: symbol[] = [];

/** A modal opened: returns its handle for `isTop`, and the function to call when it closes. */
export function modalOpened(): { id: symbol; closed: () => void } {
  const id = Symbol("modal");
  stack.push(id);
  return {
    id,
    closed: () => {
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
    },
  };
}

/** Whether any modal is open. */
export function isModalOpen(): boolean {
  return stack.length > 0;
}

/** Whether this modal is the top one (the one Escape closes). */
export function isTop(id: symbol): boolean {
  return stack[stack.length - 1] === id;
}

/** (By shape, not `instanceof HTMLElement`: the tests run without a DOM.) */
function isTyping(target: EventTarget | null): boolean {
  const el = target as Partial<HTMLElement> | null;
  return Boolean(el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? "")));
}

/** Whether a key press is the page's: no modal over it, and not typed into a field. */
export function isPageKey(e: KeyboardEvent): boolean {
  return stack.length === 0 && !isTyping(e.target);
}
