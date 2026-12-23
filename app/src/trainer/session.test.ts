import { describe, expect, it } from 'vitest';
import { seeded } from '../rush/picker';
import { ideaOf, isUnsafe } from './ideas';
import { AIMS, DAY, NOW, card, own, play, rating, round, sources } from './madeUp';
import { dayStart } from './memory';
import { planSession } from './session';

describe('ten puzzles of the collection', () => {
  const missed = Array.from({ length: 5 }, (_, i) => card(`li:900-${i}`, 'puzzle', 1, dayStart(NOW, -i)));
  it('the missed ones that are due come first, three at most, then new ones, nothing twice', () => {
    const src = sources({ cards: missed, seen: new Set(missed.map((c) => c.id)), own: [own(1, 'chance.fork', 30, { attempts: 2, box: 1, dueAt: NOW })] });
    const s = planSession('puzzles', src);
    const items = play(s);
    expect(s.total).toBe(10);
    expect(items.map((i) => i.why === 'again')).toEqual([true, true, true, ...Array(7).fill(false)]);
    expect(new Set(items.map((i) => i.id)).size).toBe(10);
    // never a position of his own: those are "My mistakes"
    expect(items.every((i) => i.kind === 'puzzle' && i.puzzle.source === 'lichess')).toBe(true);
  });
  it('a missed one that is not due yet stays away', () => {
    const later = card('li:900-1', 'puzzle', 1, dayStart(NOW, 1));
    expect(play(planSession('puzzles', sources({ cards: [later], seen: new Set([later.id]) }))).some((i) => i.id === later.id)).toBe(false);
  });
  it('the new ones are at his level, and every second one trains a weak spot', () => {
    const runs = Array.from({ length: 10 }, (_, k) => play(planSession('puzzles', sources({ rng: seeded(k) }))));
    for (const items of runs) {
      expect(items).toHaveLength(10);
      items.forEach((i, k) => {
        if (k % 2 === 0) expect(i.why).toBe('level');
        if (i.why === 'aim') expect(i.kind === 'puzzle' && ideaOf(i.puzzle)).toBe(i.spot);
      });
    }
    expect(runs.flat().filter((i) => i.why === 'aim').length).toBeGreaterThan(25);
    const rs = runs.flat().map((i) => rating(i)!);
    expect(rs.reduce((a, b) => a + b, 0) / rs.length).toBeGreaterThan(910);
    expect(rs.reduce((a, b) => a + b, 0) / rs.length).toBeLessThan(1010);
  });
  it('without the collection there is nothing', () => {
    expect(planSession('puzzles', sources({ pool: [] })).total).toBe(0);
  });
});

describe('ten items on a weak spot', () => {
  it('a move that was not safe: mostly safe rounds of that kind, both answers among them, and his own positions', () => {
    const items = play(planSession('aim', sources(), { aims: ['safe.into_take'] }));
    expect(items).toHaveLength(10);
    const safe = items.filter((i) => i.kind === 'safe');
    expect(safe.length).toBeGreaterThanOrEqual(6);
    expect(new Set(safe.map((i) => i.kind === 'safe' && i.round.safe)).size).toBe(2);
    for (const i of items) expect(i).toMatchObject({ spot: 'safe.into_take', why: 'aim' });
    expect(items.filter((i) => i.id.startsWith('own:')).length).toBeGreaterThanOrEqual(3);
  });
  it('a missed chance: puzzles whose solution is that idea, and his own positions', () => {
    const items = play(planSession('aim', sources(), { aims: ['chance.fork'] }));
    expect(items).toHaveLength(10);
    for (const i of items) {
      expect(i.spot).toBe('chance.fork');
      if (i.kind === 'puzzle' && i.puzzle.source === 'lichess') expect(ideaOf(i.puzzle)).toBe('chance.fork');
    }
    expect(items.filter((i) => i.id.startsWith('li:')).length).toBeGreaterThanOrEqual(5);
  });
  it('several spots take turns; a broad cause from an old link works too', () => {
    const items = play(planSession('aim', sources(), { aims: ['safe.fork', 'chance.fork'] }));
    expect(items.filter((i) => i.spot === 'safe.fork').length).toBeGreaterThanOrEqual(4);
    expect(items.filter((i) => i.spot === 'chance.fork').length).toBeGreaterThanOrEqual(4);
    expect(play(planSession('aim', sources(), { aims: ['hung_piece'] })).every((i) => i.spot === 'safe.into_take')).toBe(true);
  });
  it('without chosen spots: the three costliest now', () => {
    const s = planSession('aim', sources());
    expect(s.aims).toEqual(AIMS);
  });
  it('fills up honestly when the spot has nothing left: those items do not claim to train it', () => {
    const items = play(planSession('aim', sources({ rounds: [], own: [] }), { aims: ['safe.fork'] }));
    expect(items).toHaveLength(10);
    for (const i of items) expect(i).toMatchObject({ kind: 'puzzle', why: 'level' });
    expect(items.some((i) => i.spot === 'safe.fork')).toBe(false);
  });
});

