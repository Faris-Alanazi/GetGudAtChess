import { describe, expect, it } from 'vitest';
import { finalLines, parseInfoLine, toEngineLines, UciSession, type RawLine } from './uci';

describe('uci', () => {
  it('cp line', () => {
    expect(
      parseInfoLine('info depth 12 seldepth 18 multipv 1 score cp 34 nodes 25000 nps 500000 time 50 pv e2e4 e7e5 g1f3'),
    ).toEqual({ multipv: 1, depth: 12, cp: 34, pv: ['e2e4', 'e7e5', 'g1f3'] });
  });
  it('mate line', () => {
    expect(parseInfoLine('info depth 5 multipv 1 score mate -2 nodes 900 pv h7h6 a1a8')).toEqual({
      multipv: 1, depth: 5, mate: -2, pv: ['h7h6', 'a1a8'],
    });
  });
  it('multipv 2, and lines that are not results', () => {
    expect(parseInfoLine('info depth 9 seldepth 12 multipv 2 score cp -15 nodes 3 pv d2d4 d7d5')).toEqual({
      multipv: 2, depth: 9, cp: -15, pv: ['d2d4', 'd7d5'],
    });
    expect(parseInfoLine('info string NNUE evaluation using nn.nnue')).toBeNull();
    expect(parseInfoLine('info depth 3 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfoLine('bestmove e2e4')).toBeNull();
  });
  it('a search cut by the node limit: no repeated first move, bestmove first', () => {
    // real Stockfish 19 lite output at "go nodes 50000" with MultiPV 3 (trimmed)
    const out = [
      'info depth 11 seldepth 18 multipv 1 score cp 28 nodes 40918 pv g1f3 g8f6 c2c4',
      'info depth 11 seldepth 18 multipv 2 score cp 27 nodes 40918 pv e2e4 c7c5 c2c3',
      'info depth 11 seldepth 15 multipv 3 score cp 26 nodes 40918 pv d2d4 g8f6 g1f3',
      'info depth 11 seldepth 17 multipv 2 score cp 28 nodes 50050 pv g1f3 g8f6 c2c4',
      'info depth 11 seldepth 15 multipv 3 score cp 26 nodes 50050 pv d2d4 g8f6 g1f3',
    ];
    const byMove = new Map<string, RawLine>();
    for (const l of out) { const p = parseInfoLine(l)!; byMove.set(p.pv[0], p); }
    const r = finalLines(byMove, 'e2e4', 3);
    expect(r.map((x) => x.pv[0])).toEqual(['e2e4', 'g1f3', 'd2d4']);
    expect(r.map((x) => x.multipv)).toEqual([1, 2, 3]);
  });
  it('toEngineLines fills san and win', () => {
    const l = toEngineLines('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', [
      { multipv: 2, depth: 5, cp: 300, pv: ['a1a2'] },
      { multipv: 1, depth: 5, mate: 1, pv: ['a1a8'] },
    ]);
    expect(l.map((x) => x.san)).toEqual(['Ra8#', 'Ra2']);
    expect(l[0].win).toBeCloseTo(97.5, 1);
    expect(l[0].mate).toBe(1);
  });
  it('UciSession keeps the last line per multipv and resolves on bestmove', async () => {
    const sent: string[] = [];
    const s: UciSession = new UciSession((cmd) => {
      sent.push(cmd);
      if (cmd === 'uci') queueMicrotask(() => s.receive('id name Stockfish\nuciok'));
      if (cmd === 'isready') queueMicrotask(() => s.receive('readyok'));
      if (cmd.startsWith('go')) {
        queueMicrotask(() =>
          s.receive(
            [
              'info depth 1 multipv 1 score cp 10 pv e2e4',
              'info depth 1 multipv 2 score cp 5 pv d2d4',
              'info depth 2 multipv 1 score cp 20 upperbound pv c2c4',
              'info depth 2 multipv 1 score cp 25 pv g1f3 g8f6',
              'bestmove g1f3 ponder g8f6',
            ].join('\n'),
          ),
        );
      }
    });
    await s.init();
    const r = await s.search('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1000, 2);
    expect(r.map((x) => x.pv[0])).toEqual(['g1f3', 'e2e4']);
    expect(r.map((x) => x.multipv)).toEqual([1, 2]);
    expect(sent).toContain('setoption name MultiPV value 2');
    expect(sent).toContain('go nodes 1000');
  });

  it('a search may end by the clock too, and may look at some first moves only', async () => {
    const sent: string[] = [];
    const s: UciSession = new UciSession((cmd) => {
      sent.push(cmd);
      if (cmd === 'uci') queueMicrotask(() => s.receive('uciok'));
      if (cmd === 'isready') queueMicrotask(() => s.receive('readyok'));
      if (cmd.startsWith('go')) queueMicrotask(() => s.receive('info depth 9 multipv 1 score cp 10 pv e2e4\nbestmove e2e4'));
    });
    await s.init();
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    await s.search(start, 1000, 1, undefined, 1500);
    await s.search(start, 1000, 1, ['e2e4', 'd2d4']);
    await s.search(start, 1000, 1, ['e2e4'], 900);
    expect(sent.filter((x) => x.startsWith('go'))).toEqual(['go nodes 1000 movetime 1500', 'go nodes 1000 searchmoves e2e4 d2d4', 'go nodes 1000 movetime 900 searchmoves e2e4']);
  });
});
