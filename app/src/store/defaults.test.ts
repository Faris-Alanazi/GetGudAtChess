// A fresh copy of the app knows nobody: no name, no goals. Settings saved by an older version open with nothing lost.
import { describe, expect, it } from 'vitest';
import type { Settings } from '../contracts/types';
import { hasGoal } from '../eval';
import { defaultSettings, openSettings } from './defaults';

describe('the settings of a fresh copy', () => {
  it('hold no name and no goals', () => {
    const s = defaultSettings();
    expect(s.username).toBe('');
    expect(s.goals).toEqual({});
    expect(hasGoal(s)).toBe(false);
    expect(s.welcomeDone).toBeUndefined();
  });
  it('use the green board and sounds that need no sound files', () => {
    const s = defaultSettings();
    expect(s.boardTheme).toBe('green');
    expect(s.soundSet).toBe('walnut');
  });
  it('give a new object each time, so one caller cannot change another\'s defaults', () => {
    const a = defaultSettings();
    a.goals!.blitz = { rating: 999, start: 1, date: 2, from: 3 };
    expect(defaultSettings().goals).toEqual({});
  });
});

describe('openSettings: settings saved by an older version', () => {
  const DAY = 86_400_000;
  const start = new Date(2026, 9, 5).getTime();
  /** The whole old shape, with a made-up goal for blitz and rapid together. */
  const old: Partial<Settings> = {
    id: 'settings', username: 'someone', welcomeDone: true, goalRating: 1400, goalStart: start, goalDate: start + 365 * DAY,
    startRatings: { blitz: 700, rapid: 950 }, boardTheme: 'blue', pieceSet: 'classic', soundSet: 'off', ownSounds: true,
    showCoordinates: false, showLegalMoves: true, animationMs: 120, analysisWorkers: 2, analyseOnThisDevice: true, lastSyncAt: 5,
  };

  it('the old goal moves over to blitz and rapid, once', () => {
    const { settings, moved } = openSettings(old);
    expect(moved).toBe(true);
    expect(settings.goals).toEqual({
      blitz: { rating: 1400, start, date: start + 365 * DAY, from: 700 },
      rapid: { rating: 1400, start, date: start + 365 * DAY, from: 950 },
    });
    // saved and opened again: the same goals, nothing left to move
    const again = openSettings(JSON.parse(JSON.stringify(settings)) as Partial<Settings>);
    expect(again.moved).toBe(false);
    expect(again.settings).toEqual(settings);
  });
  it('nothing else changes and nothing is lost: the old fields stay as they were', () => {
    expect(openSettings(old).settings).toMatchObject(old);
  });
  it('a goal removed after the move does not come back', () => {
    const { settings } = openSettings(old);
    const removed = openSettings({ ...settings, goals: {} });
    expect(removed.moved).toBe(false);
    expect(removed.settings.goals).toEqual({});
  });
  it('without an old goal there is nothing to move', () => {
    expect(openSettings({ ...old, goalRating: 0, goalStart: 0, goalDate: 0 })).toMatchObject({ moved: false, settings: { goals: {} } });
    expect(openSettings(undefined)).toEqual({ settings: defaultSettings(), moved: false });
  });
});
