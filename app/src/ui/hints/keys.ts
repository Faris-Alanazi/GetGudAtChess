// Keyboard shortcuts for the two hint switches: B for "Show best move", T for "Show threat".
// Both are free on every board page: the pages use the arrow keys, Home, End, F (flip) and Escape (keys.test.ts reads
// every key the app compares a key press with and checks that B and T are not among them).
import { useEffect } from 'react';
import { useHints, type HintKind } from './store';

export const HINT_KEYS: Record<HintKind, string> = { best: 'b', threat: 't' };

/** The parts of a key press that matter here (a browser KeyboardEvent fits). */
export interface KeyPress {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  target?: unknown;
}

/** The player is typing in a box: keys are letters then, not shortcuts. */
function typingIn(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

/**
 * Which switch a key press flips, or null: not with Ctrl, Alt or Cmd (browser shortcuts such as Ctrl+T stay the
 * browser's), not while typing in a box, not for a key held down.
 */
export function hintKeyFor(e: KeyPress): HintKind | null {
  if (typeof e.key !== 'string' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || typingIn(e.target)) return null;
  const k = e.key.toLowerCase();
  if (k === HINT_KEYS.best) return 'best';
  if (k === HINT_KEYS.threat) return 'threat';
  return null;
}

/** On a board page whose hints may show: B and T flip the switches. Off (`enabled` false) during a live game. */
export function useHintKeys(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const kind = hintKeyFor(e);
      if (!kind) return;
      e.preventDefault();
      useHints.getState().toggle(kind);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
