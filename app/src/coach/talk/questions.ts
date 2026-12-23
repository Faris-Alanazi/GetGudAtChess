// The questions he can press beside a board instead of typing them: they fit the move he is looking at. Three at most.
import type { MoveLabel } from '../../contracts/types';

const BAD: readonly (MoveLabel | undefined)[] = ['inaccuracy', 'mistake', 'blunder', 'miss'];

export function gameQuestions(o: {
  /** At the start of the game, or on a move. */
  start: boolean;
  result: 'win' | 'loss' | 'draw';
  /** The move on the board is his. */
  mine?: boolean;
  label?: MoveLabel;
}): string[] {
  if (o.start) {
    return [o.result === 'loss' ? 'Why did I lose?' : o.result === 'win' ? 'What did I do well?' : 'Could I have won this?', 'Where did it turn?', 'What can I learn from it?'];
  }
  if (!o.mine) return ['What do they want?', 'What should I do now?'];
  if (BAD.includes(o.label)) return ['Why was this bad?', 'What was better?', 'What did I miss?'];
  return ['Was this a good move?', 'What is my plan now?'];
}

export const POSITION_QUESTIONS = ['Who is better?', 'What should I play?', 'What are the threats?'];
