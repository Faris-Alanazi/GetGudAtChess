// The report behind "How good is each part of my game?": everything has one place, and the words fit the numbers.
import { describe, expect, it } from 'vitest';
import type { GameRecord, Headline, Matrix, SkillScore, SpotId, Verdict } from '../contracts/types';
import type { LossReport } from './lossReport';
import type { MonthSummary } from './monthly';
import { COUNTS, SKILL_NAMES } from './names';
import { COSTS_SHOWN, PARTS, WELL_SHOWN, myParts, partsReport, standsOut } from './parts';
import { SPOTS, SPOT_ORDER, type SpotLeak } from './spots';

const HEAD: Headline = { games: 40, accuracy: 70, mistakesPerGame: { inaccuracy: 2, mistake: 2, blunder: 1, miss: 1 }, lossPerGame: 100, unpunishedShare: 30 };
/** One skill with its verdict: 60 against 60, or 80 or 40 against 60. */
const skill = (id: string, verdict: Verdict | null = 'ok', o: Partial<SkillScore> = {}): SkillScore => ({
  id, name: SKILL_NAMES[id].name, help: '', value: verdict === 'strong' ? 80 : verdict === 'needs_work' ? 40 : 60, unit: 'percent', n: 50, status: 'ok', higherIsBetter: true,
  verdict, yardstick: { kind: 'peers', label: 'The players you face', value: 60, n: 50, margin: 5 }, ...(verdict ? {} : { noVerdict: 'few_examples' as const, yardstick: undefined }), ...o,
});
/** All skills OK, but for those given. */
const matrix = (other: Record<string, SkillScore> = {}): Matrix => ({
  speed: 'all', gamesUsed: 40, headline: HEAD, umbrellas: [{ id: 'all', name: 'All', skills: Object.keys(SKILL_NAMES).map((id) => other[id] ?? skill(id)) }],
});
const leak = (spot: SpotId, cost: number): SpotLeak => ({ spot, info: SPOTS[spot], costPerGame: cost, share: cost, n: Math.round(cost), exampleEventIds: [] });
const lost = (spots: SpotId[] = []): LossReport => ({ lost: [], unread: 0, groups: [], kinds: [], phases: [], gaveUp: [], decided: spots.map((spot) => ({ why: { decider: { spot } } })) as unknown as LossReport['decided'] });
const report = (o: Partial<Parameters<typeof partsReport>[0]> = {}) => partsReport({ mine: matrix(), peers: matrix(), spots: [], lost: lost(), months: {}, ...o });

describe('PARTS: everything he is measured on has one place', () => {
  it('every skill', () => {
    const ids = PARTS.flatMap((p) => [p.main, ...(p.more ?? [])]);
    expect([...ids].sort()).toEqual(Object.keys(SKILL_NAMES).sort());
    for (const id of ids) expect(COUNTS[id], id).toBeTruthy();
  });
  it('every kind of costly move', () => {
    expect(PARTS.flatMap((p) => p.spots ?? []).sort()).toEqual([...SPOT_ORDER].sort());
  });
});

