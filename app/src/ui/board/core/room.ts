// How large each board may be drawn. The size goes straight to the board's root, as the CSS variable --board and not through
// React: so it is there before the first picture on the screen, and everything over the board (arrows, marks, names) takes
// its size and place from the very same number. One watcher serves all boards of a page; the openings page shows fourteen.
import { useLayoutEffect, type RefObject } from 'react';
import { boardSize } from './geometry';

interface Room { root: HTMLElement; width: number; zoom: number }
/** By the line that measures the room (.cc-room). */
const rooms = new Map<Element, Room>();
let widths: ResizeObserver | null = null;

function fit(line: Element, width: number) {
  const room = rooms.get(line);
  const zoom = window.devicePixelRatio || 1;
  if (!room || (room.width === width && room.zoom === zoom)) return;
  Object.assign(room, { width, zoom });
  room.root.style.setProperty('--board', `${boardSize(width, zoom)}px`);
}

/** The width in parts of a pixel, and not changed by a movement of the page around it. NaN while the board is hidden. */
const widthOf = (line: Element) => parseFloat(getComputedStyle(line).width);

/** Fits these boards: all are measured first, then all get their size. One after the other, every size that is written would
 *  make the browser lay out the whole page again for the next measurement. */
function fitAll(lines: Iterable<Element>) {
  const found = [...lines].map((line) => [line, widthOf(line)] as const);
  for (const [line, width] of found) fit(line, width);
}

/** Boards that have just come to the page. */
const fresh = new Set<Element>();
function fitFresh() {
  fitAll(fresh);
  fresh.clear();
}

/** Another zoom, or a window that was moved to another screen: a pixel of the page has another number of screen pixels,
 *  also when no board has got more or less room. */
function watchZoom() {
  window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
    fitAll(rooms.keys());
    watchZoom();
  }, { once: true });
}

/** Keeps the drawn size of a board on its root: `line` measures the room, `root` gets the number. */
export function useRoom(line: RefObject<HTMLElement | null>, root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = line.current;
    if (!el || !root.current) return;
    if (!widths) {
      widths = new ResizeObserver((entries) => { for (const e of entries) fit(e.target, e.contentRect.width); });
      watchZoom();
    }
    rooms.set(el, { root: root.current, width: -1, zoom: 0 });
    // when everything that came with this board stands on the page, and still before the first picture of it
    if (!fresh.size) queueMicrotask(fitFresh);
    fresh.add(el);
    widths.observe(el);
    return () => {
      widths?.unobserve(el);
      rooms.delete(el);
      fresh.delete(el);
    };
  }, [line, root]);
}
