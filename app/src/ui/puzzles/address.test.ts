import { describe, expect, it } from 'vitest';
import type { TrainerItem } from '../../trainer/types';
import { aimsIn, gameLink, puzzlesLink, readAddress } from './address';

describe('puzzlesLink: the one place that writes these addresses', () => {
  it('nothing chosen: the Train page, where everything stands', () => {
    expect(puzzlesLink()).toBe('/');
    expect(puzzlesLink({ mode: null })).toBe('/');
  });

  it('a weak spot: ten items on it, at once', () => {
    expect(puzzlesLink({ aims: ['safe.into_take'] })).toBe('/train/puzzles?aim=safe.into_take');
    expect(puzzlesLink({ mode: 'aim', aims: ['safe.into_take', 'chance.fork'] })).toBe('/train/puzzles?aim=safe.into_take,chance.fork');
  });

  it('one kind of practice begins at once, whether the link says so or not', () => {
    expect(puzzlesLink({ mode: 'mistakes', start: true })).toBe('/train/puzzles?mode=mistakes&start=1');
    expect(puzzlesLink({ mode: 'puzzles' })).toBe('/train/puzzles?mode=puzzles&start=1');
    expect(puzzlesLink({ mode: 'mistakes', aims: ['hung_piece'] })).toBe('/train/puzzles?mode=mistakes&aim=hung_piece&start=1');
  });

  it('Puzzle rush has a page of its own, to choose the clock; only with a start it begins', () => {
    expect(puzzlesLink({ mode: 'rush' })).toBe('/train/rush');
    expect(puzzlesLink({ mode: 'rush', aims: ['chance.fork'] })).toBe('/train/rush?aim=chance.fork');
    expect(puzzlesLink({ mode: 'rush', clock: 'clock3', start: true })).toBe('/train/puzzles?mode=rush&clock=clock3&start=1');
    expect(puzzlesLink({ mode: 'rush', aims: ['chance.fork'], start: true })).toBe('/train/puzzles?mode=rush&clock=clock5&aim=chance.fork&start=1');
  });
});

describe('readAddress', () => {
  it('reads what puzzlesLink writes', () => {
    for (const a of [
      { mode: 'today', aims: [], clock: 'clock5', start: true }, { mode: 'rush', aims: ['chance.fork'], clock: 'noclock', start: true },
      { mode: 'mistakes', aims: ['hung_piece'], clock: 'clock5', start: true }, { mode: 'aim', aims: ['safe.into_take', 'chance.fork'], clock: 'clock5', start: true },
      { mode: 'look', aims: [], clock: 'clock5', start: true }, { mode: 'safe', aims: [], clock: 'clock5', start: true }, { mode: 'puzzles', aims: [], clock: 'clock5', start: true },
    ] as const) {
      const link = puzzlesLink({ ...a, aims: [...a.aims] });
      expect(readAddress(link.slice(link.indexOf('?'))), link).toEqual(a);
    }
  });

  it('nothing in it: nothing starts, and the link it stands for is the Train page', () => {
    for (const q of ['', '?', '?mode=chess&start=1', '?aim=nonsense', '?mode=aim&start=1']) {
      expect(readAddress(q), q).toMatchObject({ mode: null, aims: [], start: false });
      expect(puzzlesLink(readAddress(q)), q).toBe('/');
    }
  });

  it('a kind of practice starts at once, also from an older link without start=1', () => {
    expect(readAddress('?mode=mistakes')).toMatchObject({ mode: 'mistakes', start: true });
    expect(readAddress('?aim=chance.fork')).toMatchObject({ mode: 'aim', aims: ['chance.fork'], start: true });
    expect(readAddress('?aim=nonsense,chance.fork,chance.fork').aims).toEqual(['chance.fork']);
  });

  it('no clock runs because a page was opened: a rush without start=1 stands for its own page', () => {
    expect(readAddress('?mode=rush').start).toBe(false);
    expect(puzzlesLink(readAddress('?mode=rush&aim=chance.fork'))).toBe('/train/rush?aim=chance.fork');
    expect(readAddress('?mode=rush&start=1&clock=clock9')).toMatchObject({ mode: 'rush', clock: 'clock5', start: true });
  });

  it('the weak spots in the address of Puzzle rush, also the way its oldest links wrote them', () => {
    expect(aimsIn('?aim=chance.fork')).toEqual(['chance.fork']);
    expect(aimsIn('?focus=safe.into_take,chance.fork')).toEqual(['safe.into_take', 'chance.fork']);
    expect(aimsIn('')).toEqual([]);
  });
});

describe('gameLink: that moment in his game', () => {
  const link = (it: unknown) => gameLink(it as TrainerItem);
  it('his own position and a safe round: the position he had to think about', () => {
    expect(link({ kind: 'puzzle', puzzle: { source: 'own', gameId: 'g1', ply: 21 } })).toBe('/games/g1?ply=20');
    expect(link({ kind: 'safe', round: { gameId: 'g1', ply: 9 } })).toBe('/games/g1?ply=8');
  });
  it('board vision: the move he looked at', () => {
    expect(link({ kind: 'look', stretch: { gameId: 'g2', moves: [{ ply: 30 }] } })).toBe('/games/g2?ply=30');
  });
  it('a puzzle from the collection has no game of his', () => {
    expect(link({ kind: 'puzzle', puzzle: { source: 'lichess' } })).toBeNull();
  });
});
