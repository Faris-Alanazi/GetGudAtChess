import type { MoveLabel, MoveRecord } from '../../../contracts/types';
import { uciToSan } from '../../../core/board';
import { LABEL_INFO } from '../../board/labels';

/**
 * The engine's own choice on a book move, when it is another move (the mark stays Book, and the engine's
 * choice is shown). Its long look first, as the review's best-move arrow does, else its quick look. Null when it agrees.
 */
export function bookEngineChoice(rec: Pick<MoveRecord, 'uci' | 'fenBefore' | 'bestUci' | 'bestSan' | 'lines'> | undefined): string | null {
  if (!rec) return null;
  const uci = rec.lines?.[0]?.pv?.[0] ?? rec.bestUci;
  if (!uci || uci === rec.uci) return null;
  if (uci === rec.bestUci && rec.bestSan) return rec.bestSan;
  return uciToSan(rec.fenBefore, uci);
}

/** From this loss up (winning-chance points) the mistakes list, practice and the coach count a move as a slip. */
export const BOOK_DOUBT_FROM = 5;
const SLIPS: readonly MoveLabel[] = ['inaccuracy', 'mistake', 'blunder', 'miss'];

/**
 * A book move the engine dislikes. The review keeps the Book mark (as chess.com does, and book moves stay out of
 * accuracy) but says plainly what the engine thinks, so the review agrees with the mistakes list, practice and the
 * coach, which count such a move. Null when there is nothing to say.
 */
export function bookDoubt(loss: number | undefined, label: MoveLabel | undefined): { mark: string; color: string; points: number } | null {
  if (loss === undefined || !(loss >= BOOK_DOUBT_FROM) || !label || !SLIPS.includes(label)) return null;
  const info = LABEL_INFO[label];
  return { mark: `${/^[AEIOU]/i.test(info.name) ? 'an' : 'a'} ${info.name}`, color: info.color, points: Math.round(loss) };
}
