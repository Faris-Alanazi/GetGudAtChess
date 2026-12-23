// A small still picture of a position, for lists. No pieces can be moved.
// The pieces are the board's own pictures (src/ui/board/pieces.css), which have no cross on king or bishop, in the
// piece set chosen in Settings, as on every other board.
import type { CSSProperties } from 'react';
import type { Color } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { pieceKeyOf } from '../board/outlines';
import '../board/pieces.css';
import { themeById } from '../board/themes';

/** The 64 squares of a FEN, a8 first, each '' or a piece letter. */
function cells(fen: string): string[] {
  const out: string[] = [];
  for (const row of fen.split(' ')[0].split('/')) {
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push('');
      else out.push(ch);
    }
  }
  while (out.length < 64) out.push('');
  return out.slice(0, 64);
}

/**
 * How one square draws its piece, by the piece set in Settings, like the big board (src/index.css): "Classic" is the
 * piece's picture; "Symbols" is the same shape cut out in one flat colour, with a thin edge in the other colour.
 */
export function miniPieceStyle(letter: string, symbols: boolean): CSSProperties | null {
  const key = pieceKeyOf(letter || undefined);
  if (!key) return null;
  if (!symbols) return { backgroundImage: `var(--pc-${key})`, backgroundSize: '100% 100%' };
  const white = key.startsWith('white');
  const mask = `var(--pc-${key}) center / 100% 100% no-repeat`;
  return {
    WebkitMask: mask, mask, backgroundColor: white ? '#fafafa' : '#15171c',
    filter: white ? 'drop-shadow(0 0 0.5px #1a1a1a)' : 'drop-shadow(0 0 0.5px #d9dce3)',
  };
}

export function MiniBoard({ fen, orientation = 'white', size = 112 }: { fen: string; orientation?: Color; size?: number }) {
  const theme = themeById(useApp((s) => s.settings.boardTheme));
  const symbols = useApp((s) => s.settings.pieceSet) === 'symbols';
  const all = cells(fen);
  const list = orientation === 'white' ? all : [...all].reverse();
  return (
    <div
      className="grid shrink-0 grid-cols-8 overflow-hidden rounded-md"
      style={{ width: size, height: size }}
      role="img"
      aria-label="The saved position"
    >
      {list.map((p, i) => {
        const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
        const piece = miniPieceStyle(p, symbols);
        const square: CSSProperties = { backgroundColor: dark ? theme.dark : theme.light };
        // a Symbols piece is its own layer, so its flat colour does not cover the square
        if (piece && symbols) return <span key={i} style={square}><span className="block h-full w-full" style={piece} /></span>;
        return <span key={i} style={{ ...square, ...(piece ?? {}) }} />;
      })}
    </div>
  );
}

export default MiniBoard;