describe('my mistakes', () => {
  it('ten: first the ones that come back, then the costliest of his weak spots, the calm ones too', () => {
    const src = sources({ own: [...sources().own, own(50, 'better.calm', 5, { attempts: 1, box: 1, dueAt: NOW - DAY })] });
    const items = play(planSession('mistakes', src));
    expect(items).toHaveLength(10);
    expect(items[0]).toMatchObject({ id: 'own:g50:21', why: 'again' });
    expect(items[1]).toMatchObject({ id: 'own:g29:21', why: 'aim' });
    expect(items.every((i) => i.id.startsWith('own:'))).toBe(true);
  });
  it('only the spots asked for', () => {
    const s = planSession('mistakes', sources(), { aims: ['better.calm'] });
    expect(s.total).toBe(10);
    expect(play(s).every((i) => i.spot === 'better.calm')).toBe(true);
    expect(planSession('mistakes', sources(), { aims: ['safe.mate'] }).total).toBe(0);
  });
});

describe('safe or not', () => {
  it('ten rounds, what comes back first, about half of them safe, never predictable by counting', () => {
    let safe = 0;
    const same = new Set<number>();
    for (let k = 0; k < 40; k++) {
      const items = play(planSession('safe', sources({ rng: seeded(k), cards: [card('safe:g0:30', 'safe')], seen: new Set(['safe:g0:30']) })));
      expect(items).toHaveLength(10);
      expect(items[0]).toMatchObject({ id: 'safe:g0:30', why: 'again' });
      const n = items.slice(1).filter((i) => i.kind === 'safe' && i.round.safe).length;
      safe += n;
      same.add(n);
    }
    expect(safe / 360).toBeGreaterThan(0.44);
    expect(safe / 360).toBeLessThan(0.56);
    expect(same.size).toBeGreaterThan(2);
  });
  it('the spots asked for come first', () => {
    const items = play(planSession('safe', sources(), { aims: ['safe.fork'] }));
    expect(items.every((i) => i.spot === 'safe.fork')).toBe(true);
  });
  it('as many as there are', () => {
    expect(planSession('safe', sources({ rounds: [round(1, true), round(2, false)] })).total).toBe(2);
    expect(planSession('safe', sources({ rounds: [] })).total).toBe(0);
  });
});

describe('board vision', () => {
  it('one stretch, move by move', () => {
    const s = planSession('look', sources());
    expect(s.total).toBe(6);
    expect(play(s).every((i) => i.kind === 'look')).toBe(true);
  });
});

describe('puzzle rush', () => {
  it('has no end, only rated puzzles, starts 350 under his level and gets 35 harder with each one solved', () => {
    const s = planSession('rush', sources());
    expect(s.total).toBeNull();
    const items = play(s, () => true, 20);
    expect(items).toHaveLength(20);
    expect(items.every((i) => i.kind === 'puzzle' && i.puzzle.source === 'lichess')).toBe(true);
    items.forEach((i, k) => expect(Math.abs(rating(i)! - (850 + 35 * k)), `puzzle ${k}`).toBeLessThanOrEqual(75));
  });
  it('a miss does not make the next one harder', () => {
    const items = play(planSession('rush', sources()), (i) => i % 2 === 0, 10);
    expect(Math.abs(rating(items[9])! - (850 + 35 * 5))).toBeLessThanOrEqual(75);
  });
  it('with a weak spot chosen, more than half of them train it', () => {
    const items = play(planSession('rush', sources(), { aims: ['chance.fork'] }), () => true, 25);
    const forks = items.filter((i) => i.why === 'aim');
    expect(forks.length).toBeGreaterThanOrEqual(11);
    expect(forks.length).toBeLessThan(23);
    for (const i of forks) expect(i.kind === 'puzzle' && ideaOf(i.puzzle)).toBe('chance.fork');
  });
  it('for a move that was not safe: the same trick from the winning side', () => {
    const items = play(planSession('rush', sources(), { aims: ['safe.fork'] }), () => true, 25);
    expect(items.filter((i) => i.kind === 'puzzle' && ideaOf(i.puzzle) === 'chance.fork').length).toBeGreaterThanOrEqual(11);
  });
});

it('unsafe spots are the shield ones and a threat left alone', () => {
  expect(AIMS.map(isUnsafe)).toEqual([true, true, false]);
});
