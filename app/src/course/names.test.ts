import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { fingerprint, positionKey, type Book } from '../core/openings';
import { SMALL_CARO, line } from './madeUp';
import { nameAfter, nameTag, namesAlong, openingInWords, shortName, splitName, treeNames, wayName } from './names';
import { buildTree, treeOf } from './tree';

const fensOf = (sans: string) => {
  const c = new Chess();
  return sans.split(' ').map((s) => (c.move(s), c.fen()));
};
/** A tiny book: the named positions after these move lists. */
function bookOf(named: [string, string][]): Book {
  const names: [string, string][] = [];
  const positions: Record<string, number> = {};
  for (const [sans, name] of named) {
    const fens = fensOf(sans);
    fens.forEach((f, i) => {
      const k = fingerprint(positionKey(f));
      if (i === fens.length - 1) {
        names.push(['B10', name]);
        positions[k] = names.length - 1;
      } else if (!(k in positions)) positions[k] = -1;
    });
  }
  return { names, positions };
}

const BOOK = bookOf([
  ['e4 c6', 'Caro-Kann Defense'],
  ['e4 c6 d4 d5 e5', 'Caro-Kann Defense: Advance Variation'],
  ['e4 c6 d4 d5 e5 c5', 'Caro-Kann Defense: Advance Variation, Botvinnik-Carls Defense'],
  ['e4 c6 d4 d5 exd5', 'Caro-Kann Defense: Exchange Variation'],
]);

