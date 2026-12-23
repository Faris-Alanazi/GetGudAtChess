// The rows of a Moves list: one row per move number, White's move then Black's, numbered by the game's own plies
// (odd plies are White's). A game that began with Black's move has no White move in its first row: `blackFirst`.

export interface MoveRow<M> {
  n: number;
  w?: M;
  b?: M;
  /** The first row of a game that began with Black's move: "30. … Nf6". */
  blackFirst?: true;
}

export function moveRows<M extends { ply: number }>(moves: readonly M[]): MoveRow<M>[] {
  const rows: MoveRow<M>[] = [];
  for (const m of moves) {
    const n = Math.ceil(m.ply / 2);
    let row = rows[rows.length - 1];
    if (!row || row.n !== n) rows.push((row = { n }));
    if (m.ply % 2 === 1) row.w = m;
    else {
      row.b = m;
      if (!row.w && rows.length === 1) row.blackFirst = true;
    }
  }
  return rows;
}
