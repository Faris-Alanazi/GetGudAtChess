// The pointer on the board: what a mouse, a finger or a pen does becomes the hand's events (hand.ts), and the piece in the
// hand follows it. That piece is moved here, directly and not through React: it has to keep up with the screen.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { EMPTY_HAND, step, type Deed, type HandEvent, type Table } from './hand';

/** How many pixels a pointer may tremble before a press becomes a drag. A finger is less steady than a mouse. */
const SLOP: Record<string, number> = { mouse: 4, pen: 6, touch: 9 };

/** What a press must say about itself; React's event and the browser's own both do. */
export type PointerLike = Pick<PointerEvent, 'pointerId' | 'pointerType' | 'clientX' | 'clientY'>;

export function useHand({ table, squareAt, root, board, onDeed }: {
  table: Table;
  squareAt: (x: number, y: number) => string | null;
  /** The piece in the hand is placed from the corner of `root`, and is as large as a square of `board`. */
  root: RefObject<HTMLElement | null>;
  board: RefObject<HTMLElement | null>;
  onDeed: (deed: Deed) => void;
}) {
  const [hand, show] = useState(EMPTY_HAND);
  /** The hand as it is this very moment; `hand` is the one on the screen. */
  const held = useRef(EMPTY_HAND);
  const now = useRef({ table, squareAt, onDeed });
  now.current = { table, squareAt, onDeed };
  /** The element of the piece in the hand, and where the pointer is. */
  const carried = useRef<HTMLDivElement>(null);
  const point = useRef({ x: 0, y: 0 });
  /** Takes the listeners of a press away again. */
  const stopFollowing = useRef<(() => void) | null>(null);

  function act(event: HandEvent) {
    const next = step(held.current, event, now.current.table);
    if (next.hand !== held.current) {
      held.current = next.hand;
      show(next.hand);
    }
    if (!next.hand.press) stopFollowing.current?.();
    if (next.deed) now.current.onDeed(next.deed);
  }

  /** Puts the piece in the hand under the pointer, on whole screen pixels, so it is as sharp as the others. */
  function carry() {
    const el = carried.current;
    const corner = root.current?.getBoundingClientRect();
    const cell = (board.current?.getBoundingClientRect().width ?? 0) / 8;
    if (!el || !corner) return;
    const zoom = window.devicePixelRatio || 1;
    const from = (middle: number, edge: number) => Math.round((middle - cell / 2) * zoom) / zoom - edge;
    el.style.transform = `translate(${from(point.current.x, corner.left)}px, ${from(point.current.y, corner.top)}px)`;
  }

  /** From now on this pointer belongs to the board, also outside the window. */
  function capture(id: number) {
    const el = board.current;
    // a pointer that has already left cannot be captured, and need not be
    try { if (el && !el.hasPointerCapture(id)) el.setPointerCapture(id); } catch { /* gone */ }
  }

  /** Listens to this pointer until it is let go. */
  function follow(id: number) {
    const stop = new AbortController();
    const { signal } = stop;
    stopFollowing.current = () => { stopFollowing.current = null; stop.abort(); };
    const letGo = () => act({ type: 'letGo' });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      point.current = { x: e.clientX, y: e.clientY };
      act({ type: 'move', pointer: id, square: now.current.squareAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
      if (!held.current.press?.lifted) return;
      capture(id);
      carry();
    }, { signal });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerId === id) act({ type: 'up', pointer: id, square: now.current.squareAt(e.clientX, e.clientY) });
    }, { signal });
    window.addEventListener('pointercancel', (e) => { if (e.pointerId === id) letGo(); }, { signal });
    window.addEventListener('blur', letGo, { signal });
    // Escape puts the piece back, and does nothing else on the page
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      letGo();
    }, { signal, capture: true });
  }

  function begin(e: PointerLike, what: { type: 'down'; square: string } | { type: 'fresh'; letter: string }) {
    // The same pointer goes down again: nobody heard it go up. What it held is put back, and this press counts.
    if (held.current.press?.pointer === e.pointerId) act({ type: 'letGo' });
    if (held.current.press) return;
    point.current = { x: e.clientX, y: e.clientY };
    act({ ...what, pointer: e.pointerId, x: e.clientX, y: e.clientY, slop: SLOP[e.pointerType] ?? SLOP.mouse });
    if (!held.current.press) return;
    // on a new piece beside the board only a drag takes the pointer: a tap must still press the button under it
    if (what.type === 'down') capture(e.pointerId);
    follow(e.pointerId);
  }

  // The position changed, or what may be moved in it: is the piece still there to be held?
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { act({ type: 'table' }); }, [table]);
  // The piece has just come into the hand: it hangs under the pointer from the first moment.
  const lifted = hand.press?.lifted ?? false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (lifted) carry(); }, [lifted]);
  useEffect(() => () => stopFollowing.current?.(), []);

  return {
    hand,
    carried,
    /** A press on this square. */
    press: (e: PointerLike, square: string) => begin(e, { type: 'down', square }),
    /** A press on a new piece beside the board. */
    take: (e: PointerLike, letter: string) => begin(e, { type: 'fresh', letter }),
  };
}
