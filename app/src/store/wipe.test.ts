import { describe, expect, it } from 'vitest';
import { forgetAppNotes, isAppNote } from './wipe';

/** A stand-in for the browser's storage. */
function storageOf(start: Record<string, string>) {
  const map = new Map(Object.entries(start));
  return {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    keys: () => [...map.keys()].sort(),
  };
}

describe('the small notes the app keeps in the browser', () => {
  it('knows its own notes', () => {
    for (const k of ['cc-analysis-run', 'cc-eval-speed', 'cc-play-setup', 'cc-three-looks', 'cc-vision-level', 'cc-vision-overlay', 'coach-session:game-1', 'coach-review:s123']) {
      expect(isAppNote(k), k).toBe(true);
    }
    for (const k of ['theme', 'ccx', 'coach', 'other-app:cc-analysis-run', '']) expect(isAppNote(k), k).toBe(false);
  });

  it('"delete everything" removes them all and leaves other pages\' notes alone', () => {
    const s = storageOf({
      'cc-analysis-run': '{"bg":false,"ids":["a","b"]}',
      'coach-session:game-1': 's1',
      'coach-review:s1': '{"at":3}',
      'cc-play-setup': '{}',
      'another-app': 'keep me',
      theme: 'dark',
    });
    expect(forgetAppNotes(s)).toBe(4);
    expect(s.keys()).toEqual(['another-app', 'theme']);
  });
});
