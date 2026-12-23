// One tab at a time plays a game (the same paused game continued in two tabs lost the moves
// of one of them). While the Play page has a game open it holds a browser lock named after the game (Web Locks, shared
// by every tab of the app, let go by the browser when a tab closes). A second tab that opens the same game finds the
// lock held and says "This game is open in another tab" instead of playing it twice.

interface Entry {
  /** Pages of this tab that want the game now (React's strict mode closes and opens a page again at once). */
  users: number;
  state: 'asking' | 'held';
  release?: () => void;
  letGo?: ReturnType<typeof setTimeout>;
  onHeld: () => void;
  onBusy: () => void;
}
const entries = new Map<string, Entry>();

/**
 * Holds the game `id` for this tab. `onHeld` once this tab holds it (at once where the browser has no locks), `onBusy`
 * when another tab has it open. Returns the function that lets it go (the page closing).
 */
export function holdGame(id: string, onBusy: () => void, onHeld: () => void): () => void {
  const locks = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) {
    onHeld();
    return () => {};
  }
  const known = entries.get(id);
  if (known) {
    // this tab asked for it a moment ago (the page was closed and opened again at once): keep it
    clearTimeout(known.letGo);
    known.letGo = undefined;
    known.users++;
    known.onHeld = onHeld;
    known.onBusy = onBusy;
    if (known.state === 'held') onHeld();
  } else {
    const e: Entry = { users: 1, state: 'asking', onHeld, onBusy };
    entries.set(id, e);
    locks
      .request(`getgud-game-${id}`, { ifAvailable: true }, (lock) => {
        if (!lock) {
          if (entries.get(id) === e) entries.delete(id);
          if (e.users > 0) e.onBusy();
          return undefined;
        }
        return new Promise<void>((release) => {
          e.state = 'held';
          e.release = release;
          if (e.users > 0) e.onHeld();
          else {
            if (entries.get(id) === e) entries.delete(id);
            release();
          }
        });
      })
      .catch(() => {
        // the browser refused to answer: the game is played as before
        e.state = 'held';
        if (e.users > 0) e.onHeld();
      });
  }
  return () => {
    const e = entries.get(id);
    if (!e || e.users === 0) return;
    e.users--;
    if (e.users > 0) return;
    // let go a moment later, so a page opened again at once keeps it
    e.letGo = setTimeout(() => {
      if (e.users > 0) return;
      if (entries.get(id) === e) entries.delete(id);
      e.release?.();
    }, 0);
  };
}
