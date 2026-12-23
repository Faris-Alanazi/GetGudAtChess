import { describe, expect, it } from 'vitest';
import type { EngineLine, GameAnalysis, GameRecord, LedgerEvent, MoveRecord, SpotId } from '../contracts/types';
import { alike, candidatesOf, glance, judgeNotSafe, judgeSafe, ofGames, partnersFor, pointOf, SAFE, tempting, type Candidate } from './safe';
import type { SafeRound } from './types';

const line = (uci: string, win: number, pv: string[] = [uci]): EngineLine => ({ uci, win, pv, multipv: 1, depth: 20 }) as unknown as EngineLine;

// White can move the knight to g5, where nothing protects it; Black's queen and h-pawn look at it.
const BEFORE = 'r1bqkbnr/pppp1pp1/2n4p/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';

describe('what a move looks like at a glance', () => {
  it('a knight put where a pawn can take it', () => {
    const g = glance(BEFORE, 'f3g5')!;
    expect(g).toMatchObject({ piece: 'n', takes: 0, check: false, attacked: true, byLess: true, guarded: false });
  });
  it('taking a protected pawn', () => {
    expect(glance(BEFORE, 'f3e5')!).toMatchObject({ piece: 'n', takes: 1, attacked: true, byLess: false, guarded: false });
    expect(glance(BEFORE, 'c4f7')!).toMatchObject({ piece: 'b', takes: 1, check: true, attacked: true });
  });
  it('a piece left open elsewhere counts', () => {
    // the pawn d4 attacks the knight e3; White plays a pawn move on the other side
    expect(glance('4k3/8/8/8/3p4/4N3/P7/4K3 w - - 0 1', 'a2a3')!).toMatchObject({ attacked: false, loose: 1, hanging: 1 });
  });
  it('an illegal move, or one that ends the game, has none', () => {
    expect(glance(BEFORE, 'f3f8')).toBeNull();
    expect(glance('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'e1e8')).toBeNull();
  });
});

describe('the point of the line', () => {
  it('ends where the piece is lost, with what he gets back', () => {
    // Ng5, h6xg5, and a quiet move: the knight is gone
    expect(pointOf(BEFORE, 'f3g5', ['h6g5', 'd2d4', 'e5d4'], 'loses')).toEqual(['h6g5']);
  });
  it('a trade that goes on is shown to its end', () => {
    // Bxf7+ Kxf7 Nxe5+ Nxe5 : a bishop and a knight for two pawns
    expect(pointOf(BEFORE, 'c4f7', ['e8f7', 'f3e5', 'c6e5', 'd2d4'], 'loses')).toEqual(['e8f7', 'f3e5', 'c6e5']);
  });
  it('checkmate is a point', () => {
    const fen = '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1';
    expect(pointOf(fen, 'b1b7', ['a2a1', 'b7b1', 'a1b1'], 'loses')).toEqual(['a2a1', 'b7b1', 'a1b1']);
  });
  it('a trade later on does not undo it: between its two takes the count says nothing', () => {
    // the knight falls at once; seven quiet moves later the queens go
    const fen = '3q1rk1/6pp/5p2/3p4/4N3/8/6PP/3Q2K1 w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['d5e4', 'h3h4', 'h7h6', 'h4h5', 'g8h7', 'g1h1', 'h7g8', 'd1d8', 'f8d8', 'h1g1'], 'loses')).toEqual(['d5e4']);
  });
  it('shows the whole loss, not only its first pawn', () => {
    const fen = '6k1/5ppp/1q6/8/8/8/PP4PP/RN5K w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['b6b2', 'h3h4', 'b2a1', 'h1h2', 'g7g6', 'g2g3'], 'loses')).toEqual(['b6b2', 'h3h4', 'b2a1']);
  });
  it('a piece is point enough: the line is not drawn out by what falls after it', () => {
    // the knight goes at once; two moves later a rook goes too
    const fen = '6k1/5ppp/8/3p4/4N3/8/1b4PP/R6K w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['d5e4', 'h1h2', 'b2a1', 'g2g3', 'g7g6', 'h2g2'], 'loses')).toEqual(['d5e4']);
  });
  it('but is not made longer for one more pawn', () => {
    const fen = '6k1/5ppp/4b3/3p4/4N3/8/P5PP/6K1 w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['d5e4', 'g1f1', 'e6a2', 'f1e1'], 'loses')).toEqual(['d5e4']);
  });
  it('goes on until what he gets back is on the board too', () => {
    // a rook goes, and three moves later he takes a knight: "he loses a rook" would be too much
    const fen = '4n2k/6pp/8/8/8/8/1b4PP/R3R1K1 w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['b2a1', 'g1h1', 'h7h6', 'e1e8', 'h8h7', 'h1h2'], 'loses')).toEqual(['b2a1', 'g1h1', 'h7h6', 'e1e8']);
  });
  it('something he wins back much later does not hide a clear loss: by then the line is only a guess', () => {
    // the rook goes at once; the knight he takes comes eight moves later
    const fen = '4n2k/6pp/8/8/8/8/1b4PP/R3R1K1 w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['b2a1', 'g1h1', 'h7h6', 'h1h2', 'h8g8', 'h2h1', 'g8h8', 'e1e8', 'h8h7', 'h1h2'], 'loses')).toEqual(['b2a1']);
  });
  it('but when he gets everything back in the end, nothing was lost', () => {
    const fen = '4r2k/6pp/8/8/8/8/1b4PP/R3R1K1 w - - 0 1';
    expect(pointOf(fen, 'h2h3', ['b2a1', 'g1h1', 'h7h6', 'h1h2', 'h8h7', 'e1e8', 'h7g6', 'h2h1'], 'loses')).toBeNull();
  });
  it('a queen lost at once is a point, also when the mate comes only later', () => {
    const fen = '4r1k1/5ppp/8/5b2/8/3Q4/P5PP/7K w - - 0 1';
    expect(pointOf(fen, 'a2a3', ['f5d3', 'a3a4', 'h7h6', 'a4a5', 'g8h7', 'h1g1', 'h7g8', 'g1h1', 'e8e1'], 'loses')).toEqual(['f5d3']);
  });
  it('nothing lost within six moves: no point to show', () => {
    expect(pointOf(BEFORE, 'd2d3', ['g8f6', 'b1c3', 'd7d6'], 'loses')).toBeNull();
  });
  it('for a safe move: until everything is even again', () => {
    // exd5 exd5 Bxd5: a pawn for a pawn, and one more
    const fen = '4k3/8/4p3/3p4/4P3/5B2/8/4K3 w - - 0 1';
    expect(pointOf(fen, 'e4d5', ['e6d5', 'f3d5', 'e8d7'], 'holds')).toEqual(['e6d5', 'f3d5']);
  });
  it('for a safe move too, a later trade changes nothing', () => {
    // exd5 exd5, and later the queens are traded
    const fen = '4k3/8/4p3/3p3q/4P3/5B2/8/3QK3 w - - 0 1';
    expect(pointOf(fen, 'e4d5', ['e6d5', 'f3g2', 'h5d1', 'e1d1', 'e8e7'], 'holds')).toEqual(['e6d5']);
  });
  it('a safe move that stays a piece behind is not shown: the answer could not be seen', () => {
    expect(pointOf(BEFORE, 'f3g5', ['h6g5', 'd2d4', 'e5d4'], 'holds')).toBeNull();
  });
});

const cand = (p: Partial<Candidate> = {}): Candidate => {
  const fen = p.fen ?? BEFORE;
  const uci = p.uci ?? 'f3g5';
  return { gameId: 'g', ply: 9, fen, uci, san: 'Ng5', cost: 30, spot: 'safe.into_take', moveNumber: 5, winBefore: 55, playedAt: 1, glance: glance(fen, uci)!, ...p };
};

it('a round is only asked while its game is there', () => {
  const rounds = [{ id: '1', gameId: 'a' }, { id: '2', gameId: 'gone' }] as SafeRound[];
  expect(ofGames(rounds, [{ id: 'a' }, { id: 'b' }]).map((r) => r.id)).toEqual(['1']);
});

describe('not safe', () => {
  const replies = [line('h6g5', 80, ['h6g5', 'd2d4', 'e5d4']), line('d8g5', 77, ['d8g5']), line('g8f6', 58), line('d7d6', 50)];
  /** The best move before it, which wins nothing. */
  const quiet = line('d2d3', 55, ['d2d3', 'g8f6']);
  it('certain: the round holds every reply that punishes it, and the line that shows why', () => {
    const r = judgeNotSafe(cand(), { before: quiet, best: replies[0], replies, asked: 4 });
    expect(r).toEqual({
      id: 'safe:g:9', gameId: 'g', ply: 9, fen: BEFORE, uci: 'f3g5', san: 'Ng5', safe: false, mine: true,
      replies: ['h6g5', 'd8g5'], line: ['h6g5'], cost: 35, spot: 'safe.into_take',
    });
  });
  it('a reply counts as "that works too" when it still costs ten points and half as much as the best one', () => {
    const r = judgeNotSafe(cand(), { before: quiet, best: replies[0], replies: [replies[0], line('d8g5', 70), line('g8f6', 58), line('d7d6', 54)], asked: 4 });
    // 35, 25, 13 and 9 points
    expect(r).toMatchObject({ replies: ['h6g5'], also: ['d8g5'] });
  });
  it.each([
    ['it costs less than 15 points after all', { before: line('d2d3', 30), best: line('h6g5', 80, ['h6g5', 'd2d4', 'e5d4']), replies, asked: 4 }],
    ['the two looks do not agree', { before: quiet, best: line('h6g5', 90, ['h6g5', 'd2d4', 'e5d4']), replies, asked: 4 }],
    ['more replies punish it than the engine listed', { before: quiet, best: replies[0], replies: replies.slice(0, 2), asked: 2 }],
    ['nothing to see within six moves', { before: quiet, best: line('g8f6', 80, ['g8f6', 'd2d4', 'd7d6']), replies: [line('g8f6', 80), line('d7d6', 50)], asked: 2 }],
  ])('not used: %s', (_why, looks) => {
    expect(typeof judgeNotSafe(cand(), looks)).toBe('string');
  });
});

describe('a chance he missed is no move that was not safe', () => {
  // Black's knight on e4 stands free. The queen checks on f3 instead of taking it, and it gets away to f6; then a pawn falls.
  const fen = '8/ppp2k1p/3b2p1/8/4n3/2N5/PPP2PPP/1K1Q4 w - - 0 1';
  const c = cand({ fen, uci: 'd1f3', san: 'Qf3+', spot: 'safe.later' });
  const away = ['e4f6', 'b1c1', 'd6h2', 'c1b1', 'h2d6', 'b1c1', 'f7g7', 'c1b1'];
  const looks = (before: EngineLine, after: number, pv = away) => ({ before, best: line(pv[0], after, pv), replies: [line(pv[0], after, pv), line('f7g7', 20)], asked: 3 });
  const takes = (win: number) => line('c3e4', win, ['c3e4', 'f7g7', 'd1d4', 'g7h6']);
  const waits = (win: number) => line('a2a3', win, ['a2a3', 'e4f6', 'd1d3', 'f7g7']);

  it('the best move won more than his move lost: not used, whatever it cost', () => {
    expect(judgeNotSafe(c, looks(takes(55), 85))).toBe('he missed more than he lost');
    expect(judgeNotSafe(c, looks(takes(55), 62))).toBe('he missed more than he lost');
  });
  it('a pawn is the whole loss of a move that cost a little', () => {
    expect(judgeNotSafe(c, looks(waits(55), 65))).toMatchObject({ safe: false, line: away.slice(0, 3), cost: 20 });
  });
  it('a pawn that falls only after five moves is too late to see', () => {
    const late = ['e4f6', 'b1c1', 'f7g7', 'c1b1', 'd6h2', 'b1c1', 'h2d6', 'c1b1'];
    expect(judgeNotSafe(c, looks(waits(55), 65, late))).toBe('only a pawn falls, and late');
  });
  it('but it does not explain a move that cost 30 or more', () => {
    expect(judgeNotSafe(c, looks(waits(55), 75))).toBe('what he loses does not explain what it costs');
  });
  it('a mate he missed is a missed chance too', () => {
    const mate = { ...takes(99), mate: 3 } as EngineLine;
    expect(judgeNotSafe(c, looks(mate, 30))).toBe('he missed more than he lost');
  });
  it('losing a piece while he could have won two pawns stays a round: the loss is real and stands on the board', () => {
    // the knight is taken at once, and he takes nothing back
    expect(judgeNotSafe(cand(), { before: line('c4f7', 60, ['c4f7', 'e8e7', 'f7b3', 'e7e8', 'f3e5', 'g8f6']), best: line('h6g5', 80, ['h6g5', 'd2d4', 'e5d4']), replies: [line('h6g5', 80), line('d7d6', 40)], asked: 2 }))
      .toMatchObject({ safe: false, line: ['h6g5'] });
  });
  it('checkmate explains any cost', () => {
    const f = '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1';
    const pv = ['a2a1', 'b7b1', 'a1b1'];
    expect(judgeNotSafe(cand({ fen: f, uci: 'b1b7', san: 'Rb7' }), { before: line('h2h3', 50, ['h2h3']), best: line('a2a1', 100, pv), replies: [line('a2a1', 100, pv), line('g7g6', 40)], asked: 2 }))
      .toMatchObject({ safe: false, line: pv });
  });
});

describe('the loss that is shown fits what the move costs', () => {
  // the queen goes to g5, where a pawn takes her
  const c = cand({ fen: '4k3/6p1/7p/8/8/8/P2Q3P/4K3 w - - 0 1', uci: 'd2g5', san: 'Qg5' });
  const pv = ['h6g5', 'h2h3', 'e8e7', 'h3h4', 'g5h4', 'a2a3', 'e7e6'];
  const looks = (after: number) => ({ before: line('d2d3', 58, ['d2d3', 'e8e7']), best: line('h6g5', after, pv), replies: [line('h6g5', after, pv), line('e8e7', 30)], asked: 3 });

  it('a queen gone for 16 points: he gets something for her that the line does not show, so it is not used', () => {
    expect(judgeNotSafe(c, looks(58))).toBe('he gets something for what he loses');
  });
  it('a queen gone for 45 points is the reason', () => {
    expect(judgeNotSafe(c, looks(87))).toMatchObject({ safe: false, line: ['h6g5'], cost: 45 });
  });
  it('a knight gone for 15 points is close enough', () => {
    const knight = line('h6g5', 60, ['h6g5', 'd2d4', 'e5d4']);
    expect(judgeNotSafe(cand(), { before: line('d2d3', 55, ['d2d3', 'g8f6']), best: knight, replies: [knight, line('d7d6', 40)], asked: 3 })).toMatchObject({ safe: false, line: ['h6g5'], cost: 15 });
  });
});

describe('the line leaves no "but I take back" open', () => {
  // the bishop takes the knight on f3. Taking back there would cost the other bishop, on f4
  const pv = ['g4f3', 'f4d2', 'f3b7', 'd2c3', 'h5f4'];
  const looks = { before: line('f3e5', 50), best: line('g4f3', 85, pv), replies: [line('g4f3', 85, pv), line('e8e7', 20)], asked: 3 };
  it('not safe: he could take back, and the line does not show why he should not', () => {
    const fen = '4k3/8/8/7n/5Bb1/5N2/4B2P/4K3 w - - 0 1';
    expect(judgeNotSafe(cand({ fen, uci: 'h2h3', san: 'h3' }), looks)).toBe('he could take back, and the line does not say why not');
  });
  it('not safe: nor in the middle of the line', () => {
    // the rook takes the pawn on b2, he does not take back there, and then his own rook goes
    const fen = '1r4k1/5ppp/8/8/8/7P/RP3PP1/2B3K1 w - - 0 1';
    const on = ['b8b2', 'g1g2', 'b2a2', 'g2f3', 'h7h6', 'f3e2'];
    expect(pointOf(fen, 'g2g3', on, 'loses')).toEqual(['b8b2', 'g1g2', 'b2a2']);
    expect(judgeNotSafe(cand({ fen, uci: 'g2g3', san: 'g3' }), { before: line('a2a1', 50), best: line('b8b2', 90, on), replies: [line('b8b2', 90, on), line('h7h6', 20)], asked: 3 }))
      .toBe('he could take back, and the line does not say why not');
  });
  it('not safe: with nothing to take back with, the take is the point', () => {
    const fen = '4k3/8/8/7n/5Bb1/5N2/7P/4K3 w - - 0 1';
    expect(judgeNotSafe(cand({ fen, uci: 'h2h3', san: 'h3' }), looks)).toMatchObject({ safe: false, line: ['g4f3'] });
  });
  it('safe: they could take once more where the line ends', () => {
    // exd5 exd5 Bxd5, and a rook on d8 looks at d5
    const fen = '3rk3/8/4p3/3p4/4P3/5B2/8/4K3 w - - 0 1';
    const tried = line('e6d5', 38, ['e6d5', 'f3d5', 'e8e7']);
    expect(judgeSafe(cand({ fen, uci: 'e4d5', san: 'exd5', cost: 0.5 }), { before: 60, best: line('e8e7', 41), tried }, 'safe.into_take'))
      .toBe('they could take once more, and the line does not say why not');
  });
});

describe('safe', () => {
  const fen = '4k3/8/4p3/3p4/4P3/5B2/8/4K3 w - - 0 1';
  const c = cand({ fen, uci: 'e4d5', san: 'exd5', cost: 0.5, ply: 21, spot: undefined });
  it('certain: the line is their most tempting try and how it ends', () => {
    const r = judgeSafe(c, { before: 60, best: line('e8e7', 41), tried: line('e6d5', 38, ['e6d5', 'f3d5', 'e8d7']) }, 'safe.into_take');
    expect(r).toEqual({ id: 'safe:g:21', gameId: 'g', ply: 21, fen, uci: 'e4d5', san: 'exd5', safe: true, mine: true, replies: [], line: ['e6d5', 'f3d5'], cost: 1, spot: 'safe.into_take' });
  });
  it.each([
    ['it loses three points or more', { before: 63, best: line('e8e7', 41), tried: line('e6d5', 38, ['e6d5', 'f3d5']) }],
    ['the try does better than the best reply: the looks do not agree', { before: 60, best: line('e8e7', 41), tried: line('e6d5', 48, ['e6d5', 'f3d5']) }],
  ])('not used: %s', (_why, looks) => {
    expect(typeof judgeSafe(c, looks, 'safe.into_take')).toBe('string');
  });
  it('not used: the engine is happy with a piece given up, but he could not see why', () => {
    const looks = { before: 55, best: line('h6g5', 46, ['h6g5', 'd2d4', 'e5d4']), tried: line('h6g5', 46, ['h6g5', 'd2d4', 'e5d4']) };
    expect(typeof judgeSafe(cand({ cost: 0.5 }), looks, 'safe.into_take')).toBe('string');
  });
  it('their most tempting try: the biggest piece they can take, with their smallest', () => {
    expect(tempting(BEFORE, 'f3g5')).toBe('h6g5');
    expect(tempting(fen, 'e4d5')).toBe('e6d5');
    expect(tempting('4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'a2a3')).toBeNull();
  });
});

// ----- his games -----
const rec = (ply: number, uci: string, p: Partial<MoveRecord> = {}): MoveRecord => ({
  ply, moveNumber: (ply + 1) >> 1, color: 'white', isPlayer: true, san: uci, uci, fenBefore: BEFORE, fenAfter: '', winBefore: 55, winAfter: 55, loss: 0, accuracy: 90,
  whiteWinAfter: 55, phase: 'opening', clockState: 'unknown', decided: false, ...p,
}) as MoveRecord;
const event = (ply: number, spot: SpotId, cost: number): LedgerEvent => ({ id: `g:${ply}`, gameId: 'g', ply, spot, cost } as LedgerEvent);
const game = { id: 'g', playedAt: 5 } as GameRecord;

describe('which moves of his games are used', () => {
  const analysis = {
    id: 'g', gameId: 'g',
    moves: [rec(9, 'f3g5', { loss: 30 }), rec(11, 'c4f7', { loss: 30 }), rec(13, 'f3e5', { loss: 0.4 }), rec(15, 'd2d3', { loss: 8 }), rec(17, 'd2d4', { loss: 0, decided: true }), rec(18, 'd2d4', { isPlayer: false }), rec(19, 'f3g5', { loss: 40 })],
    ledger: [event(9, 'safe.into_take', 30), event(11, 'chance.fork', 30), event(19, 'threat.ignored', 40)],
  } as unknown as GameAnalysis;
  it('not safe: 15 points or more lost because of the reply; fine: under three points; nothing in between', () => {
    const { bad, fine } = candidatesOf(game, analysis);
    expect(bad.map((c) => [c.ply, c.spot, c.cost])).toEqual([[9, 'safe.into_take', 30], [19, 'threat.ignored', 40]]);
    expect(fine.map((c) => c.ply)).toEqual([13]);
    expect(SAFE.notSafeFrom).toBe(15);
  });
});

describe('a safe move for every one that was not, just as risky to look at', () => {
  const fine = [
    cand({ gameId: 'a', ply: 13, uci: 'f3e5', san: 'Nxe5', cost: 0.2 }),                              // takes something: another look
    cand({ gameId: 'b', ply: 31, cost: 0.2, moveNumber: 16, winBefore: 80 }),                          // the same look, another time in the game
    cand({ gameId: 'c', ply: 11, cost: 0.2, moveNumber: 6, winBefore: 52 }),                           // the same look, the same time
  ];
  it('only moves with the same signs, the nearest first', () => {
    expect(partnersFor(cand(), fine, new Set()).map((c) => c.gameId)).toEqual(['c', 'b']);
    expect(partnersFor(cand(), fine, new Set(['safe:c:11'])).map((c) => c.gameId)).toEqual(['b']);
  });
  it('the distance is 0 for the same look', () => {
    expect(alike(cand(), cand())).toBe(0);
    expect(alike(cand(), fine[1])).toBeGreaterThan(alike(cand(), fine[2]));
  });
});
