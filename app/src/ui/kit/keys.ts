// The keys of a page that goes on step by step: a practice session, a lesson, a run through an opening, a game with the
// coach. One listener for all of them, so Enter means the same everywhere: it presses the gold button. The board's own
// keys (F, the arrows, B, T) belong to the board.
import { useEffect, useRef } from 'react';

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};
export const isGoldKey = (key: string): boolean => key === 'Enter' || key === ' ';

/** Listens while the page is there. `onKey` tells whether it used the key. */
export function useSessionKeys(onKey: (key: string) => boolean): void {
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    // a button he reached with Tab keeps Enter and the space bar for itself; one he only clicked does not
    let tabbed = false;
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbed = true;
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[role="dialog"]')) return;
      const own = tabbed && isGoldKey(e.key) && !!(e.target as HTMLElement | null)?.closest?.('button, a');
      if (own) return;
      // a key held down answers once, not on and on
      if (e.repeat ? isGoldKey(e.key) : latest.current(e.key)) e.preventDefault();
    };
    const mouse = () => { tabbed = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('pointerdown', mouse);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('pointerdown', mouse);
    };
  }, []);
}

/** Only the gold button: Enter or the space bar presses it; null: there is nothing to press now. */
export function useEnter(press: (() => void) | null): void {
  useSessionKeys((key) => {
    if (!isGoldKey(key) || !press) return false;
    press();
    return true;
  });
}
