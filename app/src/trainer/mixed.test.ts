import { describe, expect, it, vi } from 'vitest';
import { seeded } from '../rush/picker';
import { ideaOf } from './ideas';
import { card, DAY, done, longestRun, look, NOW, own, play, pool, rating, round, sources } from './madeUp';
import { dayStart } from './memory';
import { ROUND, mixed } from './mixed';
import type { TrainerItem } from './types';

const isOwn = (i: TrainerItem) => i.id.startsWith('own:');
const shares = (items: TrainerItem[]) => ({
  safe: of(items, 'safe').length, own: items.filter(isOwn).length, puzzle: of(items, 'puzzle').filter((i) => !isOwn(i)).length, look: of(items, 'look').length,
});
const of = (items: TrainerItem[], kind: TrainerItem['kind']) => items.filter((i) => i.kind === kind);
/** The round `n` (0 for the first) of what was asked. */
const nth = (items: TrainerItem[], n: number) => items.slice(n * ROUND.total, (n + 1) * ROUND.total);

describe('the mixed questions', () => {
  it('go on round after round, and nothing comes twice', () => {
    const s = mixed(sources());
    const items = play(s, () => true, 40);
    expect(s.total).toBeNull();
    expect(items).toHaveLength(40);
    expect(new Set(items.map((i) => i.id)).size).toBe(40);
  });
  it('every round of ten has its share: four safe or not, three mistakes of his own, two puzzles, one look', () => {
    const items = play(mixed(sources()), () => true, 30);
    for (const n of [0, 1, 2]) expect(shares(nth(items, n))).toEqual({ safe: 4, own: 3, puzzle: 2, look: 1 });
  });
  it('one safe or not less, and a puzzle more, when his weak spots are something else', () => {
    const items = play(mixed(sources({ aims: ['chance.fork', 'chance.mate', 'safe.fork'] })));
    expect(shares(nth(items, 0))).toEqual({ safe: 3, own: 3, puzzle: 3, look: 1 });
  });
  it('the kinds take turns, so a short mix has some of each too', () => {
    const items = play(mixed(sources()), () => true, 30);
    expect(longestRun(items.map((i) => i.kind))).toBeLessThanOrEqual(2);
    expect(of(items.slice(0, 4), 'safe').length).toBeGreaterThanOrEqual(1);
    expect(of(items.slice(0, 4), 'puzzle').length).toBeGreaterThanOrEqual(2);
  });
  it('the first of the day is an easy puzzle, not the first after a pause', () => {
    expect(rating(play(mixed(sources()))[0])!).toBeLessThanOrEqual(1200 - 400 + 75);
    const later = Array.from({ length: 8 }, (_, k) => play(mixed(sources({ rng: seeded(k), today: new Set(['li:400-1']) }))).map(rating).find((r) => r !== null)!);
    expect(Math.max(...later)).toBeGreaterThan(875);
  });
  it('the other puzzles are about 240 under his level: about 80% right', () => {
    const rs = Array.from({ length: 12 }, (_, k) => play(mixed(sources({ rng: seeded(k) }))).slice(1)).flat().map(rating).filter((r) => r !== null);
    const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
    expect(mean).toBeGreaterThan(910);
    expect(mean).toBeLessThan(1010);
    expect(Math.max(...rs)).toBeLessThanOrEqual(1200 - 240 + 150 + 75);
  });
  it('some of the new puzzles train a weak spot, and only when they really do', () => {
    const aimed = Array.from({ length: 6 }, (_, k) => play(mixed(sources({ rng: seeded(k) })))).flat()
      .filter((i) => i.kind === 'puzzle' && i.puzzle.source === 'lichess' && i.why === 'aim');
    expect(aimed.length).toBeGreaterThan(5);
    for (const i of aimed) expect(i.kind === 'puzzle' && ideaOf(i.puzzle)).toBe(i.spot);
  });
  it('the same number of done items always gives the same item', () => {
    const s = mixed(sources());
    const items = play(s, () => true, 25);
    expect(s.next(done(items.slice(0, 4), () => false))).toBe(items[4]);
    expect(s.next(done(items.slice(0, 14)))).toBe(items[14]);
    expect(s.next([])).toBe(items[0]);
  });
});

describe('what comes back', () => {
  const cards = [card('li:900-1', 'puzzle'), card('li:900-2', 'puzzle', 2, dayStart(NOW, -4)), card('safe:g0:30', 'safe'), card('li:900-4', 'puzzle', 1, dayStart(NOW, 1)), card('li:gone', 'puzzle')];
  const seen = new Set(cards.map((c) => c.id));
  const mine = [own(1, 'chance.fork', 30, { attempts: 2, box: 1, dueAt: NOW + 3_600_000 }), own(2, 'chance.fork', 30, { attempts: 2, box: 3, dueAt: NOW + 5 * DAY })];
  it('his own positions, puzzles and safe rounds whose day has come, all of them within the first rounds', () => {
    const items = play(mixed(sources({ cards, seen, own: mine })), () => true, 20);
    expect(items.filter((i) => i.why === 'again').map((i) => i.id).sort()).toEqual(['li:900-1', 'li:900-2', 'own:g1:21', 'safe:g0:30']);
  });
  it('however much is waiting, half of every round is new, of every kind', () => {
    const cards = [...Array.from({ length: 9 }, (_, i) => card(`li:900-${i}`, 'puzzle')), ...Array.from({ length: 9 }, (_, i) => card(`safe:g${2 * i}:30`, 'safe'))];
    const mine = [...Array.from({ length: 9 }, (_, i) => own(i, 'chance.fork', 30, { attempts: 1, box: 1, dueAt: 0 })), ...Array.from({ length: 9 }, (_, i) => own(40 + i, 'chance.fork', 20))];
    const items = play(mixed(sources({ cards, own: mine, seen: new Set(cards.map((c) => c.id)) })), () => true, 30);
    for (const n of [0, 1, 2]) {
      expect(shares(nth(items, n))).toEqual({ safe: 4, own: 3, puzzle: 2, look: 1 });
      expect(shares(nth(items, n).filter((i) => i.why === 'again'))).toEqual({ safe: 2, own: 2, puzzle: 1, look: 0 });
    }
  });
  it('more of it when there is nothing new', () => {
    const mine = Array.from({ length: 9 }, (_, i) => own(i, 'chance.fork', 30, { attempts: 1, box: 1, dueAt: 0 }));
    const items = play(mixed(sources({ own: mine })), () => true, 30);
    expect([0, 1, 2].map((n) => nth(items, n).filter(isOwn).length)).toEqual([3, 3, 3]);
  });
  it('a safe round that comes back takes the place of a new one', () => {
    const back = [card('safe:g0:30', 'safe'), card('safe:g1:31', 'safe')];
    const first = nth(play(mixed(sources({ cards: back, seen: new Set(back.map((c) => c.id)) }))), 0);
    expect(of(first, 'safe')).toHaveLength(4);
    expect(first.filter((i) => i.why === 'again')).toHaveLength(2);
  });
});

