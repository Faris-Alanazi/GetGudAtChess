import { describe, expect, it } from 'vitest';
import type { Move } from 'chess.js';
import { load, playUci } from './board';
import { pieceList, quietWords } from './quietWords';

const YOU = { Your: 'Your', your: 'your', their: 'their' };
/** What is said when `played` stood on the board and `best` was better there. */
function words(fen: string, played: string, best: string, v = YOU, next: { played?: string; best?: string } = {}) {
  const move = (from: string, uci: string): Move => { const m = playUci(load(from)!, uci); if (!m) throw new Error(`not legal: ${uci}`); return m; };
  const his = move(fen, played), top = move(fen, best);
  return quietWords(his, top, v, { played: next.played ? move(his.after, next.played) : undefined, best: next.best ? move(top.after, next.best) : undefined });
}
// after 1.e4 c5 2.Nf3 Nc6 3.d4 cxd4: Black's knight is out, the other pieces are not
const OPEN = 'r1bqkbnr/pp1ppppp/2n5/8/3pP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 4';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('pieceList', () => {
  it('counts pieces of a kind', () => {
    expect(pieceList(['b', 'n', 'b'])).toBe('a knight and two bishops');
    expect(pieceList(['p', 'q', 'r', 'p'])).toBe('a queen, a rook and two pawns');
    expect(pieceList(['n'], 'your')).toBe('your knight');
  });
});

