import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../contracts/types';
import { games } from './madeUp';
import { FEW, answerTo, metMove, openingMap, pickOpening, type Known } from './map';
import type { OpeningDef } from './types';

/** Openings with only what the map reads. */
const def = (id: string, side: 'white' | 'black', reached: string, main = false) =>
  ({ id, side, title: id, reached: reached.split(' '), main, lines: [], start: '', idea: '', style: 'solid' }) as unknown as OpeningDef;
const PONZIANI = def('ponziani', 'white', 'e4 e5 Nf3 Nc6 c3', true);
const VIENNA = def('vienna', 'white', 'e4 e5 Nc3');
const ALAPIN = def('alapin', 'white', 'e4 c5 c3');
const CARO_ADV = def('caro-advance', 'white', 'e4 c6 d4 d5 e5');
const CARO = def('caro-kann', 'black', 'e4 c6', true);
const SLAV = def('slav', 'black', 'd4 d5 c4 c6');
const KINGS = def('kings-indian', 'black', 'd4 Nf6 c4 g6');
const ALL = [CARO, KINGS, SLAV, PONZIANI, VIENNA, ALAPIN, CARO_ADV];
const NOW = 1000;
const white = (n: number, moves: string, result: GameRecord['result']) => games(n, moves, { playerColor: 'white', result });
const black = (n: number, moves: string, result: GameRecord['result']) => games(n, moves, { playerColor: 'black', result });
const nothing = (): Known => 'none';
/** His two, not learned to the end. */
const his = (o: OpeningDef): Known => (o.main ? 'some' : 'none');

describe('the move an opening answers', () => {
  it('is Black\'s first move for a White opening, White\'s first move for a Black one', () => {
    expect(metMove(ALAPIN)).toBe('c5');
    expect(metMove(SLAV)).toBe('d4');
  });
});

describe('your map', () => {
  const list = [
    ...white(30, '1. e4 e5 2. Nf3 Nc6', 'win'), ...white(20, '1. e4 e5 2. Nf3 Nc6', 'loss'), ...white(2, '1. e4 e5 2. Nf3 Nc6', 'draw'),
    ...white(10, '1. e4 c5 2. Nf3 d6', 'loss'), ...white(5, '1. e4 c5 2. Nf3 d6', 'win'),
    ...white(20, '1. e4 d6 2. d4', 'win'), ...white(1, '1. e4 b6 2. d4', 'win'),
    ...white(5, '1. d4 d5', 'win'), // he opened with another move: not a game about 1.e4
  ];
  const map = openingMap(list, 'white', ALL, NOW);

  it('counts what Black answers to his 1.e4, the most met first, with his own score there', () => {
    expect(map.games).toBe(88);
    expect(map.first).toBe('e4');
    expect(map.rows.map((r) => [r.san, r.games])).toEqual([['e5', 52], ['d6', 20], ['c5', 15], ['c6', 0]]);
    expect(map.rows[0].share).toBeCloseTo(52 / 88);
    expect(map.rows[0].score).toBeCloseTo(31 / 52); // a draw is half
  });

  it('names the openings of the course against each move, and keeps a row for one he has not met yet', () => {
    expect(map.rows.map((r) => r.openings.map((o) => o.id))).toEqual([['ponziani', 'vienna'], [], ['alapin'], ['caro-advance']]);
  });

  it('names an opening also against another first move that it meets with the same set-up, but makes no row for a rare one', () => {
    const kings = { ...KINGS, alsoAgainst: ['c4', 'Nf3'] };
    const played = [...black(60, '1. e4 c6', 'win'), ...black(30, '1. d4 Nf6', 'win'), ...black(9, '1. c4 Nf6', 'loss'), ...black(1, '1. Nf3 d5', 'win')];
    const m = openingMap(played, 'black', [CARO, kings], NOW);
    expect(m.rows.map((r) => [r.san, r.games, r.openings.map((o) => o.id)])).toEqual([['e4', 60, ['caro-kann']], ['d4', 30, ['kings-indian']], ['c4', 9, ['kings-indian']]]);
    expect(m.others).toMatchObject({ games: 1, sans: ['Nf3'] });
    expect(openingMap([], 'black', [kings], NOW).rows.map((r) => r.san)).toEqual(['d4']); // never met: no row for it
  });

  it('puts what is rarely met, and has no opening, in one last row', () => {
    expect(map.others).toMatchObject({ games: 1, sans: ['b6'] });
    expect(map.others!.score).toBe(1);
  });

  it('with Black it counts White\'s first moves', () => {
    const m = openingMap([...black(6, '1. e4 c6', 'win'), ...black(4, '1. d4 d5', 'loss')], 'black', ALL, NOW);
    expect(m.first).toBeNull();
    expect(m.rows.map((r) => [r.san, r.games, r.score, r.openings.map((o) => o.id)])).toEqual([
      ['e4', 6, 1, ['caro-kann']],
      ['d4', 4, 0, ['slav', 'kings-indian']], // he answers 1...d5: the opening that starts so comes first
    ]);
    expect(m.others).toBeNull();
  });

  it('reads the last twelve months when there are enough games in them, else all of them', () => {
    const day = 86_400_000;
    const now = 1000 * day;
    const old = games(30, '1. d4 d5', { playedAt: now - 500 * day });
    const recent = games(45, '1. e4 c6', { playedAt: now - 20 * day });
    expect(openingMap([...old, ...recent], 'black', ALL, now)).toMatchObject({ games: 45, recent: true });
    expect(openingMap([...old, ...recent.slice(0, 10)], 'black', ALL, now)).toMatchObject({ games: 40, recent: false });
  });

  it('no games at all: every row is there, at zero', () => {
    const m = openingMap([], 'black', ALL, NOW);
    expect(m).toMatchObject({ games: 0, score: null, others: null });
    expect(m.rows.map((r) => [r.san, r.games, r.score])).toEqual([['e4', 0, null], ['d4', 0, null]]);
  });
});

