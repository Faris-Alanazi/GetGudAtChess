import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../../contracts/types';
import { KIND_NAME } from '../play/paused';
import { ORIGIN_FILTERS, gameLabel, matchesOrigin, originOf } from './origin';

const game = (p: Partial<GameRecord>): GameRecord => ({
  id: 'g', source: 'chesscom', pgn: '', playedAt: 1, timeControl: '600', baseSeconds: 600, incrementSeconds: 0,
  speed: 'rapid', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them', result: 'win',
  termination: 'resignation', plyCount: 40, ...p,
});

const chesscom = game({});
const bot = game({ id: 'app-1', source: 'app', botLevel: 3, rated: false, appMode: 'bot' });
const oldBot = game({ id: 'app-0', source: 'app', botLevel: 5, rated: false });            // saved before appMode existed
const helped = game({ id: 'app-2', source: 'app', botLevel: 2, rated: false, appMode: 'bot', coached: true });       // a take-back or the colours
const withCoach = game({ id: 'app-3', source: 'app', botLevel: 4, rated: false, appMode: 'coach', coached: true, timeControl: '-' });
const olderWithCoach = game({ id: 'app-4', source: 'app', botLevel: 1, rated: false, appMode: 'bot', coached: true, timeControl: '-' }); // before 23 Dec 2026
const byHand = game({ id: 'hand-1', source: 'manual', rated: false, venue: 'board' });

describe('the label on every game', () => {
  it('names where each kind of game came from', () => {
    expect(gameLabel(chesscom)).toBe('chess.com');
    expect(gameLabel(bot)).toBe('Normal game');
    expect(gameLabel(withCoach)).toBe('With the coach');
    expect(gameLabel(byHand)).toBe('Added by hand');
  });

  it('uses the two names of the Play page, so a game is called the same before and after it', () => {
    expect(gameLabel(bot)).toBe(KIND_NAME.normal);
    expect(gameLabel(withCoach)).toBe(KIND_NAME.safety);
  });

  it('leaves the level out: the name beside it says it already ("Bot level 3")', () => {
    for (const g of [bot, oldBot, helped, withCoach, olderWithCoach]) expect(gameLabel(g)).not.toMatch(/level|\d/);
  });

  it('an app game saved before the label existed reads as a normal game', () => {
    expect(gameLabel(oldBot)).toBe('Normal game');
  });

  it('an older game with the coach was saved as a bot game: it had no clock, which no other game here has', () => {
    expect(gameLabel(olderWithCoach)).toBe('With the coach');
  });

  it('a normal game with a take-back or the colours stays a normal game: the help shows elsewhere, not in the label', () => {
    expect(gameLabel(helped)).toBe('Normal game');
  });

  it('a game played here without a saved level is a normal game too', () => {
    expect(gameLabel(game({ source: 'app' }))).toBe('Normal game');
  });
});

describe('the filter in My games', () => {
  const all = [chesscom, bot, oldBot, helped, withCoach, olderWithCoach, byHand];
  const pick = (f: Parameters<typeof matchesOrigin>[1]) => all.filter((g) => matchesOrigin(g, f)).map((g) => g.id);

  it('offers All, chess.com, Played here and Added by hand, in that order', () => {
    expect(ORIGIN_FILTERS.map((o) => o.label)).toEqual(['All', 'chess.com', 'Played here', 'Added by hand']);
  });

  it('All keeps every game', () => {
    expect(pick('all')).toEqual(all.map((g) => g.id));
  });

  it('chess.com keeps only the chess.com games', () => {
    expect(pick('chesscom')).toEqual(['g']);
  });

  it('Played here keeps every game played in the app, alone or with the coach', () => {
    expect(pick('here')).toEqual(['app-1', 'app-0', 'app-2', 'app-3', 'app-4']);
  });

  it('Added by hand keeps only the games added by hand', () => {
    expect(pick('hand')).toEqual(['hand-1']);
  });

  it('each game belongs to exactly one of the three', () => {
    for (const g of all) {
      expect(['chesscom', 'here', 'hand'].filter((f) => matchesOrigin(g, f as 'chesscom' | 'here' | 'hand'))).toEqual([originOf(g)]);
    }
  });
});
