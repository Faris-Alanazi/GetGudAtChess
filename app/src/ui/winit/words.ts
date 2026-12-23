// What he reads on "Win it": what a game is about, how it ended and why, and when it comes back. Plain words, one place,
// tested without a browser.
import type { GameRecord } from '../../contracts/types';
import { WINIT, type Mate, type WinResult, type WinTask } from '../../trainer/winit';
import { hisMoves, type WinPlay } from './game';

const pct = (chance: number): string => `${Math.round(chance)}%`;
const day = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const moves = (n: number): string => `${n} move${n === 1 ? '' : 's'}`;

/** The pieces he checkmates with. */
export const nameOf = (mate: Mate): string => ({ queen: 'a queen', rooks: 'two rooks', rook: 'a rook' })[mate];

/** How a basic mate is done, step by step: beside the board while he plays it. */
export const howTo = (mate: Mate): string[] => ({
  queen: [
    "Put your queen a knight's jump away from their king, then copy its moves. That drives it to the edge.",
    'On the edge, stop copying: in the corner that is stalemate. The queen only holds the king on its last row.',
    'Now walk your own king up to it. Beside your king, the queen gives checkmate.',
  ],
  rook: [
    'Use the rook as a wall: their king cannot cross its line.',
    'Walk your king up to theirs. When the kings stand face to face with one square between them, check with the rook: their king has to step back.',
    'Again and again, until it stands on the edge. If it attacks your rook, move the rook far away along its line.',
  ],
  rooks: [
    'One rook guards a row: their king cannot cross it.',
    "The other rook checks on the row where the king stands, so it has to step back. Then it is the first rook's turn, like climbing a ladder.",
    'If the king comes next to a rook, move that rook to the far end of its row first.',
  ],
})[mate];

/** Under the name of a basic mate in the list. */
export const bestWords = (best: number | null): string => (best === null ? 'Not done yet' : `Your fewest: ${moves(best)}`);

/** Whose game it was, and when. */
export const gameWords = (g: GameRecord): { against: string; day: string } => ({ against: g.opponentName || 'an unknown player', day: day(g.playedAt) });

/** What he has to do, and where it is from. */
export function taskWords(task: WinTask, game?: GameRecord): { title: string; from: string } {
  if (task.kind === 'mate') return { title: `Checkmate with ${nameOf(task.mate!)}`, from: 'At most 50 moves, and no stalemate.' };
  const from = game ? `Against ${gameWords(game).against}, ${gameWords(game).day}.` : 'From one of your games.';
  if (task.kind === 'stalemate') return { title: 'You gave stalemate here. Checkmate instead.', from };
  return { title: 'You were clearly winning here. Win it.', from: task.chance === undefined ? from : `${from} Winning chance: ${pct(task.chance)}.` };
}

/** The line under a game's name in the list. */
export function rowWords(task: WinTask, game?: GameRecord): string {
  return `${game ? `${gameWords(game).day}. ` : ''}Move ${task.moveNumber}, winning chance ${pct(task.chance!)}`;
}

export const waitingWords = (n: number): string => `The engine still looks a second time at ${n === 1 ? 'one more of your games' : `${n} more of your games`}.`;

/** "34. Rd1" or "34... Rd8": the move he made at one of his turns. */
function moveAt(task: WinTask, p: WinPlay, turn: number): string {
  const before = turn ? p.steps[2 * turn - 1].fen : task.fen;
  const [, side, , , , n] = before.split(' ');
  return `${n}.${side === 'b' ? '..' : ''} ${p.steps[2 * turn].san}`;
}

export interface StopWords { tone: 'good' | 'bad'; title: string; text: string }

/** How the game ended. `best`: the fewest moves he had needed for this mate before this game. */
export function stopWords(task: WinTask, p: WinPlay, best: number | null): StopWords {
  const stop = p.stop!;
  const move = stop.turn === undefined ? '' : moveAt(task, p, stop.turn);
  const bad = (title: string, text: string): StopWords => ({ tone: 'bad', title, text });
  switch (stop.how) {
    case 'gone': return bad('The win is gone.', `It went with ${move}: your winning chance went from ${pct(stop.before!)} to ${pct(stop.after!)}.`);
    case 'mated': return bad('Checkmate: you lost this one.', `Your last move was ${move}.`);
    case 'stalemate': return bad('Stalemate: a draw.', `After ${move} their king is not in check and has no move left.`);
    case 'material': return bad('A draw: too few pieces are left to checkmate.', `Your last move was ${move}. It let them take what you needed.`);
    case 'repetition': return bad('A draw: the same position came up three times.', `Your last move was ${move}. Try another way forward.`);
    case 'fifty': return bad('A draw: fifty moves without a take or a pawn move.', 'Push their king to the edge step by step, and bring your own king closer.');
    case 'enough': return { tone: 'good', title: 'Won.', text: `The engine calls it decided: your winning chance is ${pct(p.after.at(-1) ?? WINIT.enough)}.` };
    case 'mate': return { tone: 'good', title: `Checkmate in ${moves(hisMoves(p))}.`, text: mateWords(task, p, best) };
  }
}
function mateWords(task: WinTask, p: WinPlay, best: number | null): string {
  if (task.kind !== 'mate') return p.takebacks ? 'You got there after taking a move back.' : 'This time you kept the win to the end.';
  const n = hisMoves(p);
  if (p.takebacks) return 'You took a move back, so it does not count for your fewest moves.';
  if (best === null) return 'Your first one. From now on this is the number to beat.';
  return n < best ? `Your fewest so far. It was ${best}.` : n === best ? 'As few as your best.' : `Your fewest so far is ${best}.`;
}

export function backWords(r: Pick<WinResult, 'won' | 'takebacks'>): string {
  if (!r.won) return 'It comes back tomorrow.';
  return r.takebacks ? 'You took a move back, so it comes back in a week.' : 'It comes back in a month.';
}

/** The small sign on a row of the list; none for a game he never tried. */
export function stateWords(last: WinResult | undefined): { tone: 'good' | 'warn'; text: string } | null {
  return !last ? null : last.won ? { tone: 'good', text: 'Won' } : { tone: 'warn', text: 'Not won yet' };
}

/** A link asked for a game that cannot be played on. */
export function missingWords(why: 'waiting' | 'unclear' | 'none'): string {
  if (why === 'waiting') return 'The engine still has to look at that game a second time. Try again in a few minutes.';
  if (why === 'unclear') return 'The engine looked longer at that game, and the win was not as clear as it seemed. So it is not in this list.';
  return 'That game has no clear win to play on from.';
}
