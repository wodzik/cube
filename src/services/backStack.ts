/**
 * What the phone's Back closes: every open window, menu or view over the
 * page is a layer, top last, with a history entry of its own. Back closes
 * the top one; one closed another way takes its entry with it. Entries
 * are told apart by their depth alone (`actLayer` in history.state), so
 * what matters is that there are as many as layers.
 */

interface Layer {
  close: () => void;
  /** Its window is gone (false: Back closed something in it, and it stayed). */
  gone: boolean;
}

/** How long a layer has to go after Back, before it's taken to have stayed open (ms). */
const STAYED_AFTER = 250;

const KEY = "actLayer";
const layers: Layer[] = [];
/** A history.go() of ours hasn't arrived yet: nothing is read off history until it does. */
let travelling = false;
let scheduled = false;
let listening = false;

const here = (): boolean => typeof window !== "undefined" && typeof history !== "undefined";
const depth = (): number => Number((history.state as Record<string, unknown> | null)?.[KEY] ?? 0) || 0;

/** As many entries as layers: pushed for new ones, gone back over for closed ones. */
function sync(): void {
  scheduled = false;
  if (travelling) return; // again when it arrives
  const [has, wants] = [depth(), layers.length];
  if (wants > has) {
    for (let d = has + 1; d <= wants; d++) history.pushState({ ...(history.state as object | null), [KEY]: d }, "");
  } else if (wants < has) {
    travelling = true;
    history.go(wants - has);
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  // After everything that closes or opens in the same turn: a window closing as another opens moves nothing.
  queueMicrotask(sync);
}

function onPop(): void {
  if (travelling) {
    travelling = false;
    return sync(); // what opened or closed meanwhile
  }
  const to = depth();
  // Back: the layers over the entry arrived at are closed, top first.
  while (layers.length > to) {
    const layer = layers.pop()!;
    layer.close();
    // A window may answer by closing something of its own (a form in it) and stay: it's a layer again, for the next Back.
    setTimeout(() => {
      if (layer.gone || layers.includes(layer)) return;
      layers.push(layer);
      schedule();
    }, STAYED_AFTER);
  }
  // Forward, onto the entry of a layer long closed: back off it.
  if (to > layers.length) schedule();
}

/** A layer opened: Back closes it with `close`. Returns what to call when it's gone, however it went. */
export function backLayer(close: () => void): () => void {
  if (!here()) return () => {};
  if (!listening) {
    listening = true;
    window.addEventListener("popstate", onPop);
    // Going back over a closed layer's entry isn't going back to a page: the scroll stays where it is.
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }
  const layer: Layer = { close, gone: false };
  layers.push(layer);
  schedule();
  return () => {
    layer.gone = true;
    const i = layers.indexOf(layer);
    if (i < 0) return; // Back closed it
    layers.splice(i, 1);
    schedule();
  };
}
