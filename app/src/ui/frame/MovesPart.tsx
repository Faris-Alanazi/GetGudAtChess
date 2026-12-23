// The list of moves in the panel beside the board, one build for every page. It stands right under what the panel says and
// takes the room that is left (SidePanel.tsx): three moves are three rows, a long game goes down to the buttons and scrolls
// there. Where there is little room the list gives way first, but three rows of it always stay.
import type { ReactNode } from 'react';
import { MOVE_ROW, MoveStrip, type MoveStripProps } from '../board/MoveStrip';
import { moveRows } from '../board/moveRows';

const LEAST_ROWS = 3;
/** The room above and below the list with its border, and a line of buttons over it. */
const ROOM = 9;
const HEAD = 40;

export function MovesPart({ head, ...list }: MoveStripProps & {
  /** Over the list: the way back to the page's own line. */
  head?: ReactNode;
}) {
  const rows = moveRows(list.moves).length;
  // no move played yet: nothing to list, and no empty box that says so
  if (rows === 0 && !head) return null;
  return (
    <div data-side-moves className="flex flex-col border-t border-line px-2 py-1 group-data-[tall]/side:grow group-data-[tall]/side:basis-0"
      style={{ flexShrink: 1000, minHeight: ROOM + (head ? HEAD : 0) + Math.min(rows, LEAST_ROWS) * MOVE_ROW }}>
      {head}
      <MoveStrip {...list} />
    </div>
  );
}
