// What the board shows at each step of a lesson, while the answer is still open: the position, the last move, the arrows,
// and who may move. Nothing here gives the answer away: no engine, no mark, only what he has seen in the game himself.
// Once the answer is out ("why") the study board takes over (ui/study).
import type { Color } from '../../contracts/types';
import { load, playUci } from '../../core/board';
import type { WhyStep } from '../../core/why';
import type { BoardHighlight, BoardShape } from '../../ui/board/Board';
import { askBoard, fearBoard, hintSquare, planBoard } from '../brain/judge';
import { momentNow, testNow, type Lesson } from '../brain/lesson';
import type { LessonMoment } from '../brain/moments';

export interface AskView {
  fen: string;
  last?: [string, string];
  /** The side whose pieces he may move; none while he reads, or while the engine looks. */
  movable: Color | 'none';
  shapes: BoardShape[];
  highlights: BoardHighlight[];
  /** A few words over the board: which moment of the game he sees. */
  tag: string;
}

const pair = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];
const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
const after = (fen: string, uci: string): string => { const c = load(fen); return c && playUci(c, uci) ? c.fen() : fen; };
const arrow = (uci: string, brush: BoardShape['brush']): BoardShape => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
const beforeLast = (m: LessonMoment): Pick<AskView, 'last'> => (m.prev ? { last: pair(m.prev.uci) } : {});

/** The colours of the app: orange is "in your game", green a good answer, red theirs. */
export function askView(l: Lesson): AskView | null {
  const v = questionView(l);
  // the move he just played stays where he put it while the engine looks
  return v && l.busy && l.sent ? { ...v, fen: after(v.fen, l.sent), last: pair(l.sent), movable: 'none', shapes: [], highlights: [] } : v;
}

/** A changed position of "Test me": what changed is lit, the move it is about is an arrow. Gone as soon as he has answered. */
function testView(l: Lesson): AskView | null {
  const t = testNow(l);
  if (!t || l.test?.said !== undefined) return null;
  return { fen: t.fen, movable: 'none', shapes: [arrow(t.uci, 'orange')], highlights: t.squares.map((square) => ({ square, color: 'yellow' as const })), tag: 'A made-up position' };
}

function questionView(l: Lesson): AskView | null {
  if (l.stage === 'test') return testView(l);
  const m = momentNow(l);
  if (!m || l.stage === 'why' || l.stage === 'end' || l.stage === 'hello') return null;
  const none = { shapes: [], highlights: [] };
  if (l.demo) {
    const fen = after(l.demo.start, l.demo.uci);
    const mine = turnOf(fen) === m.color;
    return {
      ...none, fen, last: pair(l.demo.uci), movable: 'none', tag: l.demo.reply ? (mine ? 'Your answer' : 'Their answer') : 'After that move',
      shapes: l.demo.reply ? [arrow(l.demo.reply.uci, mine ? 'green' : 'red')] : [],
    };
  }
  const free = (c: Color): Color | 'none' => (l.busy ? 'none' : c);
  const them: Color = m.color === 'white' ? 'black' : 'white';
  if (l.stage === 'mind') return { ...none, fen: m.fenBefore, ...beforeLast(m), movable: 'none', shapes: [arrow(m.uci, 'orange')], tag: 'Before your move' };
  if (l.stage === 'show') {
    if (l.runs[l.i].mind === 'fear') return { ...none, fen: fearBoard(m) ?? m.fenBefore, ...beforeLast(m), movable: free(them), tag: 'Their turn, before your move' };
    return { ...none, fen: planBoard(m) ?? m.fenAfter, last: pair(m.uci), movable: free(m.color), tag: 'After your move, your turn again' };
  }
  const hint = l.runs[l.i].hint ? hintSquare(m) : null;
  const lit: Pick<AskView, 'highlights'> = { highlights: hint ? [{ square: hint, color: 'green' }] : [] };
  if (m.ask === 'reply') return { ...none, ...lit, fen: askBoard(m), last: pair(m.uci), movable: free(them), tag: 'After your move, their turn' };
  if (m.ask === 'threat') return { ...none, ...lit, fen: askBoard(m), ...beforeLast(m), movable: free(them), tag: 'One move back, their turn' };
  return { ...none, ...lit, fen: askBoard(m), ...beforeLast(m), movable: free(m.color), tag: 'Before your move, your turn' };
}

/** A step of the explanation on the study board: 0 moves of the line for "before", 1 (his move) for "after". */
export const stepAt = (s: WhyStep): number => (s.where === 'after' ? 1 : 0);
/** Its drawing: the arrows and squares the explanation checked. */
export const stepShapes = (s: WhyStep): BoardShape[] => [
  ...s.arrows.map((a) => ({ orig: a.from, dest: a.to, brush: a.color })),
  ...s.squares.map((q) => ({ orig: q.square, brush: q.color })),
];

/** The steps that say what goes wrong without naming the better move: in a game he finds that one himself. */
export const problemOnly = (steps: readonly WhyStep[]): WhyStep[] => steps.filter((s) => !s.arrows.some((a) => a.color === 'green'));
/** A step of the reason on a board of its own (a stop in a game that is being played). */
export const stepView = (m: LessonMoment, s: WhyStep): AskView => (s.where === 'after'
  ? { fen: m.fenAfter, last: pair(m.uci), movable: 'none', shapes: stepShapes(s), highlights: [], tag: 'After your move' }
  : { fen: m.fenBefore, ...beforeLast(m), movable: 'none', shapes: stepShapes(s), highlights: [], tag: 'Before your move' });

/** The board of the open question, where a move that he names is played. */
export function questionBoard(l: Lesson): string | null {
  const m = momentNow(l);
  if (!m) return null;
  return l.stage === 'find' ? askBoard(m) : l.stage === 'show' ? (l.runs[l.i].mind === 'fear' ? fearBoard(m) : planBoard(m)) : null;
}

/** What an arrow he draws stands for: a move of his own, or one of theirs; null when no piece stands at its start. */
export function arrowOwner(fen: string, from: string, me: Color): 'mine' | 'theirs' | null {
  const p = load(fen)?.get(from as never);
  if (!p) return null;
  return (p.color === 'w' ? 'white' : 'black') === me ? 'mine' : 'theirs';
}
/** An arrow as a move: a pawn drawn to the last row becomes a queen. Null when it cannot be played there. */
export function arrowMove(fen: string, from: string, to: string): string | null {
  for (const uci of [from + to, `${from}${to}q`]) { const c = load(fen); if (c && playUci(c, uci)) return uci; }
  return null;
}
