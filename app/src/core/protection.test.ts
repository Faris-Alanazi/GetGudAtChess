// Is "this piece has no protector" worked out correctly? Proved two ways:
// 1. against a second, independent calculation (plain board geometry, no chess library) on thousands of positions;
// 2. on the exact positions the player was asked and questioned.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { explainTap, loosePieces, protectionIsArguable, protectorsOf, tapCounts, type CheckDrill } from './checks';

// ---------- the independent calculation ----------

type Cell = string | null;

/** The board of a FEN as 8 rows, the eighth rank first. White pieces are capital letters. */
function grid(fen: string): Cell[][] {
  return fen.split(' ')[0].split('/').map((row) => {
    const out: Cell[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
      else out.push(ch);
    }
    return out;
  });
}

const isWhite = (p: string) => p === p.toUpperCase();
const nameOf = (r: number, c: number) => 'abcdefgh'[c] + String(8 - r);

/** Does a piece of the same colour attack the square of the piece on (r, c)? */
function hasProtector(g: Cell[][], r: number, c: number): boolean {
  const white = isWhite(g[r][c]!);
  const own = (rr: number, cc: number, kinds: string): boolean => {
    const p = rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? g[rr][cc] : null;
    return !!p && isWhite(p) === white && kinds.includes(p.toLowerCase());
  };
  // A pawn guards the two squares diagonally in front of it. White pawns move up the board (towards row 0).
  const pawnRow = white ? r + 1 : r - 1;
  if (own(pawnRow, c - 1, 'p') || own(pawnRow, c + 1, 'p')) return true;
  for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
    if (own(r + dr, c + dc, 'n')) return true;
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if ((dr || dc) && own(r + dr, c + dc, 'k')) return true;
    }
  }
  const lines: [number, number, string][] = [
    [1, 0, 'rq'], [-1, 0, 'rq'], [0, 1, 'rq'], [0, -1, 'rq'],
    [1, 1, 'bq'], [1, -1, 'bq'], [-1, 1, 'bq'], [-1, -1, 'bq'],
  ];
  for (const [dr, dc, kinds] of lines) {
    let rr = r + dr;
    let cc = c + dc;
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      if (g[rr][cc]) {
        if (own(rr, cc, kinds)) return true;
        break; // the first piece on the line blocks everything behind it
      }
      rr += dr;
      cc += dc;
    }
  }
  return false;
}

/** Every piece (not a pawn, not a king) with no protector, by geometry alone. */
function looseByGeometry(fen: string): string[] {
  const g = grid(fen);
  const out: string[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = g[r][c];
      if (!p || 'pk'.includes(p.toLowerCase())) continue;
      if (!hasProtector(g, r, c)) out.push(nameOf(r, c));
    }
  }
  return out.sort();
}

function randomSource(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('protection, checked against a second calculation', () => {
  it('agrees on every position of 150 random games', () => {
    const rnd = randomSource(20261121);
    let positions = 0;
    for (let game = 0; game < 150; game++) {
      const chess = new Chess();
      for (let ply = 0; ply < 90 && !chess.isGameOver(); ply++) {
        const moves = chess.moves();
        chess.move(moves[Math.floor(rnd() * moves.length)]);
        const fen = chess.fen();
        const ours = loosePieces(fen).map((p) => p.square).sort();
        expect(ours, fen).toEqual(looseByGeometry(fen));
        // and every piece we call protected really has a protector on the board
        const g = grid(fen);
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            if (!g[r][c]) continue;
            expect(protectorsOf(fen, nameOf(r, c)).length > 0, `${fen} ${nameOf(r, c)}`).toBe(hasProtector(g, r, c));
          }
        }
        positions++;
      }
    }
    expect(positions).toBeGreaterThan(8000);
  }, 60_000);
});