describe('partsReport', () => {
  it('puts each part in one place: done well, or in the table', () => {
    const r = report({ mine: matrix({ opening_accuracy: skill('opening_accuracy', 'strong'), king_own: skill('king_own', 'strong', { value: 95 }) }) });
    expect(r.well.map((p) => p.id)).toEqual(['king', 'opening']);   // the clearest first
    expect([...r.well, ...r.rest].map((p) => p.id).sort()).toEqual(PARTS.map((p) => p.id).sort());
  });
  it('shows a few strong parts on top and says it of the others in the table', () => {
    const strong = Object.fromEntries(PARTS.slice(0, 5).map((p) => [p.main, skill(p.main, 'strong')]));
    const r = report({ mine: matrix(strong) });
    expect(r.well).toHaveLength(WELL_SHOWN);
    expect(r.rest.slice(0, 5 - WELL_SHOWN).every((p) => p.state === 'well')).toBe(true);
  });
  it('a part is behind when any of its numbers is, and its row shows that number', () => {
    const r = report({ mine: matrix({ endgame_accuracy: skill('endgame_accuracy', 'strong'), endgame_results: skill('endgame_results', 'needs_work') }) });
    expect(r.well).toEqual([]);
    expect(r.rest[0]).toMatchObject({ id: 'endgame', state: 'work', main: { id: 'endgame_results', you: 40, they: 60 } });
    expect(r.rest[0].more.map((n) => n.id)).toEqual(['endgame_accuracy', 'endgame_clean', 'stalemate_free']);
  });
  it('their number is the other half where only an even result is fair, and is left out where nothing is', () => {
    const r = report({
      mine: matrix({
        first_mistake: skill('first_mistake', 'strong', { value: 64, yardstick: { kind: 'even', label: 'An even result', value: 50, n: 0, margin: 5 } }),
        tilt: skill('tilt', 'ok', { value: 70, yardstick: { kind: 'self', label: 'Other games', value: 52, n: 40 } }),
        steady_play: skill('steady_play', null, { noVerdict: 'no_yardstick' }),
        castling: skill('castling', null),
      }),
    });
    expect(r.well.find((p) => p.id === 'first')?.main).toMatchObject({ you: 64, they: 36 });
    const more = [...r.well, ...r.rest].flatMap((p) => p.more);
    expect(more.find((n) => n.id === 'tilt')).toMatchObject({ you: 70, they: null, other: 52 });
    expect(more.find((n) => n.id === 'steady_play')).toMatchObject({ they: null, state: 'unknown', few: false });
    expect(more.find((n) => n.id === 'castling')).toMatchObject({ they: 60, state: 'unknown', few: true });
  });
  it('judges nothing while the players he faced are still worked out', () => {
    const none = Object.fromEntries(Object.keys(SKILL_NAMES).map((id) => [id, skill(id, null, { noVerdict: 'not_ready' })]));
    const r = report({ mine: matrix(none), peers: null });
    expect(r).toMatchObject({ compared: false, well: [], whole: { they: null } });
    expect(r.rest.every((p) => p.state === 'unknown' && p.main.they === null)).toBe(true);
  });

  const SPOTS_NOW = [leak('safe.later', 16), leak('safe.into_take', 15), leak('better.opening', 13), leak('threat.ignored', 10), leak('safe.exposed', 8), leak('safe.mate', 5), leak('chance.fork', 1)];
  it('the costliest patterns stand on top, every other kind at its own part, none twice', () => {
    const r = report({ spots: SPOTS_NOW, lost: lost(['safe.into_take', 'safe.into_take', 'safe.mate']) });
    expect(r.costs.map((c) => [c.leak.spot, c.decided])).toEqual([['safe.into_take', 2], ['threat.ignored', 0], ['safe.exposed', 0]]);
    expect(r.costs).toHaveLength(COSTS_SHOWN);
    const at = (id: string) => [...r.well, ...r.rest].find((p) => p.id === id)!.mistakes.map((c) => c.leak.spot);
    expect(at('safety')).toEqual(['safe.later']);
    expect(at('threats')).toEqual([]);
    expect(at('king')).toEqual(['safe.mate']);
    expect(at('chances')).toEqual(['chance.fork']);
    const shown = [...r.costs, ...[...r.well, ...r.rest].flatMap((p) => p.mistakes)].map((c) => c.leak.spot);
    expect([...shown].sort()).toEqual(SPOTS_NOW.map((s) => s.spot).sort());
  });

  it('a real change of the month stands at its part, for the speed it is about', () => {
    const item = (id: string, verdict: 'better' | 'worse' | null) => ({ id, name: id, unit: 'percent' as const, higherIsBetter: true, from: 10, to: 30, verdict });
    const month = { id: '2026-12', from: 0, to: 1, games: 40, few: false };
    const rapid = { month, main: [item('flag', 'worse'), item('unsafe', null), item('accuracy', 'better')], spots: [item('spot:safe.into_take', 'better')] } as unknown as MonthSummary;
    const r = report({ spots: SPOTS_NOW, months: { rapid, blitz: null } });
    const part = (id: string) => r.rest.find((p) => p.id === id)!;
    expect(part('clock').changes).toMatchObject([{ speed: 'rapid', item: { id: 'flag', verdict: 'worse' } }]);
    expect(part('safety').changes).toEqual([]);
    // it has something to say, so it keeps a row of its own; the ordinary parts do not
    expect(r.rest.filter(standsOut).map((p) => p.id)).toEqual(['clock']);
    expect(r.changes.map((c) => c.item.id)).toEqual(['flag', 'accuracy', 'spot:safe.into_take']);
    expect(r.whole.changes.map((c) => c.item.id)).toEqual(['accuracy']);
    expect(r.costs[0].changes.map((c) => c.item.verdict)).toEqual(['better']);
  });
});

it('myParts keeps its last report while the saved games are the same ones', () => {
  const games: GameRecord[] = [], now = new Date(2026, 11, 23).getTime();
  const first = myParts(games, {}, now);
  const analyses = {};
  expect(myParts(games, analyses, now)).not.toBe(first);   // other analyses
  const again = myParts(games, analyses, now + 60_000);
  expect(again).toBe(myParts(games, analyses, now));
  expect(myParts(games, analyses, now + 86_400_000)).not.toBe(again);   // the next day
  expect(myParts([], analyses, now + 86_400_000)).not.toBe(again);
  expect(first).toMatchObject({ games: 0, well: [], costs: [] });
});