describe('never the same position twice in a day', () => {
  it('what he missed last evening is not back after midnight', () => {
    const cards = [card('li:900-1', 'puzzle'), card('li:900-2', 'puzzle')];
    const items = play(mixed(sources({ cards, seen: new Set(cards.map((c) => c.id)), today: new Set(['li:900-1']) })));
    expect(items.some((i) => i.id === 'li:900-1')).toBe(false);
    expect(items.some((i) => i.id === 'li:900-2')).toBe(true);
  });
  it('the same moment of a game does not come as another question either', () => {
    const src = sources({
      own: [own(3, 'chance.fork', 90), own(4, 'chance.fork', 80)],
      rounds: [{ ...round(3, true), id: 'safe:g3:21', ply: 21 }, { ...round(4, false), id: 'safe:g4:22', ply: 22 }, round(5, true)],
      looks: () => [], today: new Set(['safe:g9:21', 'li:400-1']),
    });
    const ids = play(mixed(src), () => true, 20).map((i) => i.id);
    expect(ids).toContain('safe:g5:30');
    // one of the two forms, and only one
    expect(ids.filter((id) => ['own:g3:21', 'safe:g3:21'].includes(id))).toHaveLength(1);
    expect(ids.filter((id) => ['own:g4:21', 'safe:g4:22'].includes(id))).toHaveLength(1);
    const seenToday = play(mixed(sources({ own: [own(3, 'chance.fork', 90)], today: new Set(['safe:g3:20']) })), () => true, 20);
    expect(seenToday.some((i) => i.id === 'own:g3:21')).toBe(false);
  });
  it('and nothing new is something he has had before', () => {
    const seen = new Set([...pool.filter((p) => p.rating < 1100 && p.rating > 800).map((p) => p.id), ...Array.from({ length: 70 }, (_, i) => round(i, i % 2 === 0).id)]);
    for (const i of play(mixed(sources({ seen })))) expect(seen.has(i.id)).toBe(false);
  });
});

describe('his own mistakes', () => {
  it('those of his weak spots first, one of each in turn, then the other ones; weaker calm moves never', () => {
    const src = sources({ own: [own(1, 'better.calm', 90), own(2, 'chance.trade', 80), own(3, 'chance.fork', 30), own(4, 'chance.fork', 25), own(5, 'safe.into_take', 20)] });
    const mine = play(mixed(src), () => true, 40).filter(isOwn);
    expect(mine.map((i) => [i.id, i.why])).toEqual([['own:g3:21', 'aim'], ['own:g5:21', 'aim'], ['own:g4:21', 'aim'], ['own:g2:21', 'level']]);
  });
});

describe('when something is missing', () => {
  it('works with nothing but the collection', () => {
    const items = play(mixed(sources({ own: [], rounds: [], looks: () => [] })), () => true, 25);
    expect(items).toHaveLength(25);
    expect(items.every((i) => i.kind === 'puzzle')).toBe(true);
  });
  it('without the collection it goes on with what there is, to the last of it', () => {
    const items = play(mixed(sources({ pool: [], rounds: [round(1, true), round(2, false)], own: Array.from({ length: 13 }, (_, i) => own(i + 10, 'chance.fork', i)), looks: () => [] })), () => true, 50);
    expect(items).toHaveLength(15);
    expect(new Set(items.map((i) => i.id)).size).toBe(15);
  });
  it('a quick day has more rounds than looks were picked ahead: board vision goes on', () => {
    let game = 100;
    const looks = (n: number | 'stretch') => Array.from({ length: Number(n) }, () => look(game++));
    const items = play(mixed(sources({ looks })), () => true, 80);
    expect(items).toHaveLength(80);
    for (let r = 0; r < 8; r++) expect(items.slice(10 * r, 10 * r + 10).filter((x) => x.kind === 'look')).toHaveLength(1);
    // nothing new to look at: it is not asked again and again
    const none = vi.fn(() => []);
    play(mixed(sources({ looks: none })), () => true, 40);
    expect(none.mock.calls.length).toBeLessThanOrEqual(2);
  });
  it('ends when there is nothing at all', () => {
    expect(mixed(sources({ own: [], rounds: [], looks: () => [], pool: [] })).next([])).toBeNull();
  });
  it('ends when every puzzle has been asked', () => {
    const seen = new Set(pool.map((p) => p.id));
    expect(play(mixed(sources({ own: [], rounds: [], looks: () => [], seen })))).toHaveLength(0);
  });
});
