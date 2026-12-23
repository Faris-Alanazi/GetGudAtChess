// The coloured squares: the classes the page asked for, and what the hand adds to them. core.css has the look of each.

export function litSquares({ page, picked, targets, pieces, over }: {
  /** By square: "last-move", "check", "hl-red hl-ring"... */
  page: Readonly<Record<string, string>>;
  /** The square whose piece is picked. */
  picked: string | null;
  /** Where that piece may go, when it is shown. */
  targets: readonly string[];
  /** What stands where: a legal square with a piece on it gets a ring instead of a dot. */
  pieces: ReadonlyMap<string, string>;
  /** The square under the piece in the hand. */
  over: string | null;
}): [square: string, classes: string][] {
  const out = new Map(Object.entries(page));
  const add = (sq: string, classes: string) => out.set(sq, out.has(sq) ? `${out.get(sq)} ${classes}` : classes);
  if (picked) add(picked, 'selected');
  for (const sq of targets) add(sq, `move-dest${pieces.has(sq) ? ' oc' : ''}${sq === over ? ' hover' : ''}`);
  return [...out];
}
