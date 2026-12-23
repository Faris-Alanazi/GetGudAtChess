import { describe, expect, it } from 'vitest';
import type { SafeRound } from '../../trainer/types';
import { beginSafe, playReply, safeAnswer, safeResult, saySafe, showReply, tickSafe, waitSafe } from './safe';

// A knight may go to d4, where a rook takes it, or to c5, where nothing does.
const FEN = '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1';
const LOSES: SafeRound = {
  id: 'safe:g:9', gameId: 'g', ply: 9, fen: FEN, uci: 'b3d4', san: 'Nd4', safe: false, mine: true, replies: ['d8d4'], line: ['d8d4', 'h2h3', 'd4d1'], cost: 40,
};
const HOLDS: SafeRound = { ...LOSES, id: 'safe:g:11', uci: 'b3c5', san: 'Nc5', safe: true, mine: false, replies: [], line: ['d8d5'], cost: 0 };

describe('safe or not?', () => {
  it('asks about the move before it is played', () => {
    expect(beginSafe(LOSES, 100)).toMatchObject({ phase: 'ask', fen: FEN, since: 100 });
    expect(safeResult(beginSafe(LOSES, 100))).toBeNull();
  });

  it('"Safe" on a safe move: right, and the answer is out', () => {
    const s = saySafe(beginSafe(HOLDS, 100), true, 2100);
    expect(s.phase).toBe('over');
    expect(safeResult(s)).toEqual({ ok: true, ms: 2000, said: true });
    // the move stands on the board; what follows is there to step through
    expect(safeAnswer(s)).toEqual({ startFen: FEN, line: ['b3c5', 'd8d5'], at: 1, playOut: false });
  });

  it('"Not safe" on an unsafe move: right, and now he plays their answer', () => {
    const s = saySafe(beginSafe(LOSES, 100), false, 2100);
    expect(s).toMatchObject({ phase: 'reply', last: 'b3d4' });
    expect(s.fen).toContain('3r3k/8/8/8/3N4');
    // not judged yet: whether he also saw why is part of it
    expect(safeResult(s)).toBeNull();
    const seen = playReply(s, 'd8d4');
    expect(seen).toMatchObject({ phase: 'over', last: 'd8d4', sawWhy: true });
    expect(safeResult(seen)).toEqual({ ok: true, ms: 2000, said: false, sawWhy: true });
    expect(safeAnswer(seen)).toEqual({ startFen: FEN, line: ['b3d4', 'd8d4', 'h2h3', 'd4d1'], at: 2, playOut: false });
  });

  it('another answer that punishes it is just as right; the line then ends with it', () => {
    const two = { ...LOSES, replies: ['d8d4', 'd8a8'] };
    const s = playReply(saySafe(beginSafe(two, 0), false, 10), 'd8a8');
    expect(s.sawWhy).toBe(true);
    expect(safeAnswer(s)).toMatchObject({ line: ['b3d4', 'd8a8'], at: 2, playOut: false });
  });

  it('an answer that punishes it too, only less, is right as well', () => {
    const more = { ...LOSES, also: ['d8d7'] };
    const s = playReply(saySafe(beginSafe(more, 0), false, 10), 'd8d7');
    expect(s).toMatchObject({ phase: 'over', sawWhy: true, last: 'd8d7' });
    expect(safeAnswer(s)).toMatchObject({ line: ['b3d4', 'd8d7'], at: 2, playOut: false });
  });

  it('a wrong answer for them stands for a moment, then the right one is played out', () => {
    const s = playReply(saySafe(beginSafe(LOSES, 0), false, 10), 'd8d7');
    expect(s).toMatchObject({ phase: 'mark', last: 'd8d7', sawWhy: false });
    expect(waitSafe(s)).toBeGreaterThan(0);
    expect(safeResult(s)).toEqual({ ok: true, ms: 10, said: false, sawWhy: false });
    const over = tickSafe(s);
    expect(over.phase).toBe('over');
    expect(safeAnswer(over)).toEqual({ startFen: FEN, line: ['b3d4', 'd8d4', 'h2h3', 'd4d1'], at: 1, playOut: true });
  });

  it('"Show me" gives their answer: right about the move, but he did not see why', () => {
    const s = showReply(saySafe(beginSafe(LOSES, 0), false, 10));
    expect(s.phase).toBe('over');
    expect(safeResult(s)).toEqual({ ok: true, ms: 10, said: false, sawWhy: false });
    expect(safeAnswer(s).playOut).toBe(true);
  });

  it('wrong either way: the answer is played out for him', () => {
    const a = saySafe(beginSafe(LOSES, 0), true, 10);
    expect(a.phase).toBe('over');
    expect(safeResult(a)).toEqual({ ok: false, ms: 10, said: true });
    expect(safeAnswer(a)).toMatchObject({ at: 1, playOut: true });
    const b = saySafe(beginSafe(HOLDS, 0), false, 10);
    expect(safeResult(b)).toEqual({ ok: false, ms: 10, said: false });
    expect(safeAnswer(b)).toMatchObject({ line: ['b3c5', 'd8d5'], at: 1, playOut: true });
  });

  it('a move that is not legal, or a second answer, changes nothing', () => {
    const s = saySafe(beginSafe(LOSES, 0), false, 10);
    expect(playReply(s, 'd8c7')).toBe(s);
    expect(saySafe(s, true, 20)).toBe(s);
    expect(playReply(beginSafe(LOSES, 0), 'd8d4').phase).toBe('ask');
  });
});
