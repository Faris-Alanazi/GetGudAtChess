// What the board shows, whatever the kind of item. While he still has to answer: the moves so far (soFarOf), and the
// position with whose pieces he may move, the move that is asked about and the lit squares (askingOf). Once it is over (shownOf): the line to step through, where it stands at first, its
// arrows (green the right move, red his try, orange what he played in the game), what Why? explains there, and which of
// the three questions finds the move.
import { finderOf, kindOfThemes, type Finder } from '../../framework/lines';
import { answerArrows, answerSteps } from '../../rush/run';
import type { Color } from '../../contracts/types';
import type { BoardHighlight, BoardShape } from '../board/Board';
import type { StudyOptions } from '../study';
import { moveOf } from '../train/vision/round';
import { checkedShapes } from '../train/vision/marks';
import { answerOf, gameOf, hintSquare, type FindPlay } from './find';
import { isOver, type Play } from './play';
import { safeAnswer, type SafePlay } from './safe';

/** From the saved analysis of his game, for one of his own positions: the engine's best line, and their answer to his move. */
export interface Known { pv?: string[]; punish?: string[] }

export interface Shown extends Pick<StudyOptions, 'startFen' | 'line' | 'at' | 'why' | 'marks'> {
  /** The line goes on by itself, move by move, to its end. */
  playOut: boolean;
  /** The mark on his right move, while the board stands where it began. */
  badge?: { square: string; mark: 'best' };
}

/** What he chose to look at once the answer is out: his own game instead of the best move, or one of the looks. */
export interface Sight { inGame?: boolean; look?: number }

/** The moves on the board while he still has to answer. */
export function soFarOf(p: Play): { startFen: string; line: string[] } {
  if (p.kind === 'puzzle') {
    const { lead, fen } = p.puzzle;
    return { startFen: lead?.fen ?? fen, line: p.phase === 'lead' || !lead ? p.moves : [lead.uci, ...p.moves] };
  }
  if (p.kind === 'safe') return { startFen: p.round.fen, line: p.phase === 'ask' ? [] : [p.round.uci] };
  const { picture } = moveOf(p.round);
  return { startFen: picture.fenBefore, line: p.round.phase === 'move' ? [] : [picture.uci] };
}

const arrow = (uci: string, brush: BoardShape['brush']): BoardShape => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
/** The move "Safe or not?" asks about: its arrow, and the square it goes to (the arrow of a one-step move is only its head). */
const asked = (uci: string): BoardShape[] => [arrow(uci, 'yellow'), { orig: uci.slice(2, 4), brush: 'yellow' }];
const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** His side: it stands at the bottom, also while he plays the other side's answer. */
export const sideOf = (p: Play): Color => (p.kind === 'look' ? p.round.stretch.viewer : turnOf(p.kind === 'safe' ? p.round.fen : p.puzzle.fen));

export interface Asking {
  /** Who has to answer: his side, or the other one while he plays their answer. */
  turn: Color;
  fen: string;
  /** The move that led to it. */
  last?: string;
  /** Whose pieces he may move now. */
  movable: Color | 'none';
  shapes: BoardShape[];
  squares: BoardHighlight[];
  /** His wrong move stands on this square for a moment. */
  wrong?: string;
}

/** The board while he still has to answer. */
export function askingOf(p: Play): Asking {
  const none = { turn: sideOf(p), movable: 'none' as const, shapes: [], squares: [] };
  if (p.kind === 'look') {
    const { picture } = moveOf(p.round);
    if (p.round.phase === 'move') return { ...none, fen: picture.fenBefore };
    const { checked, picked } = p.round;
    return {
      ...none, fen: picture.fenAfter, last: picture.uci,
      ...(checked ? { shapes: checkedShapes(picture, checked) } : { squares: picked.map((square) => ({ square, color: 'blue' as const })) }),
    };
  }
  const hint = p.kind === 'puzzle' ? hintSquare(p) : null;
  const theirs = p.kind === 'safe' && p.phase !== 'ask';
  return {
    ...none, fen: p.fen, ...(theirs ? { turn: sideOf(p) === 'white' ? 'black' as const : 'white' as const } : {}),
    ...(p.last ? { last: p.last } : {}),
    ...(p.phase === 'solve' || p.phase === 'reply' && p.kind === 'safe' ? { movable: turnOf(p.fen) } : {}),
    ...(p.phase === 'ask' ? { shapes: asked(p.round.uci) } : {}),
    ...(hint ? { squares: [{ square: hint, color: 'green' as const }] } : {}),
    ...(p.phase === 'mark' && p.last ? { wrong: p.last.slice(2, 4) } : {}),
  };
}

