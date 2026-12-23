// The name of every square, small, in its corner (the rail's "Names" tool). A layer over the board: board-effects.css.
import { memo } from 'react';
import type { Color } from '../../contracts/types';
import { ALL_SQUARES, cellStyle, isLightSquare } from './core/geometry';

/** Sixty-four elements: drawn again only when they change, not each time the page draws its board (a new line of the engine). */
export const SquareNames = memo(function SquareNames({ orientation, but }: { orientation: Color; /** This square shows none. */ but?: string }) {
  return (
    <div className="cc-names" aria-hidden>
      {ALL_SQUARES.filter((sq) => sq !== but).map((sq) => (
        <span key={sq} className={`cc-name ${isLightSquare(sq) ? 'on-light' : 'on-dark'}`} style={cellStyle(sq, orientation)}>
          {sq}
        </span>
      ))}
    </div>
  );
});
