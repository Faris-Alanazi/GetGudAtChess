// Opening names: every page files a game under the book's name, the one the review shows on its book moves.
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { fingerprint, positionKey, type Book } from '../core/openings';
import { bookFamily, openingOf, openingsTable } from './openings';

/** The positions after each move of a line, from the start. */
function fens(sans: string[]): string[] {
  const c = new Chess();
  return sans.map((s) => { c.move(s); return c.fen(); });
}

// a small book: 1.e4 is on the way, 1.e4 c6 is the Caro-Kann, 1.e4 c6 2.d4 d5 its main line
const LINE = fens(['e4', 'c6', 'd4', 'd5']);
const BOOK: Book = {
  names: [['B10', 'Caro-Kann Defense'], ['B12', 'Caro-Kann Defense: Main Line, with 3.e5']],
  positions: {
    [fingerprint(positionKey(LINE[0]))]: -1,
    [fingerprint(positionKey(LINE[1]))]: 0,
    [fingerprint(positionKey(LINE[2]))]: -1,
    [fingerprint(positionKey(LINE[3]))]: 1,
  },
};
const PGN = '[Event "x"]\n[Result "*"]\n\n1. e4 c6 2. d4 d5 3. Nc3 dxe4 *';

function game(id: string, o: Partial<GameRecord> = {}): GameRecord {
  return {
    id, source: 'chesscom', pgn: PGN, playedAt: 1_000, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'black', playerName: 'me', opponentName: 'them', result: 'win',
    termination: 'resignation', plyCount: 40, ...o,
  } as GameRecord;
}
function analysed(sans: string[]): GameAnalysis {
  const moves = fens(sans).map((fenAfter, i) => ({ ply: i + 1, fenAfter }) as MoveRecord);
  // saved out of order on purpose: the walk goes by ply
  return { moves: [...moves].reverse(), summary: { winAtMove12: 55 } } as unknown as GameAnalysis;
}

describe('bookFamily', () => {
  it('keeps the name up to its first ":" or ",", and files Accepted and Declined under the gambit itself', () => {
    expect(bookFamily('Caro-Kann Defense: Advance Variation, Short Variation')).toBe('Caro-Kann Defense');
    expect(bookFamily('Vienna Gambit, with Max Lange Defense')).toBe('Vienna Gambit');
    expect(bookFamily('Ruy Lopez')).toBe('Ruy Lopez');
    expect(bookFamily("King's Gambit Accepted: Kieseritzky Gambit")).toBe("King's Gambit");
    expect(bookFamily("Queen's Gambit Declined: Exchange Variation")).toBe("Queen's Gambit");
    expect(bookFamily('Center Game Accepted')).toBe('Center Game');
  });
});

describe('openingOf: one name for a game on every page', () => {
  it("uses the book's spelling, not chess.com's, for an analysed game", () => {
    const g = game('oa1', { openingFamily: 'Caro Kann Defense' });
    expect(openingOf(g, analysed(['e4', 'c6', 'd4', 'd5', 'Nc3']), BOOK)).toBe('Caro-Kann Defense');
  });

  it('reads a game that is not analysed yet from its moves', () => {
    expect(openingOf(game('oa2', { openingFamily: 'Undefined' }), undefined, BOOK)).toBe('Caro-Kann Defense');
    // a game the app played has no chess.com name at all
    expect(openingOf(game('oa3', { source: 'app' } as Partial<GameRecord>), undefined, BOOK)).toBe('Caro-Kann Defense');
  });

  it("falls back on chess.com's name without the book, or when the book knows no move of the game", () => {
    expect(openingOf(game('oa4', { openingFamily: 'Caro Kann Defense' }), undefined, null)).toBe('Caro Kann Defense');
    const offBook = game('oa5', { openingFamily: 'Anderssen Opening', pgn: '1. a3 e5 *' });
    expect(openingOf(offBook, undefined, BOOK)).toBe('Anderssen Opening');
    // chess.com's "Undefined" is no name
    expect(openingOf(game('oa6', { openingFamily: 'Undefined', pgn: '1. a3 e5 *' }), undefined, BOOK)).toBeUndefined();
    expect(openingOf(game('oa7', { openingFamily: 'Undefined' }), undefined, null)).toBeUndefined();
    // a broken PGN is no crash
    expect(openingOf(game('oa8', { openingFamily: 'Caro Kann Defense', pgn: '1. e4 Kxe9 *' }), undefined, BOOK)).toBe('Caro Kann Defense');
  });
});

describe('openingsTable with the book', () => {
  it("files games under the book's name, as My games names them", () => {
    const games = [
      game('ot1', { openingFamily: 'Caro Kann Defense' }),
      game('ot2', { openingFamily: 'Undefined', result: 'loss' }),
      game('ot3', { openingFamily: 'Anderssen Opening', pgn: '1. a3 e5 *', result: 'draw' }),
    ];
    const analyses = { ot1: analysed(['e4', 'c6']) };
    const rows = openingsTable(games, analyses, 'blitz', BOOK);
    expect(rows.map((r) => [r.family, r.games])).toEqual([['Caro-Kann Defense', 2], ['Anderssen Opening', 1]]);
    expect(rows[0]).toMatchObject({ wins: 1, losses: 1, analysed: 1, winAtMove12: 55 });
    // without the book: chess.com's names, and its "Undefined" is "Unknown"
    expect(openingsTable(games, analyses, 'blitz').map((r) => r.family)).toEqual(['Anderssen Opening', 'Caro Kann Defense', 'Unknown']);
  });
});
