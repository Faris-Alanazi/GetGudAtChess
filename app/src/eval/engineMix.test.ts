import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../contracts/types';
import { mixNote, settingLabel, settingsIn } from './engineMix';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 9, 1);
const DEEP = 'sf19-full-4m-16m-v2';
const QUICK = 'sf19-lite-250k-1m-v2';
const game = (id: string, day: number) => ({ id, playedAt: T0 + day * DAY } as unknown as GameRecord);
const an = (stamp: string) => ({ budgetVersion: stamp } as unknown as GameAnalysis);
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);

describe('the month view says when the months mix engine settings', () => {
  it('names the settings in words', () => {
    expect(settingLabel(DEEP)).toBe('Stockfish 19 at Maximum');
    expect(settingLabel(QUICK)).toBe('Stockfish 19 Lite at Standard');
  });

  it('after a newest-first re-check: the date from which the deeper setting was used, and which months look better', () => {
    const games = [game('a', 0), game('b', 20), game('c', 40), game('d', 60), game('e', 79)];
    const analyses = { a: an(QUICK), b: an(QUICK), c: an(DEEP), d: an(DEEP), e: an(DEEP) };
    const spans = settingsIn(games, analyses, T0, T0 + 90 * DAY);
    expect(spans.map((s) => [s.label, s.games])).toEqual([['Stockfish 19 at Maximum', 3], ['Stockfish 19 Lite at Standard', 2]]);
    const note = mixNote(spans, dateOf)!;
    expect(note).toContain(`Games from ${dateOf(T0 + 40 * DAY)} on were analysed with Stockfish 19 at Maximum, older ones with Stockfish 19 Lite at Standard.`);
    expect(note).toContain('older months can look a little better');
    expect(note).toContain('Re-check all');
  });

  it('when the newer games are the shallower ones, it is the newer months that can look better', () => {
    const games = [game('a', 0), game('b', 50)];
    const note = mixNote(settingsIn(games, { a: an(DEEP), b: an(QUICK) }, T0, T0 + 90 * DAY), dateOf)!;
    expect(note).toContain('newer months can look a little better');
  });

  it('settings mixed through each other get a general note', () => {
    const games = [game('a', 0), game('b', 10), game('c', 20)];
    const note = mixNote(settingsIn(games, { a: an(DEEP), b: an(QUICK), c: an(DEEP) }, T0, T0 + 90 * DAY), dateOf)!;
    expect(note).toContain('mix games analysed with different settings');
  });

  it('one setting, games outside the window, or games without analysis: nothing to say', () => {
    const games = [game('a', 0), game('b', 10), game('z', 200), game('n', 5)];
    expect(mixNote(settingsIn(games, { a: an(DEEP), b: an(DEEP), z: an(QUICK) }, T0, T0 + 90 * DAY), dateOf)).toBeNull();
  });
});
