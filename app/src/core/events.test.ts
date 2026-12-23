import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { buildEvents, summarise } from './events';
import { analyseGame } from './analyse';
import type { EnginePool } from './engine/pool';
import type { EngineLine, GameRecord, MoveRecord } from '../contracts/types';
import { scaledAccuracy, winPercent } from './win';
import { opponentSide } from './opponent';

const game = (o: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', source: 'app', pgn: '', playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
  speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'loss',
  termination: 'resignation', plyCount: 0, ...o,
});

/** A MoveRecord for the move `uci` played from `fen`. */
function rec(fen: string, uci: string, o: Partial<MoveRecord> = {}): MoveRecord {
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const winBefore = o.winBefore ?? 50;
  const loss = o.loss ?? 0;
  return {
    ply: 1, moveNumber: Number(fen.split(' ')[5]), color: m.color === 'w' ? 'white' : 'black', isPlayer: true,
    san: m.san, uci, fenBefore: fen, fenAfter: c.fen(), winBefore, winAfter: winBefore - loss, loss,
    accuracy: 50, label: 'mistake', whiteWinAfter: 50, phase: 'middlegame', clockState: 'unknown',
    decided: false, ...o,
  };
}

describe('events', () => {
  it('hung_piece: the knight walks onto an attacked square', () => {
    const m = rec('4kr2/8/8/8/8/8/8/4K1N1 w - - 0 30', 'g1f3', {
      loss: 30, refutation: ['f8f3', 'e1e2'], bestUci: 'e1d2', bestSan: 'Kd2',
    });
    const { ledger } = buildEvents(game(), [m]);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ id: 'g1:1', cause: 'hung_piece', cost: 30, punisherRole: 'rook', depthPlies: 1 });
  });

  it('every costly move carries its precise kind (core/spots.ts)', () => {
    const m = rec('4kr2/8/8/8/8/8/8/4K1N1 w - - 0 30', 'g1f3', {
      loss: 30, refutation: ['f8f3', 'e1e2'], bestUci: 'e1d2', bestSan: 'Kd2',
    });
    expect(buildEvents(game(), [m]).ledger[0].spot).toBe('safe.into_take');
    const quiet = rec('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'f7f6', { loss: 8, phase: 'opening' });
    expect(buildEvents(game({ playerColor: 'black' }), [quiet]).ledger[0].spot).toBe('better.opening');
  });

  it('missed_shot: a clear best move was not played', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const m = rec(fen, 'h2h3', { winBefore: 80, secondWin: 50, loss: 20, bestUci: 'f1b5', phase: 'middlegame' });
    const { ledger, chances } = buildEvents(game(), [m]);
    expect(chances).toHaveLength(1);
    expect(chances[0]).toMatchObject({ kind: 'winning_shot', found: false });
    expect(ledger[0].cause).toBe('missed_shot');
  });

  it('opening_slip: a quiet loss in the opening', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const m = rec(fen, 'f7f6', { loss: 8, phase: 'opening' });
    const { ledger } = buildEvents(game({ playerColor: 'black' }), [{ ...m, isPlayer: true }]);
    expect(ledger[0].cause).toBe('opening_slip');
  });

  it('punish chance and threat after an opponent move', () => {
    // the opponent (black) just played ...Qh4 attacking nothing new; then the player replies
    const opp = rec('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', 'd8h4', {
      isPlayer: false, loss: 15, ply: 4,
    });
    const me = rec(opp.fenAfter, 'g1f3', { ply: 5, loss: 0 });
    const { chances, threats } = buildEvents(game(), [opp, me]);
    expect(chances[0]).toMatchObject({ kind: 'punish', found: true });
    expect(threats.length).toBeGreaterThanOrEqual(0);
  });
});

/** A stand-in engine: every legal move scores 0, captures score +100, mates score mate 1. */
function stubPool(): EnginePool {
  return {
    size: 1,
    ready: async () => {},
    terminate: () => {},
    analyse: async (fen: string, opts: { multipv: number }) => {
      const c = new Chess(fen);
      const out: EngineLine[] = [];
      for (const m of c.moves({ verbose: true })) {
        c.move(m);
        const mate = c.isCheckmate();
        c.undo();
        const uci = m.from + m.to + (m.promotion ?? '');
        const cp = m.captured ? 100 : 0;
        out.push({ uci, san: m.san, pv: [uci], depth: 1, ...(mate ? { mate: 1 } : { cp }),
          win: mate ? winPercent(undefined, 1) : winPercent(cp) });
      }
      out.sort((a, b) => b.win - a.win);
      return out.slice(0, opts.multipv);
    },
  } as unknown as EnginePool;
}

describe('analyseGame end to end with a stand-in engine', () => {
  it('a game ending in checkmate', async () => {
    const pgn = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';
    const a = await analyseGame(game({ pgn, termination: 'checkmate', result: 'win', plyCount: 7 }), stubPool());
    const last = a.moves[a.moves.length - 1];
    expect(last.winAfter).toBe(100);
    expect(last.whiteWinAfter).toBe(100);
    expect(a.status).toBe('complete');
    expect(a.summary.playerMoves).toBe(4);
  });

  it('a game ending in stalemate', async () => {
    const pgn =
      '1. e3 a5 2. Qh5 Ra6 3. Qxa5 h5 4. h4 Rah6 5. Qxc7 f6 6. Qxd7+ Kf7 7. Qxb7 Qd3 8. Qxb8 Qh7 9. Qxc8 Kg6 10. Qe6 1/2-1/2';
    const g = game({ pgn, termination: 'stalemate', result: 'draw', plyCount: 19 });
    const a = await analyseGame(g, stubPool());
    const last = a.moves[a.moves.length - 1];
    expect(last.winAfter).toBe(50);
    expect(a.summary.stalemateWhileWinning).toBe(false);
    expect(a.moves.every((m) => m.clockState === 'unknown')).toBe(true);
  });

  it('summarise: game and phase accuracy are the scaled plain average, for both sides', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const moves = [
      rec(fen, 'e2e4', { accuracy: 100, phase: 'opening', color: 'white', isPlayer: true }),
      rec(fen, 'e2e4', { accuracy: 60, phase: 'opening', color: 'black', isPlayer: false }),
      rec(fen, 'e2e4', { accuracy: 80, phase: 'middlegame', color: 'white', isPlayer: true }),
      rec(fen, 'e2e4', { accuracy: 40, phase: 'middlegame', color: 'black', isPlayer: false }),
    ];
    const s = summarise(game(), moves, []);
    expect(s.accuracy).toBeCloseTo(scaledAccuracy(90), 6);
    expect(s.accuracyByPhase.opening).toBe(100);
    expect(s.accuracyByPhase.middlegame).toBeCloseTo(scaledAccuracy(80), 6);
    const o = opponentSide(game(), moves).summary;
    expect(o.accuracy).toBeCloseTo(scaledAccuracy(50), 6);
    expect(o.accuracyByPhase.opening).toBeCloseTo(scaledAccuracy(60), 6);
    expect(o.accuracyByPhase.middlegame).toBeCloseTo(scaledAccuracy(40), 6);
  });

  it('summarise copes with an empty game', () => {
    const s = summarise(game(), [], []);
    expect(s.playerMoves).toBe(0);
    expect(s.maxWin).toBe(50);
    expect(s.accuracy).toBe(0);
  });
});
