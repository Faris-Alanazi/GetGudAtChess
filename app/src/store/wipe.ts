// "Delete everything" also clears the small notes this app keeps in the browser itself: a check that is running,
// the last choices on a page, an open talk with the coach. Notes of other pages on the same address are not touched.

/** True for a note that belongs to this app. */
export function isAppNote(key: string): boolean {
  return key.startsWith('cc-') || key.startsWith('coach-session:') || key.startsWith('coach-review:');
}

/** Removes this app's notes from the browser's storage. Returns how many were removed. */
export function forgetAppNotes(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): number {
  const mine: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && isAppNote(k)) mine.push(k);
  }
  for (const k of mine) storage.removeItem(k);
  return mine.length;
}
