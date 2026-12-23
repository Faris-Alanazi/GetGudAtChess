// The two hint switches, "Show best move" and "Show threat": one pair for every board that shows them, remembered on
// this computer (the same way as "Board vision" and "Colours"). Both start off. The training pages never read them.
import { create } from 'zustand';

export type HintKind = 'best' | 'threat';

/** Where each switch is remembered. The "cc-" start makes them the app's own notes: "Delete everything" clears them. */
export const HINT_NOTES: Record<HintKind, string> = { best: 'cc-hint-best', threat: 'cc-hint-threat' };

/** The part of the browser's storage the switches use (a stand-in in the tests). */
export interface NoteStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface HintsState {
  showBest: boolean;
  showThreat: boolean;
  set(kind: HintKind, on: boolean): void;
  toggle(kind: HintKind): void;
}

const FIELD = { best: 'showBest', threat: 'showThreat' } as const;

function browserNotes(): NoteStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // the browser refuses even to show its storage
  }
}

export function createHintsStore(notes: NoteStore | null = browserNotes()) {
  const saved = (kind: HintKind): boolean => {
    try {
      return notes?.getItem(HINT_NOTES[kind]) === '1';
    } catch {
      return false;
    }
  };
  return create<HintsState>()((setState, get) => ({
    showBest: saved('best'),
    showThreat: saved('threat'),
    set(kind, on) {
      try {
        notes?.setItem(HINT_NOTES[kind], on ? '1' : '0');
      } catch {
        // private browsing: the switch still works for this visit
      }
      setState(kind === 'best' ? { showBest: on } : { showThreat: on });
    },
    toggle(kind) {
      get().set(kind, !get()[FIELD[kind]]);
    },
  }));
}

export const useHints = createHintsStore();
