import {
  useEffect, useMemo, useRef, useState,
  type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode,
} from 'react';
import { Chess } from 'chess.js';
import { X } from 'lucide-react';
import type { Color } from '../../contracts/types';
import { legalDests } from '../../core';
import { useApp } from '../../store/useApp';
import { ARROW, arrowPolygon, pieceKeyOf, polygonPoints } from './arrows';
import { markVars, type MarkIcon, type MarkKey } from './labels';
import { BoardCore, type CoreHandle } from './core/BoardCore';
import { cellOf, cellStyle } from './core/geometry';
import type { Deed } from './core/hand';
import { moved, readPlacement } from './core/placement';
import './board-effects.css';
import { MarkGlyph } from './MarkGlyph';
import { usePen } from './pen';
import { SquareNames } from './SquareNames';
import { playSound, setSoundSet, setSoundVolume, type PieceKind } from './sounds';
import { STAMP, impactAt } from './stamps';
import { themeById, themeVars } from './themes';

export type Brush = 'green' | 'red' | 'blue' | 'yellow' | 'orange';
/** An arrow (orig + dest) or, without dest, a coloured square. `label` is a short text in the square's corner. */
export interface BoardShape { orig: string; dest?: string; brush?: Brush; label?: string }
/** A whole square coloured under the piece: one of the four drawing colours, or the colour of a move mark. */
export interface BoardHighlight { square: string; color: Brush | MarkKey }
/** A move mark in a corner of a square, inside the square. `effect` plays once when the mark appears. */
export interface BoardBadge {
  square: string;
  text: string;
  color: string;
  /** Colour of the sign on top of `color` (white when left out). */
  fg?: string;
  /** An icon shown instead of the text. */
  icon?: MarkIcon;
  /** The mark this badge stands for: it lands like a stamp, each mark in its own way (stamps.ts). */
  effect?: MarkKey | null;
}
/** A small round sign in the top-left corner of a square, inside it: Board vision's "!" (the piece there lost its protector). */
export interface BoardSign { square: string; text: string; tone: 'red' | 'blue' }
export interface BoardProps {
  fen: string;
  orientation?: Color;
  lastMove?: [string, string];
  check?: boolean;
  movable?: 'white' | 'black' | 'both' | 'none';
  free?: boolean;
  onMove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => void;
  /** He drew an arrow of his own (the coach takes it as an answer). Not called when he takes one away again. */
  onArrow?: (from: string, to: string) => void;
  shapes?: BoardShape[];
  /** Whole squares coloured under the pieces. */
  highlights?: BoardHighlight[];
  /** A dashed red ring round the piece on each of these squares (Safe?: right after my move, they can take it). */
  rings?: string[];
  /** Small round signs in a corner of a square (Board vision's "!"). */
  signs?: BoardSign[];
  badge?: BoardBadge | null;
  /** A small picture of a position (the cards of the openings): no square names, no letters on the edge, nothing to draw on. */
  picture?: boolean;
  /** A page's own layer over the board (tap targets, say). It is exactly as large as the drawn board. */
  overlay?: ReactNode;
  className?: string;
}

type Promo = 'q' | 'r' | 'b' | 'n';
/** The pieces a pawn can become. They are shown with the board's own pictures (pieces.css), which have no cross. */
const PROMO_PIECES: { p: Promo; name: string; role: string }[] = [
  { p: 'q', name: 'Queen', role: 'queen' },
  { p: 'r', name: 'Rook', role: 'rook' },
  { p: 'b', name: 'Bishop', role: 'bishop' },
  { p: 'n', name: 'Knight', role: 'knight' },
];

/**
 * Arrow colours. An arrow is a little see-through and is drawn over the pieces, from the edge of the piece it
 * starts from to the edge of the piece it points at (arrows.ts). Deep shades, so a head shows on a coloured square.
 */
export const ARROW_COLOR: Record<Brush, string> = { green: '#159947', red: '#d81e1e', blue: '#0f73cf', yellow: '#d99a00', orange: '#eb7a00' };
const isBrush = (c: string): c is Brush => c === 'green' || c === 'red' || c === 'blue' || c === 'yellow' || c === 'orange';
/** The colours of the move marks, as CSS variables for the coloured squares. */
const MARK_VARS = markVars();
const sameSide = (a: string, b: string) => (a === a.toUpperCase()) === (b === b.toUpperCase());

