// The position editor's own board: any piece can go to any square, off the board, or come in from the palette. It stands on
// the same drawn board as the play board (board/Board.tsx) it replaces in the board frame, so it looks the same: the same
// letters and numbers on its edge, and the name of every square while the rail's Names tool is on.
import type { CSSProperties, Ref } from 'react';
import type { Color } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { BoardCore, type CoreHandle } from '../board/core/BoardCore';
import type { Deed } from '../board/core/hand';
import { letterOf, moved, placed, removed, type Piece } from '../board/core/placement';
import '../board/board-effects.css';
import { SquareNames } from '../board/SquareNames';
import { themeById, themeVars } from '../board/themes';

/** What a tap on a square does: place this piece, remove, or nothing special (drag pieces around). */
export type EditTool = Piece | 'remove' | 'move';

export function EditorBoard({ placement, orientation, tool, onChange, ref }: {
  placement: string; // the first field of a FEN
  orientation: Color;
  tool: EditTool;
  onChange: (placement: string) => void;
  /** For the palette beside the board: a new piece can be dragged in (`take`). */
  ref?: Ref<CoreHandle>;
}) {
  const settings = useApp((s) => s.settings);
  function onDeed(deed: Deed) {
    if (deed.type === 'move') onChange(moved(placement, deed.from, deed.to));
    else if (deed.type === 'remove') onChange(removed(placement, deed.from));
    else onChange(placed(placement, deed.to, deed.letter));
  }
  const names = settings.squareNames === true;
  return (
    <BoardCore
      ref={ref}
      fen={placement}
      orientation={orientation}
      // while a piece or the bin is chosen, a press places or removes instead of picking a piece up
      side={tool === 'move' ? 'both' : null}
      onSquare={(square) => { if (tool !== 'move') onChange(tool === 'remove' ? removed(placement, square) : placed(placement, square, letterOf(tool))); }}
      onDeed={onDeed}
      className={`pieces-${settings.pieceSet === 'symbols' ? 'symbols' : 'classic'}${names || !settings.showCoordinates ? ' cc-coords-off' : ''}`}
      style={themeVars(themeById(settings.boardTheme)) as CSSProperties}
    >
      {names && <SquareNames orientation={orientation} />}
    </BoardCore>
  );
}

export default EditorBoard;
