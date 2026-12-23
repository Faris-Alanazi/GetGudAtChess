// The study board: a position with every tool of the analysis board (the engine and its score bar, Best, Threat, Why?,
// save, flip, his own tries), for the pages that teach: a puzzle once it is over, a mistake, a line of the course, a
// game he played out. While he still has to find the answer (`open` false) every tool is locked and the engine rests.
// The practice pages may use the hints and "Why?" only through here (ui/hints/guard.test.ts, why/guard.test.ts).
//
//   const study = useStudy({ startFen, line, at, bottom: 'white', open: solved, why: { at: 1, input }, save });
//   <BoardFrame rail={<StudyRail study={study} />} evalBar={<StudyEvalBar study={study} />} onWheelStep={study.wheel}
//     board={<Board {...study.board} />} side={… <StudyLines study={study} /> <StudyMoves study={study} /> …} />
import { useEffect, useMemo, useState } from 'react';
import type { Bookmark, Color, EngineLine } from '../../contracts/types';
import { readEngineSettings } from '../../engine/settings';
import { useLiveLines } from '../../engine/useLiveLines';
import { useApp } from '../../store/useApp';
import { inputFromMoves } from '../../why/views';
import type { WhyInput } from '../../why/why';
import type { BoardProps, BoardShape } from '../board/Board';
import { playSound } from '../board/sounds';
import { samePosition } from '../bookmarks/BookmarkButton';
import { hintEngine, useHintArrows, useHintKeys, withHints } from '../hints';
import { useWhy, type WhyStart, type WhyState } from '../why/useWhy';
import { barOf, lineFrom, played, sameUntil, stepsOf, type StudyStep } from './line';

export type { StudyStep } from './line';

export interface StudyOptions {
  /** The position before the first move of the line. */
  startFen: string;
  /** The page's own line: the answer of a puzzle, a game, a line of the course ("e2e4" or "e4"). None: a free board. */
  line?: readonly string[];
  /** Where it stands at first: how many moves of the line are on the board. A new startFen, line or `at` starts again there. */
  at?: number;
  /** His side: it stands at the bottom at first, and Why? speaks about its moves. */
  bottom: Color;
  /** false while he still has to find the answer: the tools are locked, the engine rests, the board takes no moves. */
  open: boolean;
  /** What Why? explains when `at` moves of the line are on the board (a finished puzzle: the position he had to solve,
   *  with the move he tried). Elsewhere it explains the last move on the board. */
  why?: { at: number; input: WhyInput | null };
  /** For a page that goes from item to item: Why? starts anew with each of them, open or closed. Without it Why? stays
   *  as he left it. */
  whyStart?: WhyStart;
  /** The page's own arrows on its line, for the step on the board (0: the start). */
  marks?: (at: number) => BoardShape[];
  /** Where a saved position comes from, in plain words ("A puzzle about forks"). */
  save?: { label: string; source: Bookmark['source']; gameId?: string; ply?: number };
}

export interface Study {
  open: boolean;
  startFen: string;
  /** The moves on the board: the page's line, or his own tries from where he left it. */
  steps: StudyStep[];
  /** How many of them are on the board, and the position there. */
  at: number;
  fen: string;
  go: (at: number) => void;
  /** A move (uci): along the line, or a try of his own. Tells whether it was legal. */
  play: (uci: string) => boolean;
  /** He left the page's line; `backToLine` puts it back, where he left it. */
  astray: boolean;
  backToLine: () => void;
  /** Shows a line that starts from one of the positions of these moves ("if you take back…"): its first move is on the
   *  board, the others follow. False: that position is not among them. */
  playLine: (fen: string, moves: readonly string[]) => boolean;
  /** For the board frame: the mouse wheel steps through the moves (undefined while locked). */
  wheel: ((d: -1 | 1) => void) | undefined;
  bottom: Color;
  flip: () => void;
  /** Spread on <Board>: the position, the last move, the arrows, and his own tries. */
  board: Pick<BoardProps, 'fen' | 'orientation' | 'lastMove' | 'movable' | 'onMove' | 'shapes'>;
  /** The engine is on (his choice is remembered for every study board) and may run now. */
  engineOn: boolean;
  toggleEngine: () => void;
  engine: { lines: EngineLine[]; thinking: boolean };
  /** The score bar: White's winning chance, once the engine has one. */
  whiteWin?: number;
  mate?: number;
  hints: { waiting: boolean; problem: string | null };
  why: WhyState;
  saved: boolean;
  toggleSaved: () => void;
}

