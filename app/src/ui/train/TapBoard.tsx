// A board whose squares can be tapped (for "tap every piece that ..." questions).
import type { Color } from '../../contracts/types';
import { Board, type BoardHighlight, type BoardProps } from '../board/Board';

const FILES = 'abcdefgh';

export function squareAt(row: number, col: number, orientation: Color): string {
  return orientation === 'white' ? FILES[col] + (8 - row) : FILES[7 - col] + (row + 1);
}

export function TapBoard({ onTap, tappable, highlights, ...board }: BoardProps & {
  tappable: boolean;
  onTap: (square: string) => void;
  highlights?: BoardHighlight[];
}) {
  const orientation = board.orientation ?? 'white';
  // The tap targets go inside the board (its `overlay`), so each one lies exactly on its square. Laid over the
  // box around the board they drift: the board is drawn a few pixels smaller than its box.
  const targets = tappable ? (
    <div className="grid h-full w-full grid-cols-8 grid-rows-8" aria-label="Tap the squares">
      {Array.from({ length: 64 }, (_, i) => {
        const sq = squareAt(Math.floor(i / 8), i % 8, orientation);
        return (
          <button
            key={sq}
            aria-label={`Square ${sq}`}
            className="h-full w-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-info"
            onClick={() => onTap(sq)}
          />
        );
      })}
    </div>
  ) : undefined;
  return <Board {...board} highlights={highlights} movable={tappable ? 'none' : board.movable} overlay={targets} />;
}