describe('the positions the player was asked', () => {
  // The player is Black here. They tapped the queen on d2 (right), the pawns on a2 and h2, and the knight on f5.
  const asked = '5rk1/p2p2p1/1p5p/4Nn2/2Q5/3B1P2/P1Pq3P/4RK2 b - - 6 24';
  const drill: CheckDrill = {
    id: 'loose_pieces:test:47', kind: 'loose_pieces', fen: asked, orientation: 'black',
    squares: ['d2'], explain: 'Nothing protects your queen on d2.', gameId: 'test', ply: 47,
  };

  it('only the queen on d2 is a loose piece', () => {
    expect(loosePieces(asked).map((p) => p.square)).toEqual(['d2']);
    expect(looseByGeometry(asked)).toEqual(['d2']);
  });

  it('knows who protects the pieces the player tapped', () => {
    expect(protectorsOf(asked, 'a2')).toEqual(['c4']); // the queen, along the diagonal
    expect(protectorsOf(asked, 'f5')).toEqual(['f8']); // the rook, down the file
    expect(protectorsOf(asked, 'h2')).toEqual([]);     // truly unprotected, but a pawn
    expect(protectorsOf(asked, 'd2')).toEqual([]);
  });

  it('does not let a pawn, a king or an empty square be an answer', () => {
    expect(tapCounts(drill, 'h2')).toBe('pawn');
    expect(tapCounts(drill, 'a2')).toBe('pawn');
    expect(tapCounts(drill, 'f1')).toBe('king');
    expect(tapCounts(drill, 'e4')).toBe('empty');
    expect(tapCounts(drill, 'f5')).toBe('yes');
    expect(tapCounts(drill, 'd2')).toBe('yes');
  });

  it('says why a wrong tap is wrong, and points at the protector', () => {
    expect(explainTap(drill, 'f5')).toEqual({ text: 'Your knight on f5 is protected by your rook on f8.', from: 'f8' });
    expect(explainTap(drill, 'e5')).toEqual({ text: 'Their knight on e5 is protected by their rook on e1.', from: 'e1' });
    expect(explainTap(drill, 'd2')).toEqual({ text: 'Nothing protects your queen on d2.' });
  });

  it('the other positions the player was asked have the answers the app gave', () => {
    const cases: [string, string[]][] = [
      ['4N1k1/p4ppp/4n3/6b1/6bP/3P4/PPPQ1Pq1/2K1R2R w - - 0 21', ['e8', 'g2']],
      ['r5k1/pbpp2pp/1p1n1q2/3PN3/8/2QB4/P1P2PPP/R5K1 b - - 0 17', ['c3']],
      ['5rk1/p1pp2pp/1p1n1q2/3bN3/8/2QB1P2/P1P3PP/4R1K1 b - - 1 19', ['c3', 'd5']],
      ['5rk1/pbpp2pp/1p1n1q2/3PN3/8/2QB1P2/P1P3PP/R5K1 b - - 0 18', ['c3']],
      ['5rk1/p1Qp2p1/1p1n1q1p/4N3/8/3B1P2/P1P4P/4R1K1 b - - 0 21', ['c7', 'e1']],
    ];
    for (const [fen, want] of cases) {
      expect(loosePieces(fen).map((p) => p.square).sort(), fen).toEqual(want);
      expect(looseByGeometry(fen), fen).toEqual(want);
    }
  });
});

describe('"Threat?" taps', () => {
  it('only the player\'s own pieces can be the answer, and never pawns', () => {
    // Black to move: the player is Black. White's bishop on b5 attacks the knight on c6.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const d: CheckDrill = {
      id: 'their_move:test:5', kind: 'their_move', fen, orientation: 'black', move: { uci: 'f1b5', san: 'Bb5' },
      squares: ['c6'], attacks: [{ target: 'c6', from: 'b5' }], explain: '', gameId: 'test', ply: 5,
    };
    expect(tapCounts(d, 'c6')).toBe('yes');
    expect(tapCounts(d, 'e5')).toBe('pawn');
    expect(tapCounts(d, 'b5')).toBe('theirs');
    expect(tapCounts(d, 'e8')).toBe('yes'); // the player's king can be attacked (a check)
    expect(explainTap(d, 'c6')).toEqual({ text: 'Their bishop on b5 now attacks your knight on c6.', from: 'b5' });
    expect(explainTap(d, 'a8').text).toBe('Their move does not attack your rook on a8.');
  });
});

describe('positions that could be argued are never asked', () => {
  it('a protector pinned to its king makes the position arguable', () => {
    // White's knight on d3 is guarded only by the bishop on e2, and that bishop is pinned by the rook on e8.
    expect(protectionIsArguable('4r1k1/8/8/8/8/3N4/4B3/4K3 w - - 0 1')).toBe(true);
    // The same without the pin: the rook is off the e-file.
    expect(protectionIsArguable('3r2k1/8/8/8/8/3N4/4B3/4K3 w - - 0 1')).toBe(false);
    expect(protectionIsArguable('5rk1/p2p2p1/1p5p/4Nn2/2Q5/3B1P2/P1Pq3P/4RK2 b - - 6 24')).toBe(false);
  });
});