describe('his answer to a move he meets', () => {
  const row = () => openingMap([...black(4, '1. d4 d5', 'loss')], 'black', ALL, NOW).rows[0];
  it('is the opening he has against it, else the first one the course has', () => {
    expect(answerTo(row(), nothing)).toEqual({ opening: SLAV, known: 'none' });
    expect(answerTo(row(), (o) => (o.id === 'kings-indian' ? 'some' : 'none'))).toEqual({ opening: KINGS, known: 'some' });
    expect(answerTo({ ...row(), openings: [] }, nothing)).toBeNull();
  });
});

describe('the opening that would help him most now', () => {
  const list = [
    ...white(60, '1. e4 e5 2. Nf3 Nc6', 'win'), ...white(40, '1. e4 e5 2. Nf3 Nc6', 'loss'),
    ...white(10, '1. e4 c5 2. Nf3 d6', 'win'), ...white(15, '1. e4 c5 2. Nf3 d6', 'loss'),
    ...black(40, '1. e4 c6', 'win'), ...black(40, '1. e4 c6', 'loss'),
    ...black(10, '1. d4 d5', 'win'), ...black(30, '1. d4 d5', 'loss'),
  ];
  const maps = (from = list) => [openingMap(from, 'white', ALL, NOW), openingMap(from, 'black', ALL, NOW)];

  it('is where he often meets a move and scores below his usual', () => {
    const p = pickOpening(maps(), his)!;
    expect(p.opening.id).toBe('slav');
    expect(p).toMatchObject({ san: 'd4', side: 'black', games: 40, few: false, worse: true, known: 'none' });
    expect(p.score).toBeCloseTo(0.25);
    expect(p.usual).toBeCloseTo(50 / 120);
  });

  it('may be one he has already, while he does not know all of it', () => {
    const bad = [...white(50, '1. e4 e5 2. Nf3 Nc6', 'loss'), ...white(30, '1. e4 c5', 'win'), ...white(20, '1. e4 c6', 'win')];
    expect(pickOpening(maps(bad), his)).toMatchObject({ opening: PONZIANI, san: 'e5', worse: true, known: 'some' });
    expect(pickOpening(maps(bad), (o) => (o.main ? 'all' : 'none'))).toMatchObject({ opening: ALAPIN, worse: false, known: 'none' });
  });

  it('a point or two below his usual is no news', () => {
    const near = [...white(54, '1. e4 e5', 'win'), ...white(46, '1. e4 e5', 'loss'), ...white(12, '1. e4 c5', 'win'), ...white(8, '1. e4 c5', 'loss')];
    expect(pickOpening(maps(near), his)).toMatchObject({ opening: ALAPIN, worse: false });
  });

  it('leaves out a move he has learned an opening against', () => {
    expect(pickOpening(maps(), (o) => (o.main || o.id === 'slav' ? 'all' : 'none'))!.opening.id).toBe('alapin');
  });

  it('says when it rests on few games, and does not trust two lost games', () => {
    const few = [...list.filter((g) => g.playerColor === 'white'), ...black(40, '1. e4 c6', 'win'), ...black(2, '1. d4 d5', 'loss')];
    expect(pickOpening(maps(few), his)!.opening.id).toBe('alapin');
    expect(FEW).toBe(20);
    const only = [...black(30, '1. e4 c6', 'win'), ...black(FEW - 1, '1. d4 d5', 'loss')];
    expect(pickOpening(maps(only), his)).toMatchObject({ opening: SLAV, few: true });
  });

  it('when nothing goes badly, it is the move he meets most and has nothing for', () => {
    const fine = [...white(20, '1. e4 e5', 'win'), ...white(8, '1. e4 c5', 'win'), ...white(3, '1. e4 c6', 'win')];
    expect(pickOpening(maps(fine), his)).toMatchObject({ opening: ALAPIN, worse: false, known: 'none' });
  });

  it('is nothing when he has an opening everywhere and scores as usual, knows all of them, or met none of the moves', () => {
    const fine = [...white(20, '1. e4 e5', 'win'), ...black(8, '1. e4 c6', 'win')];
    expect(pickOpening(maps(fine), () => 'some')).toBeNull();
    expect(pickOpening(maps(), () => 'all')).toBeNull();
    expect(pickOpening(maps([]), nothing)).toBeNull();
  });
});
