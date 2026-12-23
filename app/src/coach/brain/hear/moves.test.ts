import { describe, expect, it } from 'vitest';
import { nullMoveFen, uciToSan } from '../../../core/board';
import { readMove, type MoveBoard } from './moves';

/** He is Black: his knight has just taken on d5, and White can take on f7 (the fried liver). */
const A: MoveBoard = { fen: 'r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6', me: 'black', last: 'd5' };
/** He is White: their pawn can take his knight on e5, and so can their knight. */
const E: MoveBoard = { fen: 'r2qkbnr/ppp2ppp/2np4/4N3/2B1P1b1/8/PPPP1PPP/RNBQK2R b KQkq - 0 5', me: 'white', last: 'e5' };
/** White to move with all sorts of moves: castling, a promotion, two rooks on one row. */
const F: MoveBoard = { fen: 'r3k2r/pP3ppp/8/3q4/3P4/2N5/PPP2PPP/R3K2R w KQkq - 0 1', me: 'white' };

const sans = (text: string, b: MoveBoard) => readMove(text, b).moves.map((u) => uciToSan(b.fen, u));
const one = (text: string, b: MoveBoard, san: string) => expect(sans(text, b), text).toEqual([san]);

describe('a move in his own words', () => {
  it('the way it is written, in any spelling', () => {
    for (const t of ['Nxf7', 'nxf7', 'Nf7', 'knight f7', 'Knight F7.', 'kn f7', 'g5f7', 'g5-f7', 'N x f7', 'N-f7']) one(t, A, 'Nxf7');
    for (const t of ['O-O', '0-0', 'castles', 'castle king side', 'castle short', 'he castles']) one(t, A, 'O-O');
    one('d3', A, 'd3');
    one('Bxd5', A, 'Bxd5');
    one('bxd5', A, 'Bxd5');
  });
  it('the way it is said, and the way speech-to-text spells it', () => {
    for (const t of ['knight takes f7', 'night takes F7', 'the knight takes on f seven', 'the horse takes the pawn on f7', 'the horse eats the pond on f7', 'he takes on f7 with the knight', 'his knight takes f7', 'knight from g5 to f7',
      'the knight on g5 goes to f7', 'the g5 knight takes f7', 'maybe knight takes f7?', 'could he take on f7 with the horse', 'can\'t he take on f7 with the knight?', 'I think knight takes f7', 'nine takes F7'.replace('nine', 'knight')]) one(t, A, 'Nxf7');
    for (const t of ['queen to h5', 'queen h5', 'the queen comes to h5', 'Queen H five', 'his queen goes to h5', 'quen h5']) one(t, A, 'Qh5');
    one('he takes my knight', A, 'Bxd5');
    one('he takes it', A, 'Bxd5');
    one('he just takes back', A, 'Bxd5');
    one('my knight is hanging', A, 'Bxd5');
    one('my knight gets taken', A, 'Bxd5');
    one('I lose my knight', A, 'Bxd5');
    one('the bishop takes my horse', A, 'Bxd5');
  });
  it('several fit: all of them, and never a guess', () => {
    expect(sans('he takes my knight', E)).toEqual(expect.arrayContaining(['dxe5', 'Nxe5']));
    expect(sans('he takes my knight', E)).toHaveLength(2);
    one('he takes my knight with the pawn', E, 'dxe5');
    one('he takes my knight, with the pawn', E, 'dxe5');
    one('the pawn takes the knight', E, 'dxe5');
    one('knight takes knight', E, 'Nxe5');
    one('dxe5', E, 'dxe5');
    one('d takes e5', E, 'dxe5');
    expect(sans('he takes a pawn', A)).toHaveLength(2);
    expect(sans('takes f7', A)).toEqual(['Nxf7']);
  });
  it('what follows is not mixed into it', () => {
    expect(sans('he takes my knight, then I take back with the queen', E)).toHaveLength(2);
    one('bishop takes my knight and then I take back with the queen', A, 'Bxd5');
  });
  it('by what it does', () => {
    one('checkmate on f7', { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', me: 'black', last: 'f6' }, 'Qxf7#');
    one('it is mate', { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', me: 'black', last: 'f6' }, 'Qxf7#');
    one('he forks my queen and my rook', A, 'Nxf7');
  });
  it('castling, promotion, rooks', () => {
    one('castle long', F, 'O-O-O');
    one('castle queenside', F, 'O-O-O');
    expect(sans('castle', F)).toHaveLength(2);
    expect(sans('take the rook and get a queen', F)).toEqual(['bxa8=Q+']);
    one('b8 queen', F, 'b8=Q+');
    one('knight takes queen', F, 'Nxd5');
    one('I take his queen', F, 'Nxd5');
    one('rook d1', F, 'Rd1');
    one('my castle goes to d1', F, 'Rd1');
  });
  it('a move that cannot be played there is no move', () => {
    expect(readMove('queen takes h8', A)).toMatchObject({ what: 'move', moves: [] });
    expect(readMove('bishop takes e5', A)).toMatchObject({ what: 'move', moves: [] });
    expect(readMove('my queen takes g5', A)).toMatchObject({ what: 'move', moves: [], other: true });
  });
  it('only the piece, or nothing of a move', () => {
    expect(readMove('the queen', A)).toMatchObject({ what: 'piece', piece: 'q' });
    expect(readMove('something with the knight?', A)).toMatchObject({ what: 'piece', piece: 'n' });
    for (const t of ['I have no idea', 'what a game', 'let me check that', 'hello', 'I need a minute', 'I see two moves here', 'he is better']) expect(readMove(t, A).what, t).toBe('none');
  });
  it('a no is a no', () => {
    expect(readMove('he can\'t take the knight', A).moves).toEqual([]);
    expect(readMove('not the queen', A).what).toBe('none');
    one('no, the knight takes f7', A, 'Nxf7');
    one('I don\'t know, knight takes f7?', A, 'Nxf7');
  });
  it('squares by their sound, when nothing else makes sense', () => {
    one('the queen goes to age five', A, 'Qh5');
    one('knight takes have seven', A, 'Nxf7');
  });
  it('a threat: "he attacks my knight" is taking it', () => {
    const before = nullMoveFen('r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 5')!;
    one('his pawn attacks my knight on c6', { fen: before, me: 'black', threats: true, last: 'd5' }, 'dxc6');
    one('my knight on c6 is attacked', { fen: before, me: 'black', threats: true, last: 'd5' }, 'dxc6');
  });
});
