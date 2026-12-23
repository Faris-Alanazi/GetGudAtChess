// The numbers of the Progress page as facts for the coach. Made-up players only.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { SPOT_ORDER } from '../../src/eval/spots';
import { evaluationOf, exampleGames } from './evaluation';
import type { Saved } from './findGames';
import { madeUpChances, madeUpGame } from './madeUp';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 18).getTime();
const FORK = { spot: 'safe.fork' as const, best: 'Nxd4', refutation: ['d8g5'] };
const CALM = { spot: 'better.calm' as const, best: 'd3' };

/** `n` lost games, one a day: a fork decided each of them. Every third one is a blitz game. */
function player(n: number, over: (i: number) => Partial<GameRecord> = () => ({})): Saved {
  const games = Array.from({ length: n }, (_, i) => madeUpGame({
    id: `g${i}`, source: 'chesscom', rated: true, playedAt: NOW - (i + 1) * DAY, plyCount: 60, opponentName: `opp-${i}`, playerRating: 900 - i, opponentRating: 910,
    speed: i % 3 === 2 ? 'blitz' : 'rapid', ...over(i),
  }));
  const analyses: Record<string, GameAnalysis> = Object.fromEntries(games.map((g) => [g.id, madeUpChances(g, [52, 52, 55, 60], 20, { 2: CALM, 3: FORK })]));
  return { games, analyses, book: null, now: NOW };
}
const facts = (d: Saved, speed: 'all' | 'blitz' | 'rapid' = 'all', settings = {}) => evaluationOf({ ...d, settings, runs: [], answers: [], looks: [] }, speed);

describe('the evaluation as facts', () => {
  const d = player(30);
  const f = facts(d, 'all', { goals: { rapid: { rating: 1100, start: NOW - 60 * DAY, date: NOW + 200 * DAY, from: 860 } } });

  it('why he loses, in the sentence of the page and with the numbers behind it', () => {
    expect(f.about).toBe('his blitz and rapid games together');
    expect(f.games_analysed).toBe(30);
    expect(f.why_he_loses).toMatchObject({
      counted: 'the 30 lost games of the last 3 months', in_one_sentence: 'Most of your losses came from one big mistake.',
      reasons: ['One big mistake: 30 (100%)'], when_one_move_decided_it: ['Not safe: your own move let them take something or mate you. 30 (100%)'],
    });
  });

  it('what costs him most, what it did, and the question that catches it', () => {
    expect(f.costliest_mistakes).toHaveLength(1);   // weaker calm moves have no pattern to see
    expect(f.costliest_mistakes[0]).toMatchObject({
      kind: 'safe.fork', name: 'Threat? Allowing a fork (Safe?)', what_it_did: 'It decided 30 lost games in the last 3 months',
      how_often: expect.stringMatching(/^30 times in the latest 30 games\. That is \d+% of all the winning chance his mistakes gave away\.$/),
      the_question_that_catches_it: 'Before you let go of a piece, ask: Safe? After my move, can they check, take or attack?',
    });
    expect(SPOT_ORDER).toContain(f.costliest_mistakes[0].kind);
  });

  it('while the players he faced are still being worked out, only what is measured against an even result is judged', () => {
    expect(f.compared_with_the_players_he_faces).toBe(false);
    expect(f.does_well).toEqual([]);
    expect(f.needs_work.map((p) => p.part)).toEqual(['Avoiding the first big mistake', 'Staying calm']);
    expect(f.needs_work[0].number).toBe('In 0% of your games they make the first big mistake, not you.');
    expect(f).toMatchObject({ not_compared_yet: expect.arrayContaining(['The opening', 'Using your clock']) });
    expect(f).not.toHaveProperty('too_few_games_to_say');
  });

  it('games that are still being counted after an update are named, with what that means', () => {
    expect(f).not.toHaveProperty('games_still_being_counted');
    const old = { ...d, analyses: Object.fromEntries(Object.entries(d.analyses).map(([id, a]) => [id, { ...a, eventsVersion: 1 }])) };
    const g = facts(old, 'all');
    expect(g).toMatchObject({ games_still_being_counted: g.games_analysed, what_that_means: expect.stringContaining('ask again in a few minutes') });
    expect(g.costliest_mistakes).toEqual([]);
  });

  it('the latest month, when there is one before it to compare with', () => {
    expect(f.the_latest_month).toEqual([expect.stringMatching(/^rapid, \p{L}+ against the month before: /u)]);
  });

  it('where his rating goes, in every mode that has one', () => {
    expect(f.rating.map((r) => r.speed)).toEqual(['rapid', 'blitz']);
    expect(f.rating[0]).toMatchObject({ now: 900, goal: { rating: 1100, by: '2027-07-11' } });
    expect(f.rating[0].pace).toMatch(/^Your pace is |rapid games? in the last/);
  });

  it('one speed alone counts only that speed', () => {
    const b = facts(d, 'blitz');
    expect(b).toMatchObject({ about: 'his blitz games', games_analysed: 10 });
    expect(b.why_he_loses!.counted).toBe('the 10 lost games of the last 3 months');
    expect(b.rating.map((r) => r.speed)).toEqual(['blitz']);
    expect(b.costliest_mistakes[0].how_often).toMatch(/^10 times in the latest 10 games/);
  });

  it('few lost games show no pattern, and no game at all says only that', () => {
    expect(facts(player(4)).why_he_loses).toEqual({ counted: 'the 4 lost games of the last 3 months', in_one_sentence: '4 lost games so far. That is too few to see a pattern.' });
    const none = facts({ games: [], analyses: {}, book: null, now: NOW });
    expect(none).toMatchObject({ games_analysed: 0, costliest_mistakes: [], rating: [] });
    expect(none).not.toHaveProperty('why_he_loses');
  });

  it('whether his training works, once he has trained something', () => {
    expect(f).not.toHaveProperty('is_his_training_working');
    const answers = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, at: NOW - DAY, mode: 'mistakes', kind: 'puzzle', itemId: `p${i}`, ok: true, ms: 9000, spot: 'safe.fork' }));
    expect(evaluationOf({ ...d, settings: {}, runs: [], answers: answers as never, looks: [] }, 'all').is_his_training_working).toEqual({ in_one_sentence: 'Too early to say.', trained: ['Allowing a fork'] });
  });
});

describe('his own games as examples', () => {
  it('two lost games that the costliest mistake decided, the newest first', () => {
    const ex = exampleGames(player(5), 'all');
    expect(ex.map((m) => m.game_id)).toEqual(['g0', 'g1']);
    expect(ex[0]).toMatchObject({ decided_the_game: true, he_played: { san: 'Nxe5' }, better_move: { san: 'Nxd4' }, kind_of_mistake: 'Threat? Allowing a fork (Safe?)' });
  });
  it('of the speed he asks about', () => {
    expect(exampleGames(player(9), 'blitz').map((m) => m.game_id)).toEqual(['g2', 'g5']);
  });
  it('when that mistake decided no lost game: where it cost him most', () => {
    const d = player(3, () => ({ result: 'win' }));
    expect(exampleGames(d, 'all').map((m) => m.game_id)).toEqual(['g0', 'g1']);
    expect(exampleGames({ games: [], analyses: {}, book: null, now: NOW }, 'all')).toEqual([]);
  });
});