describe('what the better move does', () => {
  it('brings a piece out, and says what it hits', () => {
    expect(words(START, 'a2a3', 'g1f3').better).toBe('it brings a new knight out');
    expect(words(OPEN, 'c6a5', 'g8f6').better).toBe('it brings a new knight out and attacks their pawn on e4');
  });
  it('castles', () => {
    expect(words('r3k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'h2h3', 'e1g1').better).toBe('it takes your king out of the middle');
  });
  it('attacks something they could lose, but not what it attacked before', () => {
    expect(words('4k3/8/8/3r4/8/8/2P5/4K1N1 w - - 0 1', 'e1f1', 'c2c4').better).toBe('it attacks their rook on d5');
    // the rook on d1 could take the bishop on d5 already
    expect(words('4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', 'e1f1', 'd1d2').better).toBeNull();
    // so could the other rook
    expect(words('4k3/8/8/p6p/8/8/8/R3K2R w - - 0 1', 'a1a5', 'h1h5').better).toBeNull();
  });
  it('a pawn: into the middle, a way for the bishop, or just space', () => {
    expect(words(START, 'a2a3', 'e2e4').better).toBe('it puts a pawn in the middle');
    expect(words(START, 'a2a3', 'g2g3').better).toBe('it opens the way for your bishop on f1');
    expect(words('r1bqkb1r/pp1ppppp/2n2n2/2p5/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 4', 'a2a3', 'f3g1', YOU).better).toBeNull();
    expect(words(START, 'a2a3', 'c2c4').better).toBe('it takes space');
    // a pawn at the edge takes no space worth a word, and in an endgame nobody speaks of space
    expect(words(START, 'a2a3', 'h2h4').better).toBeNull();
    expect(words('4k3/2p5/8/8/8/8/2P5/4K3 w - - 0 1', 'e1f1', 'c2c4').better).toBeNull();
  });
  it('pins a piece, and says what stands behind it', () => {
    expect(words('r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2NP4/PPP2PPP/R1BQKBNR w KQkq - 0 4', 'a2a3', 'c1g5').better).toBe('it brings a new bishop out and pins their knight on f6 to the queen');
    expect(words('4k3/8/8/2n5/8/8/8/2B1K3 w - - 0 1', 'e1f1', 'c1e3').better).toBe('it brings a new bishop out and attacks their knight on c5');
    expect(words('4k3/3n4/2p5/8/8/8/8/4KB2 w - - 0 1', 'e1d1', 'f1h3').better).not.toContain('pins');
    // the pawn on f7 stands behind the knight: that is no pin anyone would speak of
    expect(words('r2qkb1r/ppp2ppp/2bp1n2/8/2BPPp2/2N2Q2/PPP3PP/R1B2RK1 w kq - 3 10', 'a2a3', 'f3f4').better).toBeNull();
  });
  it('an endgame: the passed pawn and the king', () => {
    expect(words('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1', 'e1f1', 'd5d6').better).toBe('it pushes your passed pawn');
    // before the endgame a passed pawn counts once it is far up the board, and one taken in passing is gone
    const wide = 'r1bq1rk1/pp1pnppp/8/4P3/3Np3/8/PP1Q1PPP/R3KB1R b KQ - 1 12';
    expect(words(wide, 'a7a6', 'd7d5').better).toBe('it puts a pawn in the middle');
    expect(words(wide, 'a7a6', 'd7d5', YOU, { best: 'e5d6' }).better).toBeNull();
    // a pawn of theirs on the next file still stops it
    expect(words('4k3/2p5/8/3P4/8/8/8/4K3 w - - 0 1', 'e1f1', 'd5d6').better).toBe('it attacks their pawn on c7');
    expect(words('4k3/5p2/8/8/8/8/5P2/6K1 w - - 0 1', 'g1h2', 'g1f1').better).toBe('it brings your king closer to the middle');
    // with the queens still on, the king belongs behind its pawns
    expect(words('3qk3/5p2/8/8/8/8/5P2/3Q2K1 w - - 0 1', 'g1h2', 'g1f1').better).toBeNull();
  });
  it('a rook on a file without pawns, a knight nobody can chase, a way out for the king', () => {
    expect(words('r5k1/p4ppp/8/8/8/8/P4PPP/R5K1 w - - 0 1', 'h2h3', 'a1d1').better).toBe('it puts your rook on the d-file, where no pawn is in its way');
    expect(words('r5k1/p4p1p/4p1p1/8/4P3/2N5/P4PPP/R5K1 w - - 0 1', 'a2a3', 'c3d5').better).toBeNull();
    expect(words('r1q3k1/p5pp/8/8/4P3/2N5/P4PPP/R1Q3K1 w - - 0 1', 'a2a3', 'c3d5').better).toBe('it puts your knight on d5, where no pawn of theirs can chase it away');
    expect(words('r1q3k1/p4ppp/8/8/8/8/P4PPP/2RQ2K1 w - - 0 1', 'c1a1', 'h2h3').better).toBe('it gives your king a way out');
  });
  it('a way out is for a king behind its pawns, by one small step', () => {
    expect(words('r1bqk2r/2ppn1bp/p1n2p2/1p4p1/4P3/1BN2NB1/PP3PPP/R2Q1RK1 b kq - 1 12', 'a6a5', 'd7d6').better).toBeNull();
    expect(words('1k1r2nr/pppn1ppp/3b4/8/2PPP3/4B3/PP4PP/RN2KB1R b KQ - 0 11', 'a7a6', 'c7c5').better).not.toContain('way out');
  });
  it('a check is worth a word when there is nothing more to say', () => {
    expect(words('4k3/8/8/8/8/8/3P4/R3K3 w - - 0 1', 'e1f1', 'a1a8').better).toBe('it gives check');
  });
  it('a pawn that is taken at once takes no space', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2';
    expect(words(fen, 'a2a3', 'c2c4', YOU, { best: 'd5c4' }).better).toBeNull();
    expect(words(fen, 'a2a3', 'c2c4').better).toBe('it takes space');
  });
  it('trades, and says so when there is more to it', () => {
    const even = '3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', ahead = '3qk3/8/8/8/8/8/8/R2QK3 w - - 0 1';
    expect(words(even, 'd1c1', 'd1d8', YOU, { best: 'e8d8' }).better).toBe('it trades queens');
    expect(words(ahead, 'd1c1', 'd1d8', YOU, { best: 'e8d8' }).better).toBe('it trades queens while you are ahead');
    expect(words('4k3/3p4/2n5/1B6/8/8/8/4K3 w - - 0 1', 'e1f1', 'b5c6', YOU, { best: 'd7c6' }).better).toBe('it trades your bishop for their knight');
    // not taken back: no trade
    expect(words(even, 'd1c1', 'd1d8').better).toBe('it gives check');
  });
  it('gives no reason that holds for the played move too', () => {
    // both bring a bishop out; only one of them goes for the pawn on f7
    expect(words('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 2 3', 'f1b5', 'f1c4').better).toBe('it attacks their pawn on f7');
    expect(words(START, 'b1c3', 'g1f3').better).toBeNull();
    expect(words(START, 'd2d4', 'e2e4').better).toBeNull();
  });
  it('gives the piece with the fewest squares more', () => {
    expect(words('3r3k/6p1/1p3p1p/p4P1P/2P2K2/q2BR3/3Q2P1/8 w - - 0 34', 'g2g4', 'd3e4').better).toBe('it gives your least active piece, the bishop, more room');
  });
  it('says nothing when the board shows nothing worth a word', () => {
    expect(words('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e3', 'e1f2').better).toBeNull();
  });
});

describe('what it does about their best answer', () => {
  // 1.f4 d5 2.Bd3 is on the board: Black can put a pawn on e5, or let White put one there
  const RACE = 'rnbqkbnr/pp2pppp/2p5/3p4/4PP2/3B4/PPPP2PP/RNBQK1NR b KQkq - 1 3';
  it('says more than a pawn it attacks, or than a pawn in the middle', () => {
    expect(words(RACE, 'g8f6', 'e7e5').better).toBe('it attacks their pawn on f4');
    expect(words(RACE, 'g8f6', 'e7e5', YOU, { played: 'e4e5' }).better).toBe('it takes the square e5 before their pawn gets there');
  });
  it('a piece it goes for, or a new piece, says enough', () => {
    const open = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(words(open, 'h7h6', 'a7a6', YOU, { played: 'f1b5' }).better).toBe('after it, bishop to b5 lets you take the bishop there');
    expect(words(open, 'h7h6', 'g8f6', YOU, { played: 'd2d4' }).better).toBe('it brings a new knight out and attacks their pawn on e4');
  });
});

describe('what the played move did', () => {
  it('moved a piece that was out already', () => {
    expect(words(OPEN, 'c6a5', 'g8f6').played).toBe('Your knight was out already, while a knight and two bishops are still at home.');
    // a knight that a pawn attacks has to go: moving it again is no mistake of its own
    expect(words('r1bqkbnr/pppp1ppp/2n5/3P4/4p3/8/PPP2PPP/RNBQKBNR b KQkq - 0 4', 'c6b8', 'c6e5').played).toBeNull();
  });
  it('went to the edge with a knight', () => {
    expect(words(START, 'g1h3', 'g1f3').played).toBe('At the edge a knight reaches only four squares, in the middle eight.');
    expect(words('4k1n1/8/8/8/8/8/8/N3K3 b - - 0 1', 'g8h6', 'g8f6').played).toBe('At the edge a knight reaches only four squares, in the middle eight.');
  });
  it('brought the queen out first', () => {
    expect(words('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1f3', 'g1f3').played).toBe('Your queen came out early: two knights and two bishops are still at home.');
  });
  it('traded while behind', () => {
    expect(words('r2qk3/8/8/8/8/8/7P/3QK3 w - - 0 1', 'd1d8', 'd1e2', YOU, { played: 'a8d8' }).played).toBe('Your move traded queens while you were behind.');
    expect(words('3qk3/8/8/8/8/8/7P/3QK3 w - - 0 1', 'd1d8', 'd1e2', YOU, { played: 'e8d8' }).played).toBeNull();
  });
  it('moved a pawn that stood in front of the king', () => {
    expect(words('r2q1rk1/ppp2ppp/8/8/8/8/PPP2PPP/R2Q1RK1 w - - 0 1', 'g2g4', 'a1b1').played).toBe('That pawn stood in front of your king.');
    // without queens that matters little
    expect(words('r4rk1/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 1', 'g2g4', 'a1b1').played).toBeNull();
  });
  it('lost the right to castle', () => {
    expect(words('r3k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'e1e2', 'e1g1').played).toBe("Your king moved, so it can't castle any more.");
    expect(words('r3k3/8/8/8/8/8/5PPP/R3K2R w KQ - 0 1', 'h1g1', 'e1g1').played).toBe("After this rook move your king can't castle on that side any more.");
  });
  it('brought nothing new out while most pieces wait', () => {
    expect(words(START, 'a2a3', 'g1f3').played).toBe('Your move brought no new piece out: two knights and two bishops are still at home.');
  });
  it('says nothing about something the better move does as well', () => {
    // both move a knight that is out already, both bring the queen out, both give up castling
    expect(words(OPEN, 'c6a5', 'c6e5').played).not.toContain('was out already');
    expect(words('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1f3', 'd1e2').played).toBeNull();
    expect(words('r3k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'e1e2', 'e1f1').played).toBeNull();
  });
  it('takes, gives check or castles: nothing to say against it', () => {
    expect(words('r3k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'e1g1', 'h2h4').played).toBeNull();
    expect(words('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'f3e5', 'f1b5').played).toBeNull();
  });
  it('speaks for the other side too', () => {
    expect(words(OPEN, 'c6a5', 'g8f6', { Your: 'Their', your: 'their', their: 'your' })).toEqual({
      better: 'it brings a new knight out and attacks your pawn on e4', played: 'Their knight was out already, while a knight and two bishops are still at home.',
    });
  });
});
