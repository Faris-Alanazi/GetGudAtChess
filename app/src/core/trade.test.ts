import { describe, expect, it } from 'vitest';
import { bestTake, captureGain, pinOf, tradeCheckerAvailable, winningTakes } from './trade';

// A player's game, after 5...Bg4 (the player is Black). The pawn on e5 looks protected by the knight on f3,
// but that knight is the only thing between the bishop on g4 and the queen on d1.
const PINNED_PROTECTOR = 'r2qkbnr/pp2pppp/2n5/2PpP3/6b1/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 6';
// A player's game, after 19.Bxf6 (the player is White). The pawn on e7 looks protected by the queen, but the
// rook on e1 also attacks e7 down the open e-file.
const ROOK_BEHIND = 'r2q1rk1/2p1pp2/p4Bp1/1p3bp1/8/PB6/1PP2PPP/R2QR1K1 b - - 0 19';

describe('trade checker', () => {
  it('runs on this chess.js', () => {
    expect(tradeCheckerAvailable()).toBe(true);
  });

  it('sees that a protector pinned to its queen cannot really take back (e5)', () => {
    const t = bestTake(PINNED_PROTECTOR, 'e5', 'b');
    expect(t).not.toBeNull();
    expect(t!.gain).toBe(1);
    expect(t!.line[0]).toMatchObject({ from: 'c6', to: 'e5', captured: 'p' });
    // if the knight on f3 takes back, the bishop takes the queen on d1
    const back = t!.replies.find((r) => r.move.from === 'f3');
    expect(back).toBeDefined();
    expect(back!.line.map((m) => `${m.from}${m.to}`)).toEqual(['c6e5', 'f3e5', 'g4d1', 'e1d1']);
    expect(back!.gain).toBeGreaterThanOrEqual(1);
  });

  it('counts a rook lined up behind the capture (e7)', () => {
    const t = bestTake(ROOK_BEHIND, 'e7', 'w');
    expect(t!.gain).toBe(1);
    const back = t!.replies.find((r) => r.move.from === 'd8');
    expect(back!.line.map((m) => `${m.from}${m.to}`)).toEqual(['f6e7', 'd8e7', 'e1e7']);
    expect(back!.gain).toBe(7);
  });

  it('a piece with no protector can be taken for free', () => {
    expect(bestTake(ROOK_BEHIND, 'g5', 'w')!.gain).toBe(1);
    expect(bestTake(ROOK_BEHIND, 'f6', 'b')!.gain).toBe(3);
  });

  it('a protected piece taken by a bigger piece is not won', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4';
    expect(bestTake(fen, 'e5', 'w')!.gain).toBe(-2);
  });

  it('a protector pinned to its king cannot take back at all', () => {
    const fen = 'r1bqk2r/ppp2ppp/2n5/1B2p3/8/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
    const t = bestTake(fen, 'e5', 'w');
    expect(t!.gain).toBe(1);
    expect(t!.replies.some((r) => r.move.from === 'c6')).toBe(false);
    expect(pinOf(fen, 'c6')).toEqual({ behind: 'e8', by: 'b5', king: true });
  });

  it('finds the pin of the knight on f3 to its queen', () => {
    expect(pinOf(PINNED_PROTECTOR, 'f3')).toEqual({ behind: 'd1', by: 'g4', king: false });
    // moving along the pin line keeps it closed
    expect(pinOf(PINNED_PROTECTOR, 'f3', 'e2')).toBeNull();
  });

  it('leaves out a loose piece elsewhere that has nothing to do with the trade', () => {
    // their pawn on h5 is free to take; the white queen on a4 hanging to the knight is a different question
    const fen = '6k1/8/1n6/7p/Q7/8/4B3/6K1 w - - 0 1';
    expect(bestTake(fen, 'h5', 'w')!.gain).toBe(1);
  });

  it('does not count saving a piece as winning the attacker', () => {
    // the pawn on b5 attacks the queen; it is protected, so taking it with the knight loses the knight
    const fen = '6k1/8/p7/1p6/Q7/2N5/8/6K1 w - - 0 1';
    expect(bestTake(fen, 'b5', 'w')!.gain).toBeLessThan(1);
  });

  it('takes en passant and promotes when taking', () => {
    expect(bestTake('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'd5', 'w')!.gain).toBe(1);
    expect(bestTake('r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'a8', 'w')!.gain).toBe(13);
  });

  it('counts the whole trade for a capture of the side to move', () => {
    expect(captureGain(PINNED_PROTECTOR.replace(' w ', ' b '), 'c6e5')).toBe(1);
    expect(winningTakes(ROOK_BEHIND).map((t) => t.uci)).toContain('e7f6');
  });
});