/** The piece letter on a square of a FEN ("P", "n"...), or undefined. */
function pieceAt(fen: string, sq: string): string | undefined {
  const rows = fen.split(' ')[0].split('/');
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]);
  const row = rows[8 - rank];
  if (!row || file < 0 || file > 7) return undefined;
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) f += Number(ch);
    else {
      if (f === file) return ch;
      f++;
    }
  }
  return undefined;
}

/** Where a capture happened, when the caller did not say: a square that changed hands. */
function captureSquare(prev: string, next: string): string | undefined {
  for (const f of 'abcdefgh') {
    for (let r = 1; r <= 8; r++) {
      const sq = f + r;
      const a = pieceAt(prev, sq);
      const b = pieceAt(next, sq);
      if (a && b && a !== b && (a === a.toUpperCase()) !== (b === b.toUpperCase())) return sq;
    }
  }
  return undefined;
}

const pieceCount = (fen: string) => (fen.split(' ')[0].match(/[a-z]/gi) ?? []).length;

/** Asks chess.js about a position; no when it cannot be read. */
function ask(fen: string, question: (c: Chess) => boolean): boolean {
  try {
    return question(new Chess(fen));
  } catch {
    return false;
  }
}

function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  const [v, setV] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setV(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return v;
}

/** The badge's edge classes: on the board's top row or right-hand column as seen on screen, it moves in. */
function badgeEdges(sq: string, orientation: Color): string {
  const { col, row } = cellOf(sq, orientation);
  return `${col === 7 ? 'cc-badge-edge-x' : ''} ${row === 0 ? 'cc-badge-edge-y' : ''}`;
}

const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  const d = i % 2 ? 4.5 : 7;
  return { dx: `${(Math.cos(a) * d).toFixed(2)}cqw`, dy: `${(Math.sin(a) * d).toFixed(2)}cqw` };
});

interface UserArrow { orig: string; dest: string; brush: Brush }
type Fx = { id: number; kind: 'capture' | 'end' | 'ink' | 'ring' | 'ring2' | 'sparkle' | 'redflash'; square?: string; color?: string };

function brushFromKeys(e: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): Brush {
  if (e.shiftKey) return 'green';
  if (e.ctrlKey || e.metaKey) return 'yellow';
  if (e.altKey) return 'blue';
  return 'red';
}

