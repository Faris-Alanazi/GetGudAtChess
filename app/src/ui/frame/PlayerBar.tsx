// One player bar above or below the board: a colour dot, the name and rating, the pieces this side has taken and
// "+N" when it is ahead (as on chess.com), an optional tag, and the clock.
import type { ReactNode } from 'react';
import { cx } from '../kit';
import type { SideMaterial } from './material';

const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;

/** Black pieces are drawn black, so on the dark bar they get a thin light edge (white ones already have a dark edge). */
export const BLACK_EDGE = 'drop-shadow(0 0 1px rgba(255,255,255,0.95)) drop-shadow(0 0 0.5px rgba(255,255,255,0.95))';

export function TakenPieces({ m, of }: { m: SideMaterial; /** the colour of the pieces shown (the other side's) */ of: 'white' | 'black' }) {
  if (!m.taken.length && !m.plus) return null;
  return (
    <span className="flex min-w-0 items-center" data-taken aria-label={`Taken: ${m.taken.map((t) => ROLE[t]).join(', ') || 'nothing'}${m.plus ? `, ahead by ${m.plus}` : ''}`}>
      {m.taken.map((t, i) => (
        <span
          key={i}
          aria-hidden
          className={cx('inline-block h-[22px] w-[22px] shrink-0 bg-contain bg-center bg-no-repeat', i > 0 && m.taken[i - 1] === t && '-ml-2.5')}
          style={{ backgroundImage: `var(--pc-${of}-${ROLE[t]})`, filter: of === 'black' ? BLACK_EDGE : undefined }}
        />
      ))}
      {m.plus > 0 && <span className="ml-1 text-xs font-semibold text-muted tabular">+{m.plus}</span>}
    </span>
  );
}

export function PlayerBar({ color, name, rating, you, material, tag, clock, clockLive }: {
  color: 'white' | 'black';
  name: string;
  rating?: number;
  you?: boolean;
  material: SideMaterial;
  tag?: ReactNode;
  clock?: string;
  clockLive?: boolean;
}) {
  return (
    <div className="flex w-full min-w-0 items-center gap-2" data-player={color}>
      <span className={cx('h-3 w-3 shrink-0 rounded-full border border-[#5f6368]', color === 'white' ? 'bg-[#F5EBDD]' : 'bg-[#111315]')} />
      <span className="truncate text-sm font-semibold">{name}</span>
      {rating !== undefined && <span className="text-xs text-muted tabular">{rating}</span>}
      {you && <span className="text-xs text-muted">· You</span>}
      <TakenPieces m={material} of={color === 'white' ? 'black' : 'white'} />
      {tag}
      {clock !== undefined && (
        <span className={cx('ml-auto shrink-0 rounded-md px-2.5 py-0.5 font-mono text-sm tabular', clockLive ? 'bg-ink text-bg' : 'bg-raised text-muted')} title="Time left on the clock">
          {clock}
        </span>
      )}
    </div>
  );
}