describe('opening names', () => {
  it('splits a name into family and variation', () => {
    expect(splitName('Caro-Kann Defense: Advance Variation')).toEqual({ family: 'Caro-Kann Defense', variation: 'Advance Variation' });
    expect(splitName('Ponziani Opening')).toEqual({ family: 'Ponziani Opening', variation: '' });
    expect(splitName(undefined)).toBeNull();
  });

  it('names each position as the review page does, keeping the last name after the book ends', () => {
    expect(namesAlong(BOOK, fensOf('e4 c6 d4 d5 e5 c5 dxc5'))).toEqual([
      undefined,
      'Caro-Kann Defense',
      'Caro-Kann Defense',
      'Caro-Kann Defense',
      'Caro-Kann Defense: Advance Variation',
      'Caro-Kann Defense: Advance Variation, Botvinnik-Carls Defense',
      'Caro-Kann Defense: Advance Variation, Botvinnik-Carls Defense',
    ]);
  });

  it('leaves out a remark that is no name: the book has "Rare Defenses" beside the most played move of all', () => {
    const normal = "King's Indian Defense: Normal Variation";
    const quiet = 'Italian Game: Classical Variation, Giuoco Pianissimo';
    const KID = 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6';
    const book = bookOf([[KID, normal], [`${KID} Nf3`, `${normal}, Rare Defenses`], ['e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 a4 a5', `${quiet}, with a4 a5`]]);
    expect(namesAlong(book, fensOf(`${KID} Nf3`)).slice(-2)).toEqual([normal, normal]);
    expect(namesAlong(book, fensOf('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 a4 a5')).at(-1)).toBe(quiet);
    const tree = buildTree([line('n', `${KID} Nf3 O-O`)], 'black');
    expect(treeNames(book, tree).get(tree.byPath.get(`${KID} Nf3`)!)).toBe(normal);
  });

  it('names every node of a tree', () => {
    const tree = treeOf(SMALL_CARO);
    const names = treeNames(BOOK, tree);
    expect(names.get(tree.root)).toBeUndefined();
    expect(names.get(tree.byPath.get('e4 c6 d4 d5 e5 c5 dxc5')!)).toBe('Caro-Kann Defense: Advance Variation, Botvinnik-Carls Defense');
    expect(names.get(tree.byPath.get('e4 c6 d4 d5 exd5')!)).toBe('Caro-Kann Defense: Exchange Variation');
  });

  it('a tag says in a word or two what a name adds', () => {
    expect(nameTag('Caro-Kann Defense: Advance Variation', 'Caro-Kann Defense')).toBe('Advance');
    expect(nameTag('Caro-Kann Defense: Advance Variation, Botvinnik-Carls Defense', 'Caro-Kann Defense')).toBe('Advance');
    expect(nameTag('Caro-Kann Defense: Exchange Variation, Rubinstein Variation', 'Caro-Kann Defense: Exchange Variation')).toBe('Rubinstein');
    expect(nameTag('Caro-Kann Defense: Panov Attack', 'Caro-Kann Defense: Exchange Variation')).toBe('Panov Attack');
    expect(nameTag('Slav Defense: Quiet Variation', "Queen's Pawn Game")).toBe('Slav');
    expect(nameTag('Caro-Kann Defense', 'Caro-Kann Defense')).toBe('');
    expect(nameTag(undefined, 'Caro-Kann Defense')).toBe('');
    expect(nameTag('Ponziani Opening', undefined)).toBe('Ponziani');
    expect(nameTag("Queen's Pawn Game: Accelerated London System", "Queen's Pawn Game")).toBe('Accelerated London');
    // "Attack" stays: the King's Indian Attack is not the King's Indian
    expect(nameTag("King's Indian Attack", 'Zukertort Opening')).toBe("King's Indian Attack");
  });

  it('a group of lines has the name its last reply gives, else the one all its replies give', () => {
    const slav = buildTree([
      line('a', 'd4 d5 Bf4 Nf6 e3 c5'), line('b', 'd4 d5 Bf4 Nf6 Nf3 e6'),
      line('c', 'd4 d5 c4 c6 Nc3 Nf6'), line('d', 'd4 d5 c4 c6 cxd5 cxd5'), line('e', 'd4 d5 e3 Nf6'),
    ], 'black');
    const names = treeNames(bookOf([
      ['d4 d5', "Queen's Pawn Game"], ['d4 d5 Bf4', "Queen's Pawn Game: London System"],
      ['d4 d5 c4 c6', 'Slav Defense'], ['d4 d5 c4 c6 cxd5', 'Slav Defense: Exchange Variation'],
    ]), slav);
    const called = (path: string) => wayName(names, slav, slav.byPath.get(path)!);
    expect(called('d4 d5 Bf4')).toBe('London');
    expect(called('d4 d5 Bf4 Nf6 e3')).toBe('London');
    expect(called('d4 d5 c4 c6 Nc3')).toBe('Slav');
    expect(called('d4 d5 c4 c6 cxd5')).toBe('Exchange');
    expect(called('d4 d5 e3')).toBe('');
  });

  it('a first move has a short name on the map', () => {
    const book = bookOf([['e4', "King's Pawn Game"], ['e4 c5', 'Sicilian Defense'], ['e4 c6', 'Caro-Kann Defense'], ['d4', "Queen's Pawn Game"], ['c4', 'English Opening']]);
    expect(['e4 c5', 'e4 c6', 'd4', 'c4'].map((m) => shortName(book, m.split(' ')))).toEqual(['Sicilian', 'Caro-Kann', "Queen's Pawn", 'English']);
    expect(shortName(book, ['h4'])).toBe('');
  });

  it('the header says what the name adds to the opening\'s own: the variation, or another opening\'s whole name', () => {
    const caro = 'Caro-Kann Defense';
    expect(nameAfter(`${caro}: Advance Variation, Botvinnik-Carls Defense`, 'Caro-Kann', caro)).toBe('Advance Variation, Botvinnik-Carls Defense');
    expect(nameAfter(caro, 'Caro-Kann', caro)).toBe('');
    expect(nameAfter('Ponziani Opening: Jaenisch Counterattack', 'Ponziani', 'Ponziani Opening')).toBe('Jaenisch Counterattack');
    expect(nameAfter("King's Pawn Game", 'Caro-Kann', caro)).toBe("King's Pawn Game");
    expect(nameAfter('Slav Defense: Quiet Variation', 'Caro-Kann', caro)).toBe('Slav Defense: Quiet Variation');
    expect(nameAfter(undefined, 'Caro-Kann', caro)).toBe('');
    expect(nameAfter('Slav Defense: Exchange Variation', 'Slav', "Queen's Pawn Game")).toBe('Exchange Variation');
    expect(nameAfter('Slav Defense', 'Slav', undefined)).toBe('');
  });

  it('and so for an opening that starts inside a bigger one', () => {
    const own = 'Caro-Kann Defense: Advance Variation';
    expect(nameAfter(own, 'Caro-Kann Advance', own)).toBe('');
    expect(nameAfter(`${own}, Short Variation`, 'Caro-Kann Advance', own)).toBe('Short Variation');
    expect(nameAfter('Caro-Kann Defense: Exchange Variation', 'Caro-Kann Advance', own)).toBe('Exchange Variation');
    expect(nameAfter('Scandinavian Defense: Modern Variation', 'Against the Scandinavian', 'Scandinavian Defense')).toBe('Modern Variation');
  });

  it('puts an opening into a sentence, also one named after what the other side plays', () => {
    expect(openingInWords('Slav')).toBe('the Slav');
    expect(openingInWords("King's Indian")).toBe("the King's Indian");
    expect(openingInWords('Against the Scandinavian')).toBe('what to play against the Scandinavian');
  });
});
