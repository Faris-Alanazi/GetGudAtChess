// The golden game of the grading study : a real Ponziani that White, the player, won
// by mate on move 39. The fixture is the game's saved analysis (plain numbers as stored) with the study's deep lines
// on the positions the app's deep pass chooses. No names.
// 23.Ba6+ also carries its deep Brilliant check (10M nodes on Lite, MultiPV 3).
// The marks are worked out exactly as the recount of a saved game does (core/marks.ts withMarks), and the book as the
// game page does (core/openings.ts followBook).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MoveRecord } from '../contracts/types';
import { markReason, withMarks } from './marks';
import { followBook, type Book } from './openings';
import { brilliantCandidates, checkedFacts, judgeSpecial } from './special';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const fixture = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'golden-ponziani.json'), 'utf8')) as { moves: MoveRecord[] };
const book = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'public', 'openings', 'book.json'), 'utf8')) as Book;

const moves = withMarks(fixture.moves);
const inBook = followBook(book, moves.map((m) => m.fenAfter)).map((b) => b.book);
/** The mark the player sees: book > brilliant > great > miss > plain. */
const shown = (i: number) => (inBook[i] ? 'book' : moves[i].special ?? moves[i].label ?? 'none');
const byName = (name: string) => {
  const i = moves.findIndex((m) => `${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san}` === name);
  if (i < 0) throw new Error(`no move ${name} in the golden game`);
  return i;
};

describe('the golden game, move by move (spec §4)', () => {
  it('the opening: three of the player\'s moves and two of the opponent\'s are book', () => {
    for (const n of ['1. e4', '1... e5', '2. Nf3', '2... Nc6', '3. c3']) expect(shown(byName(n)), n).toBe('book');
  });
  it.each([
    ['3... Bc5', 'mistake'],      // 10.2 points lost
    ['6... Na5', 'blunder'],      // 27.2 points lost (chess.com: a mistake, by their curve)
    ['7. b4', 'excellent'],       // 0.4 lost, wins the knight
    ['23. Ba6+', 'brilliant'],    // a bishop given, Kxa6 forced, White stays winning (decisions §1a)
    ['31. Rxc7+', 'best'],        // mate in 15, but the second line also wins: not Great
    ['34. Qxc8+', 'best'],        // the only move that keeps the win, but a plain recapture (decisions §4)
    ['37. Rc1+', 'miss'],         // mate in 6 was there
    ['37... Kb7', 'blunder'],     // walks into mate: a Blunder, not a Miss
    ['38. Qd7+', 'best'],
    ['39. Ra1#', 'best'],
  ])('%s is %s', (name, mark) => {
    expect(shown(byName(name))).toBe(mark);
  });
  it('37. Rc1+ gives up a mate, and says so in plain words', () => {
    const m = moves[byName('37. Rc1+')];
    expect(m.missWhy).toEqual({ kind: 'mate', mateIn: 6 });
    expect(markReason(m)).toBe('You had mate in 6 (37.e5). This lets it go, and now you are losing.');
  });
  it('23. Ba6+ is explained in plain words', () => {
    const m = moves[byName('23. Ba6+')];
    expect(markReason(m, 'brilliant')).toBe('You gave up your bishop, and it works.');
  });
});

describe('the golden game and the deep Brilliant check', () => {
  it('23. Ba6+ is the only move the Brilliant rule picks, and it holds at 10 million nodes on Lite', () => {
    const i = byName('23. Ba6+');
    expect(brilliantCandidates(fixture.moves)).toEqual([i]);
    const c = fixture.moves[i].brilliantCheck!;
    expect(c.nodes).toBeGreaterThanOrEqual(10_000_000);
    expect(c.engine).toBe('lite');
    expect(judgeSpecial(checkedFacts(fixture.moves, i)!)?.mark).toBe('brilliant');
  });
  it('without its deep check, 23. Ba6+ gets the mark it would otherwise have, and nothing else moves', () => {
    const i = byName('23. Ba6+');
    const bare = withMarks(fixture.moves.map(({ brilliantCheck: _c, ...m }) => m));
    expect(bare[i].special).toBeUndefined();
    expect(bare[i].label).toBe('excellent');   // not the engine's first choice, nothing lost
    bare.forEach((m, k) => {
      if (k === i) return;
      expect([m.label, m.special, m.missWhy], `${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san}`)
        .toEqual([moves[k].label, moves[k].special, moves[k].missWhy]);
    });
  });
});

describe('the golden game, the counts (spec §4; chess.com in the comments)', () => {
  const count = (isPlayer: boolean) => {
    const c: Record<string, number> = {};
    moves.forEach((m, i) => { if (m.isPlayer === isPlayer) c[shown(i)] = (c[shown(i)] ?? 0) + 1; });
    return c;
  };
  it('the player: Brilliant 1, Great 0, Book 3, Best 19, Excellent 12, Good 3, Miss 1, Blunder 0', () => {
    // chess.com: Brilliant 1, Great 1 (34. Qxc8+), Book 3, Best 19, Excellent 9, Good 3, Inaccuracy 2, Miss 1
    expect(count(true)).toEqual({ brilliant: 1, book: 3, best: 19, excellent: 12, good: 3, miss: 1 });
  });
  it('the opponent: Book 2, Best 13, Excellent 13, Good 7, Mistake 1, Blunder 2', () => {
    // chess.com: Book 2, Best 13, Excellent 7, Good 9, Inaccuracy 4, Mistake 2, Blunder 1
    expect(count(false)).toEqual({ book: 2, best: 13, excellent: 13, good: 7, mistake: 1, blunder: 2 });
  });
});