const ENGINE_NOTE = 'cc-study-engine';
/** On at first: the point of the study is to see. His own choice is kept. */
const engineNote = {
  read(): boolean {
    try { return localStorage.getItem(ENGINE_NOTE) !== '0'; } catch { return true; }
  },
  write(on: boolean) {
    try { localStorage.setItem(ENGINE_NOTE, on ? '1' : '0'); } catch { /* the choice is only not remembered */ }
  },
};

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function useStudy(o: StudyOptions): Study {
  const { startFen, open } = o;
  const line = o.line ?? [];
  const at0 = o.at ?? 0;
  const key = `${startFen}|${line.join(' ')}|${at0}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const own = useMemo(() => stepsOf(startFen, line), [startFen, line.join(' ')]);
  const fresh = () => ({ key, steps: own, at: Math.min(at0, own.length) });
  const [state, setState] = useState(fresh);
  // a new puzzle, line or starting step: begin again there (React's own way to follow a changed prop)
  let now = state;
  if (state.key !== key) { now = fresh(); setState(now); }
  const { steps, at } = now;
  const fen = at === 0 ? startFen : steps[at - 1].fen;

  const [turned, setTurned] = useState<{ side: Color; flipped: boolean }>({ side: o.bottom, flipped: false });
  const flipped = turned.side === o.bottom && turned.flipped;
  const bottom: Color = flipped ? (o.bottom === 'white' ? 'black' : 'white') : o.bottom;
  const flip = () => setTurned({ side: o.bottom, flipped: !flipped });

  const go = (to: number) => setState((s) => (s.key === key ? { ...s, at: Math.max(0, Math.min(s.steps.length, to)) } : s));
  function play(uci: string): boolean {
    if (!open) return false;
    const p = played(startFen, steps, at, uci);
    if (!p) return false;
    setState({ key, ...p });
    return true;
  }
  const same = sameUntil(steps, own);
  const astray = own.length > 0 && same < steps.length;
  const backToLine = () => setState({ key, steps: own, at: same });
  function playLine(from: string, moves: readonly string[]): boolean {
    const p = open ? lineFrom(startFen, steps, from, moves) ?? lineFrom(startFen, own, from, moves) : null;
    if (p) setState({ key, ...p });
    return !!p;
  }

  // ----- the engine: its lines, and the score bar -----
  const [engineWish, setEngineWish] = useState(engineNote.read);
  const engineOn = open && engineWish;
  const toggleEngine = () => {
    engineNote.write(!engineWish);
    setEngineWish(!engineWish);
  };
  const set = readEngineSettings(useApp((s) => s.settings));
  const live = useLiveLines(engineOn ? fen : null, { engine: set.engine, lines: set.boardLines, seconds: set.boardSeconds, on: engineOn });
  useEffect(() => {
    // the Best arrow uses these lines: no second search of the same position
    if (live.update?.lines.length) hintEngine.prime(fen, live.update.lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.update]);
  const bar = engineOn ? barOf(fen, live.update) : {};

  // ----- Best, Threat and Why? -----
  const hints = useHintArrows({ fen, enabled: open });
  useHintKeys(open);
  const onLine = at <= same;
  const input = !open ? null : o.why && o.why.at === at && onLine ? o.why.input : inputFromMoves(startFen, steps.slice(0, at), o.bottom);
  const why = useWhy(input, [], { start: o.whyStart });
  const view = open ? why.view : null;

  // ----- the saved position -----
  const mark = useApp((s) => s.bookmarks.find((b) => samePosition(b.fen, fen)));
  const saveBookmark = useApp((s) => s.saveBookmark);
  const removeBookmark = useApp((s) => s.removeBookmark);
  function toggleSaved() {
    if (mark) return void removeBookmark(mark.id);
    const t = Date.now();
    const from = o.save ?? { label: 'A position from practice', source: 'practice' as const };
    void saveBookmark({ id: `bm-${t}-${Math.floor(Math.random() * 1e6)}`, fen, createdAt: t, orientation: bottom, ...from });
  }

  // keys: F flips at any time; the arrows, Home and End step through the moves once the answer is out
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f') flip();
      else if (!open) return;
      else if (e.key === 'ArrowLeft') go(at - 1);
      else if (e.key === 'ArrowRight') go(at + 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(steps.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const last = at > 0 ? steps[at - 1] : undefined;
  const elsewhere = !!view && view.fen !== fen;
  const marks = open && onLine ? (o.marks?.(at) ?? []) : [];
  return {
    open, startFen, steps, at, fen, go, play, astray, backToLine, playLine,
    wheel: open ? (d) => go(at + d) : undefined,
    bottom, flip,
    board: {
      fen: view?.fen ?? fen,
      orientation: bottom,
      lastMove: last && !elsewhere ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
      movable: open && !elsewhere ? 'both' : 'none',
      onMove: (from, to, promotion) => { if (!play(from + to + (promotion ?? ''))) playSound('error'); },
      shapes: view ? why.shapes : withHints(marks, hints.shapes),
    },
    engineOn, toggleEngine,
    engine: { lines: engineOn ? (live.update?.lines ?? []) : [], thinking: engineOn && !live.update?.done },
    ...bar,
    hints: { waiting: hints.waiting, problem: hints.problem },
    why,
    saved: !!mark, toggleSaved,
  };
}
