// The three question rows of the review page (Threat?, Chance?, Better?), built from the "Why?" facts only (src/why,
// whose sentences are audited and never false), and the board a lit row shows. Only one colour is drawn at a time:
// the colour of the lit question. The questions are always the player's: after his move they judge it, after theirs
// they look at the position he faces (src/why/turn.ts).
import type { Color } from 'chess.js';
import { uciToSan } from '../../../core/board';
import { FRAMEWORK, type LineId, type LineTone } from '../../../framework/lines';
import { looksOnPosition } from '../../../simple/looks';
import type { Why, WhyView } from '../../../why/why';
import type { BoardHighlight, BoardShape } from '../../board/Board';
import { looksShapes } from '../../simple/looksOnBoard';

export interface QuestionRow {
  q: LineId;
  /** The "Why?" sentences of this question, word for word (none: the row says so in muted words). */
  texts: string[];
  /** The board of its first sentence: an index into `why.views`, or null (then the moment before the move). */
  view: number | null;
  /**
   * Every board of its sentences, in their order (indexes into `why.views`, no repeats). Pressing the lit row again
   * steps to the next one, so a trap after "They threaten ..." can be seen too.
   */
  views: number[];
}

export interface LitBoard {
  on: WhyView['on']; fen: string; shapes: BoardShape[]; highlights: BoardHighlight[];
  /** 'afterTry': his natural move that leads to the board (uci) and the board's tag ("If you play Nxe4"). */
  move?: string; label?: string;
}

const ORDER: LineId[] = ['threat', 'chance', 'better'];
export const toneOf = (q: LineId): LineTone => FRAMEWORK.find((f) => f.id === q)!.tone;

/**
 * `move`: the position before the move and the move played. With it, Better? first names the engine's best move
 * ("Best: Qc1+.") or says the move played was it, both straight from the engine's own best move.
 * `markedBest`: the mark beside the sentence says the move was the best one (Best move, or Brilliant or Great); false for
 * any other mark, left out when the move has none yet. The mark follows the first look (spec §3) and the "Why?" facts a
 * longer look, which now and then prefers another move (about 5 moves in 100); the sentence then
 * says so in its own words, so the row never calls a move "best" against the mark beside it.
 */
export function questionRows(why: Why | null, move?: { fen: string; played?: string; markedBest?: boolean }): QuestionRow[] {
  const rows = ORDER.map((q) => {
    const texts: string[] = [];
    let view: number | null = null;
    const views: number[] = [];
    const playedBest = !!why && why.best === move?.played;
    why?.lines.forEach((l, i) => {
      if (l.q !== q) return;
      // "Your Qc4 is about as good" says less than "Qc4 was the best move", added below
      if (playedBest && why.proofs[i]?.kind === 'about_same') return;
      texts.push(l.text);
      if (view === null && why.views[i]) view = i;
      if (why.views[i] && !views.some((j) => why.views[j] === why.views[i])) views.push(i);
    });
    return { q, texts, view, views };
  });
  const bestSan = why && move ? uciToSan(move.fen, why.best) : null;
  if (bestSan && move?.played) {
    const playedSan = uciToSan(move.fen, move.played);
    const first = bestWords(bestSan, why!.best === move.played, move.markedBest, playedSan?.endsWith('#') ? playedSan : null);
    // "Best: Qb7." then "Better: Qb7." says the same twice: the plain repeat goes
    if (first === `Best: ${bestSan}.`) rows[2].texts = rows[2].texts.filter((t) => t !== `Better: ${bestSan}.`);
    rows[2].texts.unshift(first);
  }
  return rows;
}

/**
 * The first sentence of Better?. `longerPicksPlayed`: the longer look's best move is the move played. `markedBest`: as
 * in questionRows. `mate`: the move played, when it gives checkmate: it was the best move whatever other mate the
 * longer look lists first.
 */
function bestWords(san: string, longerPicksPlayed: boolean, markedBest: boolean | undefined, mate: string | null): string {
  if (mate && markedBest !== false) return `${mate} was the best move.`;
  const agree = markedBest === undefined || markedBest === longerPicksPlayed;
  if (longerPicksPlayed) return agree ? `${san} was the best move.` : `A longer look rates ${san} the best move.`;
  return agree ? `Best: ${san}.` : `A longer look prefers ${san}.`;
}

const moverOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/**
 * White's winning chances for the board a lit row shows, for the score bar: it belongs to the board he sees. `now`: after
 * the move of the card; `before`: the position the player was to move in. The best move keeps what that position was
 * worth; a move nobody played has no number of its own (undefined: the bar is empty).
 */
export function litWin(on: WhyView['on'], now: number | undefined, before: number | undefined): number | undefined {
  return on === 'afterPlayed' ? now : on === 'afterTry' ? undefined : before;
}

/**
 * What the board shows while `row` is lit. `fenBefore` is the position the player is to move in: before his move, or
 * after theirs (the card after their move speaks to him about the position he faces, src/why/turn.ts). Threat? adds,
 * on that board, what the other side can take (red); Chance? what he can take (blue). Better? draws the best move in
 * green on that board. A trap is shown on the board after his natural move, with their reply in red.
 */
export function litBoard(row: QuestionRow, why: Why | null, fenBefore: string, step = 0): LitBoard {
  const tone = toneOf(row.q);
  // `step`: the row was pressed again (its next board); past the last one, the first
  const at = row.views?.[step] ?? row.view;
  const v = at !== null && at !== undefined ? why?.views[at] : undefined;
  const on: WhyView['on'] = v?.on ?? 'before';
  const fen = v?.fen ?? fenBefore;
  const shapes: BoardShape[] = [];
  const seen = new Set<string>();
  const add = (s: BoardShape) => {
    const k = `${s.orig}${s.dest ?? ''}${s.brush}`;
    if (seen.has(k)) return;
    seen.add(k);
    shapes.push(s);
  };
  for (const a of v?.arrows ?? []) if (a.tone === tone) add({ orig: a.from, dest: a.to, brush: tone });
  if (row.q === 'better' && why && on === 'before') add({ orig: why.best.slice(0, 2), dest: why.best.slice(2, 4), brush: 'green' });

  let highlights: BoardHighlight[] = [];
  // the pieces a named motif aims at (the forked bishop and knight), in the row's colour
  const marked: BoardHighlight[] = tone === 'green' ? [] : (v?.marks ?? []).map((square) => ({ square, color: tone }));
  if (on === 'before' && row.q !== 'better') {
    const viewer = moverOf(fenBefore) === 'w' ? 'white' : 'black';
    const want = row.q === 'threat' ? 'red' : 'blue';
    const drawn = looksShapes(looksOnPosition(fen, viewer).filter((m) => m.tone === want));
    highlights = drawn.highlights;
    for (const s of drawn.shapes) add(s);
  }
  for (const m of marked) if (!highlights.some((h) => h.square === m.square)) highlights.push(m);
  return { on, fen, shapes, highlights, ...(v?.move ? { move: v.move } : {}), ...(v?.label ? { label: v.label } : {}) };
}
