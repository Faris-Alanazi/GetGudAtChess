// The note on the Progress pages while saved games wait to be counted again with the current rules
// (store/opponentSides.ts does it in the background after a rules change).

/** "Still counting: 3 games to go.", or null when no game waits. */
export function stillCountingText(waiting: number): string | null {
  return waiting > 0 ? `Still counting: ${waiting} game${waiting === 1 ? '' : 's'} to go.` : null;
}

/** What a list of weak spots says while it is empty. It is never "no mistakes" while games still wait to be counted. */
export const noSpotsText = (waiting: number): string =>
  waiting > 0 ? 'This fills in as your games are counted.' : 'No costly mistake with a pattern yet.';