export function Board(props: BoardProps) {
  const {
    fen, orientation = 'white', lastMove, movable = 'none', free = false, shapes, highlights, rings, signs, badge, overlay, className,
  } = props;
  const settings = useApp((s) => s.settings);
  const reduced = useReducedMotion();
  const effectsOn = settings.boardEffects !== false && !reduced;
  const core = useRef<CoreHandle>(null);
  const [asked, setAsked] = useState<{ from: string; to: string; white: boolean; fen: string } | null>(null);
  /** The open question what a pawn becomes. It is about one position: another one takes it away. */
  const promo = asked?.fen === fen ? asked : null;

  // ----- the player's own drawings: on every board, always -----
  // With a mouse the right button draws. While the pen is on (pen.ts, one switch for all boards), a tap colours
  // a square and a drag draws an arrow, and pieces do not move.
  const penOn = usePen((s) => s.on);
  const penBrush = usePen((s) => s.brush);
  const wipe = usePen((s) => s.wipe);
  const touchDraw: Brush | null = penOn && !props.picture ? penBrush : null;
  const [userSquares, setUserSquares] = useState<Record<string, Brush>>({});
  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const drawStart = useRef<{ sq: string; pointer: number } | null>(null);
  const hasDrawings = userArrows.length > 0 || Object.keys(userSquares).length > 0;
  useEffect(() => {
    setUserSquares({});
    setUserArrows([]);
  }, [fen, wipe]);

  const turn: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const inCheck = useMemo(() => ask(fen, (c) => c.inCheck()), [fen]);
  const check = props.check ?? inCheck;

  // Whose pieces can be picked up: only of the side to move. Nobody's while the pen is on or a question is open.
  const side = props.picture || touchDraw || promo ? null : free ? 'both' : movable === 'both' || movable === turn ? turn : null;
  const dests = useMemo(() => {
    if (free) return null;
    try {
      return side ? legalDests(fen) : new Map<string, string[]>();
    } catch {
      return new Map<string, string[]>();
    }
  }, [fen, free, side]);

  // Squares: given highlights, then the callers' square shapes, then the player's own (their win).
  const squareColors = useMemo(() => {
    const m = new Map<string, Brush | MarkKey>();
    for (const h of highlights ?? []) m.set(h.square, h.color);
    for (const s of shapes ?? []) if (!s.dest) m.set(s.orig, s.brush ?? 'green');
    for (const [sq, c] of Object.entries(userSquares)) m.set(sq, c);
    return m;
  }, [highlights, shapes, userSquares]);

  // The classes of the squares (core/core.css has their look). One square can wear several.
  const marks: Record<string, string> = {};
  const mark = (sq: string, cls: string) => { marks[sq] = marks[sq] ? `${marks[sq]} ${cls}` : cls; };
  for (const sq of promo ? [promo.from, promo.to] : lastMove ?? []) mark(sq, 'last-move');
  if (check) for (const [sq, letter] of readPlacement(fen)) if (letter === (turn === 'white' ? 'K' : 'k')) mark(sq, 'check');
  squareColors.forEach((c, sq) => mark(sq, isBrush(c) ? `hl-${c}` : `hl-m-${c}`));
  // the ring joins the square's own colour: it is drawn over the square, so a last move never hides it
  for (const sq of rings ?? []) mark(sq, 'hl-ring');
  if (pending) mark(pending, 'hl-pending');

  // Every arrow to draw: the page's first, then the player's own.
  const arrows = useMemo(() => {
    const list: UserArrow[] = [];
    for (const s of shapes ?? []) if (s.dest) list.push({ orig: s.orig, dest: s.dest, brush: s.brush ?? 'green' });
    return [...list, ...userArrows];
  }, [shapes, userArrows]);

  // The board shows only what the page gives it. The page answers a move with the new position in the same moment, or it
  // does not, and then the piece stands where it stood.
  function onDeed(deed: Deed) {
    if (deed.type !== 'move') return;
    const { from, to } = deed;
    const piece = pieceAt(fen, from);
    if (!free && piece?.toLowerCase() === 'p' && (to[1] === '8' || to[1] === '1')) setAsked({ from, to, white: piece === 'P', fen });
    else props.onMove?.(from, to);
  }

  function choosePromo(piece: Promo | null) {
    setAsked(null);
    if (promo && piece) props.onMove?.(promo.from, promo.to, piece);
  }

  // ----- drawing with the mouse (right button) and, in touch draw mode, with taps and drags -----
  const squareFromPoint = (x: number, y: number) => core.current?.squareAt(x, y) ?? null;

  function finishDrawing(from: string, to: string | null, brush: Brush) {
    if (!to) return;
    if (from === to) {
      setUserSquares((m) => {
        const next = { ...m };
        if (next[to] === brush) delete next[to];
        else next[to] = brush;
        return next;
      });
    } else {
      setUserArrows((list) => {
        const same = (a: UserArrow) => a.orig === from && a.dest === to;
        const existing = list.find(same);
        if (existing && existing.brush === brush) return list.filter((a) => !same(a));
        return [...list.filter((a) => !same(a)), { orig: from, dest: to, brush }];
      });
      if (!userArrows.some((a) => a.orig === from && a.dest === to && a.brush === brush)) props.onArrow?.(from, to);
    }
  }

  function onPointerDownCapture(e: ReactPointerEvent<HTMLDivElement>) {
    if (touchDraw || promo || props.picture) return;
    if (e.button === 2) {
      const sq = squareFromPoint(e.clientX, e.clientY);
      if (sq) drawStart.current = { sq, pointer: e.pointerId };
    } else if (e.button === 0 && hasDrawings) {
      setUserSquares({});
      setUserArrows([]);
    }
  }
  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = drawStart.current;
    if (!start || touchDraw || e.button !== 2) return;
    drawStart.current = null;
    finishDrawing(start.sq, squareFromPoint(e.clientX, e.clientY), brushFromKeys(e));
  }

  function onTouchDown(e: ReactPointerEvent<HTMLDivElement>) {
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawStart.current = { sq, pointer: e.pointerId };
    setPending(sq);
  }
  function onTouchUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = drawStart.current;
    drawStart.current = null;
    setPending(null);
    if (!start || !touchDraw) return;
    finishDrawing(start.sq, squareFromPoint(e.clientX, e.clientY), touchDraw);
  }

  // ----- effects -----
  const [fx, setFx] = useState<Fx[]>([]);
  const fxId = useRef(0);
  function addFx(f: Omit<Fx, 'id'>, ms = 700) {
    const id = ++fxId.current;
    setFx((list) => [...list, { ...f, id }]);
    window.setTimeout(() => setFx((list) => list.filter((x) => x.id !== id)), ms);
  }
  function shake(strength: number) {
    core.current?.root?.animate?.(
      [
        { transform: 'translateX(0)' },
        { transform: `translateX(${-strength}px) rotate(${-strength / 8}deg)` },
        { transform: `translateX(${strength}px) rotate(${strength / 8}deg)` },
        { transform: `translateX(${-strength / 2}px)` },
        { transform: 'translateX(0)' },
      ],
      { duration: 380, easing: 'ease-out' },
    );
  }

  // Sounds and effects follow the position.
  useEffect(() => {
    setSoundSet(settings.soundSet);
    setSoundVolume(settings.soundVolume);
  }, [settings.soundSet, settings.soundVolume]);
  const prevFen = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevFen.current;
    prevFen.current = fen;
    // a small picture of a position that shows another one: nobody has moved a piece
    if (prev === null || prev === fen || free || props.picture) return;
    const captured = pieceCount(fen) < pieceCount(prev);
    // Castling and promotion, read from the move itself (only when the move really leads from the old position to this one).
    const [from, to] = lastMove ?? [];
    const mover = from ? pieceAt(prev, from) : undefined;
    const landed = to ? pieceAt(fen, to) : undefined;
    const real = !!mover && !!landed && !!from && !!to && !pieceAt(fen, from) && sameSide(mover, landed);
    const castled = real && mover!.toLowerCase() === 'k' && Math.abs(from!.charCodeAt(0) - to!.charCodeAt(0)) === 2;
    const promoted = real && mover!.toLowerCase() === 'p' && landed!.toLowerCase() !== 'p';
    // A game-ending move sounds like the move it is (a checkmate is a check); the result sound is the page's job.
    // Which square and which piece: each sounds a little different, and the left of the board is heard on the left.
    const file = real ? to!.charCodeAt(0) - 100.5 : 0;
    const place = real ? { square: to, piece: mover!.toLowerCase() as PieceKind, side: (orientation === 'black' ? -file : file) / 3.5 } : {};
    playSound(check ? 'check' : promoted ? 'promote' : captured ? 'capture' : castled ? 'castle' : 'move', place);
    if (!effectsOn) return;
    if (captured) {
      const sq = lastMove?.[1] ?? captureSquare(prev, fen);
      if (sq) addFx({ kind: 'capture', square: sq }, 500);
    }
    if (ask(fen, (c) => c.isCheckmate() || c.isStalemate())) addFx({ kind: 'end' }, 650);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  // A move mark's effect plays when the mark changes (not when the page first opens).
  const badgeKey = badge ? `${fen}|${badge.square}|${badge.text}` : '';
  const prevBadge = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevBadge.current;
    prevBadge.current = badgeKey;
    if (prev === null || prev === badgeKey || !badge || !effectsOn) return;
    if (!badge.effect) return;
    const stamp = STAMP[badge.effect];
    const { square, color } = badge;
    // the ring, the sparks, the flash and the shake start at the moment the stamp hits the square
    const timer = window.setTimeout(() => {
      if (stamp.ring >= 1) {
        addFx({ kind: 'ink', square, color }, 450);
        addFx({ kind: 'ring', square, color }, 600);
      }
      if (stamp.ring >= 2) addFx({ kind: 'ring2', square, color }, 760);
      if (stamp.sparks) addFx({ kind: 'sparkle', square, color }, 650);
      if (stamp.flash) addFx({ kind: 'redflash' }, 500);
      if (stamp.shake) shake(stamp.shake);
    }, impactAt(badge.effect));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeKey]);

  const labels = (shapes ?? []).filter((s) => !s.dest && s.label);
  const names = settings.squareNames === true && !props.picture;

  const theme = themeById(settings.boardTheme);
  const rootClass = [
    `pieces-${settings.pieceSet === 'symbols' ? 'symbols' : 'classic'}`,
    effectsOn ? 'cc-fx-on' : '',
    names || props.picture || !settings.showCoordinates ? 'cc-coords-off' : '',
    className ?? '',
  ].filter(Boolean).join(' ');
  return (
    <BoardCore
      ref={core}
      // while it is asked what the pawn becomes, it stands on the last row
      fen={promo ? moved(fen, promo.from, promo.to) : fen}
      orientation={orientation}
      marks={marks}
      side={side}
      dests={dests}
      showDests={settings.showLegalMoves}
      slideMs={effectsOn && !props.picture ? Math.min(600, settings.animationMs) : 0}
      picture={props.picture}
      onDeed={onDeed}
      className={rootClass}
      style={{ ...themeVars(theme), ...MARK_VARS } as CSSProperties}
      onPointerDownCapture={onPointerDownCapture}
      onPointerUp={onPointerUp}
    >
      {/* Arrows: over the pieces. Each one starts at the edge of its own piece and stops at the edge of the piece it points at. */}
      <svg className="cc-arrows" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden>
        {arrows.map((a, i) => {
          const shape = arrowPolygon(a.orig, a.dest, orientation, (sq) => pieceKeyOf(pieceAt(fen, sq)));
          if (!shape) return null;
          return (
            <polygon
              // with its place in the list: the page and the player can draw the very same arrow
              key={`${i}${a.orig}${a.dest}${a.brush}`}
              className="cc-arrow"
              points={polygonPoints(shape)}
              fill={ARROW_COLOR[a.brush]}
              fillOpacity={ARROW.opacity}
            />
          );
        })}
      </svg>
      {/* the square with the move badge shows no name: the badge sits on that corner */}
      {names && <SquareNames orientation={orientation} but={badge?.square} />}
      <div className="cc-fx-layer" aria-hidden>
        {labels.map((s) => (
          <div key={`lbl-${s.orig}`} className="cc-fx-cell" style={cellStyle(s.orig, orientation)}>
            <span className="cc-corner-label">{s.label}</span>
          </div>
        ))}
        {(signs ?? []).map((s) => (
          <div key={`sign-${s.square}`} className="cc-fx-cell" style={cellStyle(s.square, orientation)}>
            <span className="cc-sign" style={{ background: ARROW_COLOR[s.tone] }}>{s.text}</span>
          </div>
        ))}
        {fx.map((f) =>
          f.kind === 'end' ? (
            <div key={f.id} className="cc-fx-end" />
          ) : f.kind === 'redflash' ? (
            <div key={f.id} className="cc-fx-redflash" />
          ) : f.square ? (
            <div key={f.id} className="cc-fx-cell" style={{ ...cellStyle(f.square, orientation), ['--fx' as string]: f.color }}>
              {f.kind === 'capture' && <div className="absolute inset-0 cc-fx-capture" />}
              {f.kind === 'ink' && <div className="absolute inset-0 cc-fx-ink" />}
              {f.kind === 'ring' && <div className="absolute inset-0 cc-fx-ring" />}
              {f.kind === 'ring2' && <div className="absolute inset-0 cc-fx-ring cc-fx-ring-2" />}
              {f.kind === 'sparkle' &&
                SPARKS.map((s, i) => (
                  <span key={i} className="cc-spark" style={{ ['--dx' as string]: s.dx, ['--dy' as string]: s.dy } as CSSProperties} />
                ))}
            </div>
          ) : null,
        )}
        {badge && (
          <div className="cc-fx-cell" style={cellStyle(badge.square, orientation)}>
            {/* On the square's top corner as seen on screen; moved in on the board's edge so it is never cut off. */}
            <span
              key={badgeKey}
              className={`cc-badge ${badgeEdges(badge.square, orientation)} ${badge.effect ? `cc-stamp cc-stamp-${badge.effect}` : ''}`}
              style={{ background: badge.color, color: badge.fg ?? '#fff', animationDuration: badge.effect ? `${STAMP[badge.effect].ms}ms` : undefined }}
              title={badge.text}
            >
              <MarkGlyph info={{ mark: badge.text, icon: badge.icon }} />
            </span>
          </div>
        )}
      </div>
      {touchDraw && (
        <div
          className="cc-draw-layer"
          onPointerDown={onTouchDown}
          onPointerUp={onTouchUp}
          onPointerCancel={() => { drawStart.current = null; setPending(null); }}
          aria-label="Tap a square to colour it. Drag from one square to another to draw an arrow."
        />
      )}
      {overlay && <div className="cc-over">{overlay}</div>}
      {promo && (
        <div className="cc-over cc-over-top flex items-center justify-center bg-black/55 backdrop-blur-[2px] cc-fade-in">
          <div className="rounded-2xl border border-line bg-surface p-3 shadow-2xl">
            <p className="mb-2 px-1 text-sm text-muted">Promote the pawn to</p>
            <div className="grid grid-cols-2 gap-2">
              {PROMO_PIECES.map((x) => (
                <button
                  key={x.p}
                  onClick={() => choosePromo(x.p)}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3 py-2 text-left hover:bg-line"
                >
                  <span
                    className="h-9 w-9 shrink-0 bg-contain bg-center bg-no-repeat"
                    style={{ backgroundImage: `var(--pc-${promo.white ? 'white' : 'black'}-${x.role})` }}
                    aria-hidden
                  />
                  <span className="text-sm">{x.name}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => choosePromo(null)}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm text-muted hover:bg-raised"
            >
              <X size={16} /> Cancel
            </button>
          </div>
        </div>
      )}
    </BoardCore>
  );
}

export default Board;
