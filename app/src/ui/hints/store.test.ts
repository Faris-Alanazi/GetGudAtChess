import { describe, expect, it } from 'vitest';
import { isAppNote } from '../../store/wipe';
import { HINT_NOTES, createHintsStore, useHints, type NoteStore } from './store';

/** A stand-in for the browser's storage. */
function notesOf(start: Record<string, string> = {}): NoteStore & { all(): Record<string, string> } {
  const map = new Map(Object.entries(start));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    all: () => Object.fromEntries(map),
  };
}

describe('the two hint switches', () => {
  it('start off when nothing was saved', () => {
    const s = createHintsStore(notesOf()).getState();
    expect(s.showBest).toBe(false);
    expect(s.showThreat).toBe(false);
  });

  it('come back the way they were left (remembered between visits)', () => {
    const s = createHintsStore(notesOf({ [HINT_NOTES.best]: '1', [HINT_NOTES.threat]: '0' })).getState();
    expect(s.showBest).toBe(true);
    expect(s.showThreat).toBe(false);
  });

  it('save each change at once, one note per switch', () => {
    const notes = notesOf();
    const store = createHintsStore(notes);
    store.getState().set('threat', true);
    expect(store.getState().showThreat).toBe(true);
    expect(notes.all()).toEqual({ [HINT_NOTES.threat]: '1' });
    store.getState().set('threat', false);
    expect(notes.all()).toEqual({ [HINT_NOTES.threat]: '0' });
  });

  it('toggle switches one and leaves the other alone', () => {
    const store = createHintsStore(notesOf());
    store.getState().toggle('best');
    expect(store.getState()).toMatchObject({ showBest: true, showThreat: false });
    store.getState().toggle('threat');
    store.getState().toggle('best');
    expect(store.getState()).toMatchObject({ showBest: false, showThreat: true });
  });

  it('still work for the visit when the browser refuses to save (private browsing)', () => {
    const refusing: NoteStore = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    const store = createHintsStore(refusing);
    expect(store.getState().showBest).toBe(false);
    store.getState().toggle('best');
    expect(store.getState().showBest).toBe(true);
  });

  it('work with no browser storage at all (as here, outside a browser)', () => {
    const store = createHintsStore(null);
    store.getState().set('best', true);
    expect(store.getState().showBest).toBe(true);
    expect(useHints.getState()).toMatchObject({ showBest: false, showThreat: false });
  });

  it('are the app\'s own notes, so "Delete everything" clears them', () => {
    expect(isAppNote(HINT_NOTES.best)).toBe(true);
    expect(isAppNote(HINT_NOTES.threat)).toBe(true);
  });
});
