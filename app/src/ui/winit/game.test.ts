import { describe, expect, it } from 'vitest';
import type { WinTask } from '../../trainer/winit';
import { begin, hisMoves, isHisTurn, judgeMove, LOOK, resultOf, stopHere, stopOf, takeBack, turnFens, withAnswer, withMove, type WinPlay } from './game';

const FEN = '8/8/8/3k4/8/8/8/K6R w - - 0 1';
const task: WinTask = { id: 'mate:rook', kind: 'mate', fen: FEN, color: 'white', mate: 'rook' };
const play = (...ucis: string[]): WinPlay => ucis.reduce((p, u) => withMove(FEN, p, u)!, begin());

describe('a game he plays on', () => {
  it('he moves first, then the bot, and so on', () => {
    expect(isHisTurn(begin())).toBe(true);
    const p = play('h1h2');
    expect(isHisTurn(p)).toBe(false);
    expect(hisMoves(p)).toBe(1);
    expect(isHisTurn(play('h1h2', 'd5d4'))).toBe(true);
  });
  it('an illegal move changes nothing', () => {
    expect(withMove(FEN, begin(), 'h1a8')).toBeNull();
    expect(withMove(FEN, play('h1h2'), 'h2h3')).toBeNull();
  });
  it('knows the positions he had to move in', () => {
    const p = play('h1h2', 'd5d4', 'h2h3');
    expect(turnFens(FEN, p)).toEqual([FEN, p.steps[1].fen]);
    // on his turn the position in front of him is not one he has moved in yet
    expect(turnFens(FEN, play('h1h2', 'd5d4'))).toHaveLength(1);
  });
  it('his chance after each of his moves is kept beside it', () => {
    let p = withAnswer(play('h1h2'), 91);
    p = withAnswer(withMove(FEN, withMove(FEN, p, 'd5d4')!, 'h2h3')!, 88);
    expect(p.after).toEqual([91, 88]);
  });
  it('taking back goes to the turn that let the win go, and is counted', () => {
    let p = withAnswer(play('h1h2'), 91);
    p = withAnswer(withMove(FEN, withMove(FEN, p, 'd5d4')!, 'h2h3')!, 71);
    p = withAnswer(withMove(FEN, withMove(FEN, p, 'd4d5')!, 'h3h4')!, 55);
    const stopped = stopHere(p, { won: false, how: 'gone', turn: 1, before: 91, after: 71 });
    const back = takeBack(stopped);
    expect(back).toMatchObject({ after: [91], takebacks: 1, stop: null });
    expect(back.steps.map((s) => s.uci)).toEqual(['h1h2', 'd5d4']);
    expect(isHisTurn(back)).toBe(true);
  });
  it('a stopped game takes no more moves; one without a turn to go back to cannot be taken back', () => {
    const won = stopHere(play('h1h2'), { won: true, how: 'enough' });
    expect(isHisTurn(won)).toBe(false);
    expect(withMove(FEN, won, 'd5d4')).toBeNull();
    expect(takeBack(won)).toBe(won);
  });
  it('stops by itself: mate wins, and a draw names the move that made it', () => {
    const MATE = '7k/R7/6K1/8/8/8/8/6R1 w - - 0 1';
    const mated = withMove(MATE, begin(), 'a7a8')!;
    expect(stopOf(MATE, mated, 'white')).toEqual({ won: true, how: 'mate' });
    const STALE = 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1';
    expect(stopOf(STALE, withMove(STALE, begin(), 'c1c7')!, 'white')).toEqual({ won: false, how: 'stalemate', turn: 0 });
    // the king takes the rook he left there: his last move is the one to take back
    expect(stopOf(FEN, play('h1h4', 'd5e5', 'h4e4', 'e5e4'), 'white')).toEqual({ won: false, how: 'material', turn: 1 });
    // fifty moves have no single move to blame
    const LONG = FEN.replace('0 1', '99 80');
    expect(stopOf(LONG, withMove(LONG, begin(), 'h1h2')!, 'white')).toEqual({ won: false, how: 'fifty' });
    expect(stopOf(FEN, play('h1h2'), 'white')).toBeNull();
  });
  it('the result: how it ended, his moves, what he took back', () => {
    const p = { ...stopHere(play('h1h2', 'd5d4', 'h2h3'), { won: true, how: 'mate' }), takebacks: 1 };
    expect(resultOf(task, 500, p, 900)).toEqual({ id: 'mate:rook:500', task: 'mate:rook', at: 900, won: true, how: 'mate', moves: 2, takebacks: 1 });
    expect(resultOf(task, 500, play('h1h2'), 900)).toBeNull();
  });
});

describe('the engine judges his move', () => {
  const p = play('h1h2', 'd5d4', 'h2h3');
  const after = p.steps[2].fen;
  /** His chance by position and length of the look; what was asked is kept. */
  const engine = (says: (fen: string, nodes: number) => number) => {
    const asked: [string, number][] = [];
    return { asked, chance: async (fen: string, nodes: number) => { asked.push([fen, nodes]); return says(fen, nodes); } };
  };
  it('still winning: one look, and the game goes on', async () => {
    const e = engine(() => 82);
    expect(await judgeMove(FEN, p, e.chance)).toEqual({ chance: 82, slip: null });
    expect(e.asked).toEqual([[after, LOOK.first]]);
  });
  it('a hasty look never stops a game: a longer one decides', async () => {
    const e = engine((_f, nodes) => (nodes === LOOK.first ? 55 : 66));
    let closer = 0;
    expect(await judgeMove(FEN, p, e.chance, () => { closer++; })).toEqual({ chance: 66, slip: null });
    expect(closer).toBe(1);
  });
  it('the win is gone: names the turn that let it go, all by long looks', async () => {
    const e = engine((fen) => (fen === after ? 41 : fen === FEN ? 95 : 88));
    expect(await judgeMove(FEN, p, e.chance)).toEqual({ chance: 41, slip: { turn: 1, before: 88, after: 41 } });
    expect(e.asked.slice(1).every(([, nodes]) => nodes === LOOK.sure)).toBe(true);
  });
});
