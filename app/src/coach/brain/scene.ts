// What stands on the board at a moment, in a few plain words: how he stands, who has more, and the pieces a sentence
// about the mistake can name. Everything is read from the position and the checked explanation (core/why.ts).
import type { PieceSymbol } from 'chess.js';
import type { Color } from '../../contracts/types';
import { load, playUci } from '../../core/board';
import type { LessonMoment } from './moments';

export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const MANY = ['no', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

export interface Lead { points: number; words: string }

/** What he has more (or less) than they have: "a knight up", "two pawns down". Null when material is level. */
export function leadOf(fen: string, me: Color): Lead | null {
  const c = load(fen);
  if (!c) return null;
  const mine = me === 'white' ? 'w' : 'b';
  const diff: Record<PieceSymbol, number> = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 };
  for (const row of c.board()) for (const p of row) if (p) diff[p.type] += p.color === mine ? 1 : -1;
  // a bishop for a knight is an even trade
  if (diff.b * diff.n < 0) {
    const even = Math.min(Math.abs(diff.b), Math.abs(diff.n));
    diff.b -= Math.sign(diff.b) * even;
    diff.n -= Math.sign(diff.n) * even;
  }
  const points = ORDER.reduce((s, t) => s + diff[t] * VALUE[t], 0);
  if (points === 0) return null;
  const up = points > 0;
  const kinds = ORDER.filter((t) => diff[t] !== 0);
  const oneWay = kinds.every((t) => diff[t] > 0 === up);
  if (!oneWay || kinds.length > 2) return { points, words: up ? 'ahead in material' : 'behind in material' };
  const parts = kinds.map((t) => { const n = Math.abs(diff[t]); return n === 1 ? `a ${NAME[t]}` : `${MANY[n] ?? n} ${NAME[t]}s`; });
  return { points, words: `${parts.join(' and ')} ${up ? 'up' : 'down'}` };
}

/** How he stands, from his winning chance. */
export function chanceWords(win: number): string {
  if (win >= 90) return 'You\'re completely winning';
  if (win >= 75) return 'You\'re clearly winning';
  if (win >= 60) return 'You\'re better';
  if (win > 40) return 'It\'s about even';
  if (win > 25) return 'You\'re a little worse';
  return 'You\'re in trouble';
}

/** "You're clearly winning, a knight up." "It's about even. You're a pawn down." */
export function standing(fen: string, me: Color, win: number): string {
  const lead = leadOf(fen, me);
  const say = chanceWords(win);
  if (!lead) return `${say}.`;
  const even = win > 40 && win < 60;
  if (even) return `${say}. You're ${lead.words}.`;
  const agree = win >= 60 === lead.points > 0;
  return agree ? `${say}, ${lead.words}.` : `${say}, even though you're ${lead.words}.`;
}

/** The pieces of a mistake, for a sentence about it. Each is there only when the board and the explanation show it. */
export interface Cast {
  san: string;
  /** The piece he moved, and where it went. */
  mover: string;
  to: string;
  /** His piece that is lost and its square. */
  victim?: string;
  square?: string;
  /** Their piece that does it. */
  taker?: string;
  /** Their piece he could have won, and its square. */
  prize?: string;
  prizeAt?: string;
}

export function castOf(m: LessonMoment): Cast {
  const before = load(m.fenBefore);
  const after = load(m.fenAfter);
  const mine = m.color === 'white' ? 'w' : 'b';
  const moved = before?.get(m.uci.slice(0, 2) as never);
  const cast: Cast = { san: m.san, mover: moved ? NAME[moved.type] : 'piece', to: m.uci.slice(2, 4) };
  if (m.kind === 'chance') {
    const q = m.why.steps[0]?.squares.find((x) => x.color === 'yellow')?.square;
    const p = q && before?.get(q as never);
    if (p && p.color !== mine) { cast.prize = NAME[p.type]; cast.prizeAt = q; }
    return cast;
  }
  const last = m.why.steps.filter((s) => s.where === 'after').at(-1);
  const q = last?.squares.find((x) => x.color === 'red')?.square;
  const p = q && after?.get(q as never);
  if (p && p.color === mine && p.type !== 'k') { cast.victim = NAME[p.type]; cast.square = q; }
  const by = last?.arrows.find((x) => x.color === 'red')?.from;
  const t = by && after?.get(by as never);
  if (t && t.color !== mine) cast.taker = NAME[t.type];
  return cast;
}

/** On which of their moves they mate him after his move (or he them, had he played the best one). Undefined without a mate. */
export function mateMoves(fen: string, line: readonly string[]): number | undefined {
  const c = load(fen);
  if (!c) return undefined;
  for (let i = 0; i < line.length; i++) {
    if (!playUci(c, line[i])) return undefined;
    if (c.isCheckmate()) return Math.floor(i / 2) + 1;
  }
  return undefined;
}

/** "3 seconds", "a second". */
export function seconds(n: number): string {
  const s = Math.round(n);
  return s <= 1 ? 'a second' : `${s} seconds`;
}
/** What was left on the clock, rounded the way people say it. */
export function clockWords(s: number): string {
  if (s < 1.5) return 'one second';
  if (s < 90) return `${Math.round(s)} seconds`;
  const min = Math.floor(s / 60);
  return `${min} minute${min === 1 ? '' : 's'}`;
}
