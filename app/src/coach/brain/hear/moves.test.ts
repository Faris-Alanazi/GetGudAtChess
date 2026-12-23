import { describe, expect, it } from 'vitest';
import { nullMoveFen, uciToSan } from '../../../core/board';
import { cannotPlay, readMove, type MoveBoard } from './moves';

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
  it('a pawn by its file: the one that moves, or the one that is taken', () => {
    /** White can take on c4 with the bishop or the d pawn, and on f6 and h6 with the g pawn. He is Black. */
    const P: MoveBoard = { fen: '8/5B2/5p1p/4p1P1/1kppP2P/2bP1K2/5P2/8 w - - 0 38', me: 'black', last: 'c4', bothSides: true };
    for (const t of ['pawn takes my c pawn', 'the d pawn takes my c pawn', 'he takes my c pawn with the pawn', 'd takes c', 'he takes with the d pawn']) one(t, P, 'dxc4');
    for (const t of ['takes my f pawn', 'his g pawn eats the f-pawn', 'g takes f', 'he attacks my f pawn', 'he takes the pawn on the f file']) one(t, P, 'gxf6');
    for (const t of ['he takes my h pawn', 'I lose my h pawn']) one(t, P, 'gxh6');
    one('bishop takes my c pawn', P, 'Bxc4');
    expect(sans('he takes my c pawn', P)).toEqual(['Bxc4', 'dxc4']);
    expect(sans('the g pawn takes', P)).toEqual(['gxf6', 'gxh6']);
  });
  it('a rook by its file: where it stands, or where it goes', () => {
    const R: MoveBoard = { fen: 'r4rk1/ppp2ppp/2n5/3p4/3P4/2N5/PPP2PPP/R4RK1 w - - 0 12', me: 'white' };
    one('my rook on the f file goes to e1', R, 'Rfe1');
    one('the rook from the a file to e1', R, 'Rae1');
    expect(sans('put a rook on the e file', R)).toEqual(['Rae1', 'Rfe1']);
    expect(readMove('my rook is on the f file', R).what).toBe('piece');
    expect(readMove('open the f file', R).what).toBe('idea');
  });
  it('where it goes, told by its neighbour: that piece is only the place', () => {
    /** Black's king and bishop both reach f7; the bishop stands on e6. */
    const K: MoveBoard = { fen: '4k3/8/4b3/8/8/8/6P1/4K3 b - - 0 1', me: 'black' };
    one('king next to the bishop, f7', K, 'Kf7');
    one('the king goes to f7, right next to my bishop', K, 'Kf7');
    one('bishop to f7', K, 'Bf7');
    // which one of them moves: the one that stands there
    const P: MoveBoard = { fen: '4k3/8/8/8/8/8/P4P2/4K3 w - - 0 1', me: 'white' };
    one('the pawn next to my king one step', P, 'f3');
  });
  it('a check that was stopped is no move that gives one', () => {
    for (const t of ['I just blocked the check', 'I am out of check', 'I escaped from the check', 'my king is in check', 'I had to answer the check']) expect(readMove(t, F).moves, t).toEqual([]);
    expect(sans('check', F).length).toBeGreaterThan(0);
  });
  it('what he names and cannot play: the reason, and none for a piece that stands there', () => {
    const pinned: MoveBoard = { fen: '4k3/8/8/4q3/8/8/4N3/4K3 w - - 0 1', me: 'white' };
    expect(cannotPlay('what about knight to f4?', pinned)?.why).toBe('Your knight on e2 is pinned: it stands between your king and their queen on e5, so it can\'t go there.');
    expect(cannotPlay('king to d1', pinned)).toBeNull();
    expect(cannotPlay('the knight on e2 is strong', pinned)).toBeNull();
    expect(cannotPlay('who is better here?', pinned)).toBeNull();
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
  it('a word more makes it fewer moves', () => {
    /** The board from above: the g pawn takes on f6 and h6, the d pawn and the bishop on c4. */
    const P: MoveBoard = { fen: '8/5B2/5p1p/4p1P1/1kppP2P/2bP1K2/5P2/8 w - - 0 38', me: 'black', last: 'c4', bothSides: true };
    expect(sans('his pawn takes something, probably the one on g', P).sort()).toEqual(['gxf6', 'gxh6']);
    one('his pawn takes something, the one on d', P, 'dxc4');
    one('his pawn takes something, I think the one on h', P, 'gxh6');
    // what he did himself in the game is not their move
    for (const t of ['I was in time trouble and just pushed something', 'I just pushed the pawn', 'I played the pawn', 'I moved my king', 'I took the pawn and the bishop']) expect(readMove(t, P).moves, t).toEqual([]);
    one('I pushed my pawn and his pawn takes it', P, 'dxc4');
    one('ah ok he takes the one on f', P, 'gxf6');
  });
  it('the piece first, and then what it does', () => {
    /** Black to move: the h pawn and the queen can take the bishop on g5. */
    const H: MoveBoard = { fen: 'r1bqkbnr/ppp2pp1/2np3p/4p1B1/2B1P3/5N2/PPPP1PPP/RN1QK2R b KQkq - 0 5', me: 'black' };
    for (const t of ['hmm the h pawn then? take the bishop', 'the h pawn, take the bishop', 'the h pawn? it takes the bishop', 'the pawn. I take the bishop', 'the h pawn... takes on g5']) one(t, H, 'hxg5');
    for (const t of ['the queen? take the bishop', 'my queen, she takes the bishop']) one(t, H, 'Qxg5');
    // only the piece: which of its moves is not said
    expect(sans('the h pawn then?', H)).toEqual(expect.arrayContaining(['h5', 'hxg5']));
    // it cannot do that: no other piece does it for him
    expect(readMove('the rook then? take the bishop', H)).toMatchObject({ moves: [], what: 'move', piece: 'r', named: { piece: 'r', victim: 'b' } });
    // the piece named first is the one that is taken
    one('my knight, he takes it with the bishop', A, 'Bxd5');
    one('my knight, his bishop takes it', A, 'Bxd5');
    one('my knight, then he takes on f7', A, 'Nxf7');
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
