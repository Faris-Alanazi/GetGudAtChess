// The drawn board: coloured squares, the letters on its edge, the pieces, and the piece in the hand. It shows the position
// it is given and says what the hand did; it plays nothing by itself. Board.tsx (every page) and EditorBoard.tsx (setting up
// a position) put their own layers over it.
//   placement.ts  a FEN read into pieces        slides.ts  which piece went where      hand.ts  tap, drag, drop, let go
//   geometry.ts   squares and their places      room.ts    how large it is drawn       marks.ts the coloured squares
import {
  memo, useEffect, useImperativeHandle, useMemo, useRef, useState,
  type HTMLAttributes, type Ref,
} from 'react';
import type { Color } from '../../../contracts/types';
import '../pieces.css';
import './core.css';
import { cellStyle, isLightSquare, shiftOf, squareOf, squareUnder } from './geometry';
import type { Deed, Table } from './hand';
import { litSquares } from './marks';
import { colorOf, letterOf, pieceCode, readPlacement, type Piece } from './placement';
import { useRoom } from './room';
import { follow, forget, sceneOf } from './slides';
import { useHand, type PointerLike } from './useHand';

/** What the board can be asked from outside. */
export interface CoreHandle {
  root: HTMLDivElement | null;
  /** The square under a point of the screen; null beside the board. Looked up anew each time: things above the board come and go. */
  squareAt: (x: number, y: number) => string | null;
  /** A new piece, pressed beside the board: it comes into the hand when it is dragged. */
  take: (piece: Piece, e: PointerLike) => void;
}

interface CoreProps extends HTMLAttributes<HTMLDivElement> {
  /** The position: a FEN, or its first field alone. */
  fen: string;
  orientation: Color;
  /** The coloured squares, by square: the classes of core.css ("last-move", "check", "hl-red hl-ring"). */
  marks?: Readonly<Record<string, string>>;
  /** Whose pieces can be picked up now; null: nobody's. */
  side?: Table['side'];
  /** Where each piece may go; null: anywhere, and off the board. */
  dests?: Table['dests'];
  /** The legal squares of the picked piece are shown. */
  showDests?: boolean;
  /** How long a piece slides to its new square, in ms; 0: it stands there at once. */
  slideMs?: number;
  /** A small picture of a position: nothing to press, no letters on its edge. */
  picture?: boolean;
  onDeed?: (deed: Deed) => void;
  /** The left button, a finger or a pen went down on this square. */
  onSquare?: (square: string) => void;
  ref?: Ref<CoreHandle>;
}

const NO_MARKS = {};
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];

