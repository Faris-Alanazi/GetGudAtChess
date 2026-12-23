// The shared board frame (the game review, the openings course): a column of board tools on the left, the score bar,
// the board between two player bars, and a panel on the right. The board is as tall as the window allows (the window
// height less the two player bars and a small margin, down to whole screen pixels for each square), so it is the same size
// on every page that uses the frame, and everything beside it ends where it ends; the right panel takes the rest of the
// width, up to a limit. The gaps are small: no empty band beside the rail, the
// score bar or at the far right. A page with no score bar leaves `evalBar` out: the rail then sits
// right next to the board and the spare width goes to its left, so the board stays in the same place.
// The mouse wheel over the board steps through the moves (`onWheelStep`) and never scrolls the page there.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { wholeSquares } from '../board/core/geometry';
import { wheelStepper } from './wheel';

export const BAR_H = 30;
const PAD = 8;
/** The rail is as wide as its buttons (52 px). */
const RAIL_W = 52;
/** The score bar: wide enough to read its number at a glance, a little narrower in a phone-sized frame. */
const EVAL_W = 40;
const EVAL_W_PHONE = 32;
const PHONE_FRAME = 600;
/** The menu along the bottom of a phone-sized window. */
const BOTTOM_MENU = 57;
/** Rail to score bar, score bar to board, board to panel. */
const GAP_RAIL = 6;
const GAP_EVAL = 6;
const GAP_SIDE = 10;
const SIDE_MIN = 340;
const SIDE_MAX = 760;

/** The board's size, the panel's width and the score bar's width for a frame `width` wide (inside its margin) in a window
 *  `height` tall. `zoom`: screen pixels per pixel of the page. */
export function frameSizes(width: number, height: number, zoom = 1): { board: number; side: number; evalW: number } {
  const evalW = width < PHONE_FRAME ? EVAL_W_PHONE : EVAL_W;
  const fixed = RAIL_W + GAP_RAIL + evalW + GAP_EVAL + GAP_SIDE;
  const board = wholeSquares(Math.max(280, Math.min(height - 2 * BAR_H - 2 * PAD, width - fixed - SIDE_MIN)), zoom);
  const side = Math.max(SIDE_MIN, Math.min(SIDE_MAX, width - fixed - board));
  return { board, side, evalW };
}

/** Whether the frame's row (rail, score bar, board, panel) fits a frame `width` wide. On a phone it does not: the row
 *  then starts at the left edge and scrolls sideways, so the rail (Full screen included) and the board stay in view and
 *  the panel is a swipe away. Centred, the overflow fell off both sides and the rail could not be reached at all. */
export function frameFits(width: number, s: { board: number; side: number; evalW: number }): boolean {
  // the sizes are parts of a pixel: adding them up may go a hair over
  return RAIL_W + GAP_RAIL + s.evalW + GAP_EVAL + s.board + GAP_SIDE + s.side <= width + 0.01;
}

export function BoardFrame({ rail, evalBar, top, bottom, board, side, onWheelStep }: {
  rail: ReactNode;
  /** The score bar; leave it out on a page that has none. */
  evalBar?: ReactNode;
  top: ReactNode;
  bottom: ReactNode;
  board: ReactNode;
  side: ReactNode;
  onWheelStep?: (d: -1 | 1) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const boardBox = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ board: 640, side: 400, evalW: EVAL_W, fits: true });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - 2 * PAD;
      const s = frameSizes(w, window.innerHeight, window.devicePixelRatio || 1);
      setSize({ ...s, fits: frameFits(w, s) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  // a native listener: React's wheel listener is passive, so it could not keep the page from scrolling
  const stepRef = useRef(onWheelStep);
  stepRef.current = onWheelStep;
  useEffect(() => {
    const el = boardBox.current;
    if (!el) return;
    const stepper = wheelStepper();
    const onWheel = (e: WheelEvent) => {
      if (!stepRef.current) return;
      e.preventDefault();
      const d = stepper(e.deltaY, e.deltaMode);
      if (d) stepRef.current(d);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const hasEval = evalBar != null && evalBar !== false;
  return (
    <div ref={box} data-frame style={{ padding: PAD }}
      className={`flex h-screen w-full overflow-y-hidden ${size.fits ? 'justify-center overflow-x-hidden' : 'justify-start overflow-x-auto'}`}>
      {!hasEval && <div aria-hidden className="shrink-0" style={{ width: size.evalW + GAP_RAIL }} />}
      <div className="flex shrink-0 flex-col items-center gap-1.5" style={{ width: RAIL_W, paddingTop: BAR_H }}>{rail}</div>
      {hasEval && <div className="flex shrink-0" style={{ width: size.evalW, marginLeft: GAP_RAIL, marginTop: BAR_H, height: size.board }}>{evalBar}</div>}
      <div className="flex shrink-0 flex-col" style={{ width: size.board, marginLeft: GAP_EVAL }}>
        <div className="flex items-center" style={{ height: BAR_H }}>{top}</div>
        <div ref={boardBox} data-board-box style={{ width: size.board, height: size.board }}>{board}</div>
        <div className="flex items-center" style={{ height: BAR_H }}>{bottom}</div>
      </div>
      {/* beside the board as tall as the board; a swipe away on a phone, where the board is small, as tall as the window */}
      <div className="relative flex shrink-0 flex-col" style={{ width: size.side, marginLeft: GAP_SIDE, marginTop: BAR_H, height: size.fits ? size.board : `calc(100dvh - ${BAR_H + 2 * PAD + BOTTOM_MENU}px)` }}>{side}</div>
    </div>
  );
}