function findShown(p: FindPlay, known: Known, inGame: boolean): Shown {
  const game = gameOf(p.puzzle, known.punish);
  if (inGame && game) return { ...game, at: 0, playOut: false, marks: (at) => (at === 0 ? [arrow(game.line[0], 'orange')] : []) };
  const a = answerOf(p, known.pv);
  const fens = answerSteps(a.startFen, a.line).map((s) => s.fen);
  const solved = p.end === 'solved';
  const fen = fens[a.base];
  return {
    startFen: a.startFen, line: a.line, at: a.at, playOut: false,
    marks: (at) => answerArrows({
      base: fen, shown: fens[at], ply: at - a.base, right: a.right, tried: p.tried, better: a.better,
      // his own positions hold one move only, so what he played in the game belongs to their start
      game: a.base === 0 ? game?.line[0] : undefined,
    }),
    ...(solved ? { badge: { square: a.right.slice(2, 4), mark: 'best' as const } } : {
      why: {
        at: a.base,
        input: { fen, mine: true, ...(p.tried ? { played: p.tried } : {}), ...(a.base > 0 ? { prev: { fen: fens[a.base - 1], uci: a.line[a.base - 1] } } : {}) },
      },
    }),
  };
}

function safeShown(p: SafePlay): Shown {
  const { round: r } = p;
  const a = safeAnswer(p);
  // their answer in green and the wrong one he played for them in red, on the position after the move that was asked
  const theirs = r.safe ? [] : [arrow(r.replies[0] ?? r.line[0], 'green'), ...(p.sawWhy === false && p.last !== r.uci ? [arrow(p.last!, 'red')] : [])];
  return {
    startFen: a.startFen, line: a.line, at: a.at, playOut: a.playOut,
    marks: (at) => (at === 0 ? asked(r.uci) : at === 1 ? theirs : []),
    // where the board comes to rest, Why? explains the move that was asked
    why: { at: a.playOut ? a.line.length : a.at, input: { fen: r.fen, played: r.uci, mine: true, loss: r.cost } },
    ...(p.sawWhy && p.last ? { badge: { square: p.last.slice(2, 4), mark: 'best' as const } } : {}),
  };
}

export function shownOf(p: Play, known: Known, sight: Sight = {}): Shown {
  if (p.kind === 'puzzle') return findShown(p, known, !!sight.inGame);
  if (p.kind === 'safe') return safeShown(p);
  const { picture } = moveOf(p.round);
  const { results } = p.round;
  const checked = results[sight.look ?? results.length - 1];
  return {
    startFen: picture.fenBefore, line: [picture.uci], at: 1, playOut: false,
    marks: (at) => (at === 1 && checked ? checkedShapes(picture, checked) : []),
  };
}

/**
 * Which of the three questions finds the move, once the answer is out. Solved: the first move, the idea of the puzzle.
 * Missed: the move he missed. One of his own positions says it with its precise weak spot.
 */
export function finderOfPlay(p: Play): Finder | null {
  if (p.kind !== 'puzzle' || !isOver(p)) return null;
  const { puzzle } = p;
  const a = answerOf(p);
  const lead = puzzle.lead ? 1 : 0;
  const at = p.end === 'solved' ? lead : a.base;
  const fen = answerSteps(a.startFen, a.line)[at].fen;
  return finderOf(fen, a.line[at], puzzle.source === 'own' ? { cause: puzzle.cause, spot: puzzle.spot } : { kind: kindOfThemes(puzzle.themes) });
}