export function BoardCore({
  fen, orientation, marks = NO_MARKS, side = null, dests = null, showDests = false, slideMs = 0, picture = false,
  onDeed, onSquare, ref, className = '', style, children, ...rest
}: CoreProps) {
  const placement = fen.split(' ')[0];
  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  useRoom(line, root);

  // ----- the hand -----
  const pieces = useMemo(() => readPlacement(placement), [placement]);
  const table = useMemo(() => ({ pieces, side, dests }), [pieces, side, dests]);
  const squareAt = (x: number, y: number) => (board.current ? squareUnder(x, y, board.current.getBoundingClientRect(), orientation) : null);
  /** The move he makes by dropping a piece: it stands there already, so it does not slide when the page plays it. */
  const [dropped, setDropped] = useState<{ from: string; to: string } | null>(null);
  const { hand: { picked, press }, carried, press: pressSquare, take } = useHand({
    table, squareAt, root, board,
    onDeed: (deed) => {
      if (deed.type === 'move' && deed.byHand) setDropped({ from: deed.from, to: deed.to });
      onDeed?.(deed);
    },
  });
  // The page plays a move in the same moment. A position that comes later is another matter.
  useEffect(() => {
    if (!dropped) return;
    const frame = requestAnimationFrame(() => setDropped(null));
    return () => cancelAnimationFrame(frame);
  }, [dropped]);

  // ----- the pieces, and where each came from -----
  const [shown, setShown] = useState(() => ({ placement, orientation, scene: sceneOf(placement) }));
  if (shown.placement !== placement || shown.orientation !== orientation) {
    const how = { fade: slideMs > 0, still: shown.orientation !== orientation, byHand: dropped };
    setShown({ placement, orientation, scene: follow(shown.scene, placement, how) });
  }
  const gone = (id: number) => setShown((s) => ({ ...s, scene: forget(s.scene, id) }));

  useImperativeHandle(ref, () => ({ get root() { return root.current; }, squareAt, take: (piece, e) => take(e, letterOf(piece)) }));

  const lifted = press?.lifted ? press : null;
  const targets = (picked && showDests && dests?.get(picked)) || [];
  const lit = litSquares({ page: marks, picked, targets, pieces, over: lifted?.over ?? null });
  // A page draws its board again and again (a new line of the engine, a hint, a clock). The pieces are only made again when
  // one of them changed, or what he has in his hand.
  const standing = shown.scene.pieces;
  const pale = lifted?.from ?? null;
  const drawnPieces = useMemo(() => standing.map((p) => {
    const code = pieceCode(p.letter);
    return (
      <div
        key={p.id}
        data-piece={p.gone ? undefined : code}
        data-square={p.gone ? undefined : p.square}
        data-gone={p.gone ? code : undefined}
        className={`cc-piece ${pictureOf(p.letter)}${p.moved ? ' moved' : ''}${p.still ? ' still' : ''}${p.square === pale && !p.gone ? ' pale' : ''}`}
        style={{ transform: shiftOf(p.square, orientation) }}
      />
    );
  }), [standing, orientation, pale]);
  return (
    <div
      {...rest}
      ref={root}
      className={`cc-board ${className}`}
      style={{ ...style, ['--slide' as string]: `${slideMs}ms` }}
      // the right button draws on a board: it opens no menu
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={line} className="cc-room" />
      <div
        ref={board}
        data-board
        data-orientation={orientation}
        className={`cc-drawn${picture ? '' : ' live'}${side ? ' can-move' : ''}`}
        onPointerDown={picture ? undefined : (e) => {
          const square = e.button === 0 ? squareAt(e.clientX, e.clientY) : null;
          if (!square) return;
          onSquare?.(square);
          pressSquare(e, square);
        }}
        // the text box he was typing in keeps the keys, and nothing on the page gets selected
        onMouseDown={picture ? undefined : (e) => e.preventDefault()}
      >
        {lit.map(([sq, classes]) => <div key={sq} data-square={sq} className={`cc-square ${classes}`} style={cellStyle(sq, orientation)} />)}
        {!picture && <Letters orientation={orientation} />}
        {drawnPieces}
      </div>
      {standing.filter((p) => p.gone).map((p) => <After key={p.id} ms={slideMs + 50} run={() => gone(p.id)} />)}
      {children}
      {lifted?.letter && <div ref={carried} data-hand={pieceCode(lifted.letter)} className={`cc-piece cc-hand ${pictureOf(lifted.letter)}`} />}
    </div>
  );
}

/** The classes that give a piece its picture ("K": "wK white"). */
const pictureOf = (letter: string) => `${pieceCode(letter)} ${colorOf(letter)}`;

/** Does something once, a while after it came to the board: a taken piece leaves the page when it has faded out. Each has a
 *  clock of its own, so quick steps through a game do not keep the earlier ones waiting. */
function After({ ms, run }: { ms: number; run: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(run, ms);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** 8 to 1 down the left-hand side, a to h along the bottom (or the other way round, when Black is at the bottom). */
const Letters = memo(function Letters({ orientation }: { orientation: Color }) {
  const letter = (col: number, row: number, part: 0 | 1) => {
    const sq = squareOf(col, row, orientation)!;
    return <span key={sq} className={isLightSquare(sq) ? 'on-light' : 'on-dark'}>{sq[part]}</span>;
  };
  return (
    <>
      <div className="cc-letters ranks" aria-hidden>{EIGHT.map((row) => letter(0, row, 1))}</div>
      <div className="cc-letters files" aria-hidden>{EIGHT.map((col) => letter(col, 7, 0))}</div>
    </>
  );
});
