import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import {
  attackedByMove, checkAnswer, forcingWins, isMoveSafe, loosePieces, makeCheckDrills, stoppedGuarding, unsafeReason, unsafeReasonWords, wasLooseBefore,
} from './checks';

describe('loosePieces', () => {
  it('finds undefended pieces on both sides, not kings or pawns', () => {
    // black knight d5 and white bishop c3 have no protector; white knight d2 is guarded by the king
    expect(loosePieces('4k3/8/8/3n4/8/2B5/3N4/4K3 w - - 0 1')).toEqual([
      { square: 'd5', color: 'black', role: 'knight' },
      { square: 'c3', color: 'white', role: 'bishop' },
    ]);
    // in the start position only the corner rooks have no protector
    expect(loosePieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').map((p) => p.square)).toEqual(['a8', 'h8', 'a1', 'h1']);
    expect(loosePieces('not a fen')).toEqual([]);
  });
});

describe('attackedByMove', () => {
  it('the moved piece attacks the queen', () => {
    expect(attackedByMove('4k3/8/8/8/3q4/8/8/4K1N1 w - - 0 1', 'g1f3')).toEqual(['d4']);
  });
  it('includes a line the move opened, and leaves out pawns', () => {
    // Nf5 hits the rook on e7 and the pawn on g7, and uncovers the rook on d1 against the queen on d8
    expect(attackedByMove('3q3k/4r1p1/8/8/3N4/8/8/3R3K w - - 0 1', 'd4f5')).toEqual(['d8', 'e7']);
  });
  it('a quiet move attacks nothing; an illegal move gives nothing', () => {
    expect(attackedByMove('4k3/8/8/8/8/8/8/4K1N1 w - - 0 1', 'g1f3')).toEqual([]);
    expect(attackedByMove('4k3/8/8/8/8/8/8/4K1N1 w - - 0 1', 'g1g3')).toEqual([]);
  });
});

describe('stoppedGuarding', () => {
  it('the bishop leaves and the knight loses its only protector', () => {
    expect(stoppedGuarding('7k/8/8/8/8/2N5/8/4B2K w - - 0 1', 'e1h4')).toEqual(['c3']);
  });
  it('a move that keeps the guard changes nothing', () => {
    expect(stoppedGuarding('7k/8/8/8/8/2N5/8/4B2K w - - 0 1', 'e1d2')).toEqual([]);
  });
});

describe('isMoveSafe', () => {
  it('a rook stepping next to a pawn is not safe', () => {
    expect(isMoveSafe('4k3/8/8/2p5/8/8/8/3RK3 w - - 0 1', 'd1d4')).toBe(false);
    expect(isMoveSafe('4k3/8/8/2p5/8/8/8/3RK3 w - - 0 1', 'd1d3')).toBe(true);
    expect(unsafeReason('4k3/8/8/2p5/8/8/8/3RK3 w - - 0 1', 'd1d4')).toBe(
      'After Rd4, they can take your rook on d4 with cxd4 and come out ahead.',
    );
  });
  it('leaving the back row open allows mate', () => {
    // the knight on c3 is the only piece that can block on the back row
    expect(isMoveSafe('r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1', 'c3e4')).toBe(false);
    expect(unsafeReason('r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1', 'c3e4')).toBe('After Ne4, they have checkmate with Ra1#.');
    expect(unsafeReasonWords('r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1', 'c3e4')).toBe(
      'After knight to e4, they have checkmate: rook to a1, checkmate.',
    );
    expect(unsafeReasonWords('4k3/8/8/2p5/8/8/8/3RK3 w - - 0 1', 'd1d4')).toBe(
      'After rook to d4, they can win your rook on d4: pawn takes on d4.',
    );
    expect(unsafeReasonWords('r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1', 'c3e2')).toBeNull();
    expect(isMoveSafe('r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1', 'c3e2')).toBe(true);
  });
  it('an even trade is safe', () => {
    expect(isMoveSafe('4k3/8/4p3/3n4/8/8/6B1/4K3 w - - 0 1', 'g2d5')).toBe(true);
  });
});

describe('forcingWins', () => {
  it('mates and winning captures', () => {
    expect(forcingWins('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).toEqual(['a1a8']);
    expect(forcingWins('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1')).toEqual(['e4d5']);
    expect(forcingWins('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual([]);
  });
});

// A short game as White with one hung piece: 4.Bxf7+?? gives a bishop for a pawn.
function fakeGame(): { games: GameRecord[]; analyses: Record<string, GameAnalysis> } {
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Bxf7+', 'Kxf7', 'Nc3', 'd6', 'd4', 'Bg4', 'O-O', 'Be7', 'h3', 'Bh5', 'Be3', 'Qd7'];
  const c = new Chess();
  const moves: MoveRecord[] = sans.map((san, i) => {
    const fenBefore = c.fen();
    const mv = c.move(san);
    const ply = i + 1;
    const loss = san === 'Bxf7+' ? 15 : 0;
    return {
      ply, moveNumber: Math.ceil(ply / 2), color: ply % 2 ? 'white' : 'black', isPlayer: ply % 2 === 1,
      san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), fenBefore, fenAfter: c.fen(),
      winBefore: 50, winAfter: 50 - loss, loss, accuracy: 100, label: 'best', whiteWinAfter: 50,
      phase: 'opening', clockState: 'unknown', decided: false, bestUci: mv.from + mv.to,
    } as MoveRecord;
  });
  const g = { id: 'g1', playerColor: 'white', playedAt: 1 } as GameRecord;
  const a = {
    id: 'g1', gameId: 'g1', moves,
    ledger: [{ ply: 7, cause: 'hung_piece' }],
  } as unknown as GameAnalysis;
  return { games: [g], analyses: { g1: a } };
}

describe('makeCheckDrills', () => {
  it('builds clear drills from the player\'s games, the same every time for one seed', () => {
    const { games, analyses } = fakeGame();
    const a = makeCheckDrills(games, analyses, 12, 7);
    const b = makeCheckDrills(games, analyses, 12, 7);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(12);
    expect(new Set(a.map((d) => d.kind)).size).toBeGreaterThanOrEqual(3);
    for (const d of a) {
      expect(d.explain.length).toBeGreaterThan(10);
      expect(d.orientation).toBe('white');
      if (d.kind === 'my_move_safe') expect(d.safe).toBe(isMoveSafe(d.fen, d.move!.uci));
      if (d.kind === 'loose_pieces') expect(d.squares).toEqual(loosePieces(d.fen).map((p) => p.square).sort());
      if (d.kind === 'their_move') expect(d.squares!.length).toBeGreaterThan(0);
    }
    // the hung bishop is the first unsafe example
    const unsafe = a.filter((d) => d.kind === 'my_move_safe' && d.safe === false);
    expect(unsafe.map((d) => d.move!.san)).toContain('Bxf7+');
  });
  it('no games, no drills', () => {
    expect(makeCheckDrills([], {}, 12, 1)).toEqual([]);
  });
});

describe('checkAnswer', () => {
  const base = { id: 'x', fen: '', orientation: 'white' as const, explain: '', gameId: 'g', ply: 1 };
  it('grades taps, yes/no and moves', () => {
    expect(checkAnswer({ ...base, kind: 'loose_pieces', squares: ['c3', 'd5'] }, { squares: ['d5', 'c3'] })).toBe(true);
    expect(checkAnswer({ ...base, kind: 'loose_pieces', squares: ['c3', 'd5'] }, { squares: ['d5'] })).toBe(false);
    expect(checkAnswer({ ...base, kind: 'my_move_safe', safe: false }, { safe: false })).toBe(true);
    expect(checkAnswer({ ...base, kind: 'forcing', moves: [] }, { move: null })).toBe(true);
    expect(checkAnswer({ ...base, kind: 'forcing', moves: ['e4d5'] }, { move: null })).toBe(false);
    expect(checkAnswer({ ...base, kind: 'forcing', moves: ['e4d5'] }, { move: 'e4d5' })).toBe(true);
  });
});

describe('wasLooseBefore', () => {
  it('the rook takes a bishop that was already unprotected', () => {
    expect(wasLooseBefore('2r1k3/8/8/8/8/2B5/P7/4K3 w - - 0 1', 'a2a3', 'c8c3')).toBe(true);
  });
  it('not when the player just moved the piece there, or when it had a protector', () => {
    expect(wasLooseBefore('2r1k3/8/8/8/8/8/P7/4KB2 w - - 0 1', 'f1d3', 'c8c3')).toBe(false);
    expect(wasLooseBefore('2r1k3/8/8/8/8/2B5/PP6/4K3 w - - 0 1', 'a2a3', 'c8c3')).toBe(false);
  });
});

describe('makeCheckDrills with a mix', () => {
  it('follows the requested number per check when positions allow', () => {
    const { games, analyses } = fakeGame();
    const d = makeCheckDrills(games, analyses, 4, 3, { their_move: 2, forcing: 0, my_move_safe: 2, loose_pieces: 0 });
    expect(d.map((x) => x.kind).sort()).toEqual(['my_move_safe', 'my_move_safe', 'their_move', 'their_move']);
  });
});
