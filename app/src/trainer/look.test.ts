import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, MoveRecord, VisionAttempt } from '../contracts/types';
import { seeded } from '../rush/picker';
import { pickLooks, pickLookStretch, type LookSource } from './look';

// A short, sharp game: pieces get attacked and left in danger on most moves. Its id makes the copies different games.
const SAN = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'.split(' ');
function game(id: string, playedAt: number): { g: GameRecord; a: GameAnalysis } {
  const c = new Chess();
  const moves: MoveRecord[] = SAN.map((san, i) => {
    const fenBefore = c.fen();
    const m = c.move(san);
    const white = i % 2 === 0;
    return {
      ply: i + 1, moveNumber: Math.floor(i / 2) + 1, color: white ? 'white' : 'black', isPlayer: white, san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''), fenBefore, fenAfter: c.fen(), winBefore: 50, winAfter: 50,
      loss: white && i === 10 ? 30 : 0, accuracy: 90, label: 'best', whiteWinAfter: 50, phase: 'opening', clockState: 'unknown', decided: false,
    };
  });
  const g = { id, source: 'chesscom', pgn: '', playedAt, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3, speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them', playerRating: 420, opponentRating: 430, result: 'loss', termination: 'checkmate', plyCount: moves.length } as GameRecord;
  const a = { id, gameId: id, budgetVersion: 'x', analysedAt: 0, status: 'complete', moves, ledger: [], chances: [], threats: [], summary: {} as GameAnalysis['summary'] } as GameAnalysis;
  return { g, a };
}
const NOW = Date.parse('2026-12-22T20:00:00');
const all = ['g1', 'g2', 'g3', 'g4'].map((id, i) => game(id, NOW - i * 86_400_000));
const source = (p: Partial<LookSource> = {}): LookSource => ({
  games: all.map((x) => x.g), analyses: Object.fromEntries(all.map((x) => [x.g.id, x.a])), attempts: [], dangerOk: () => ({ ok: true }), now: NOW, ...p,
});
const miss = (gameId: string, ply: number, at: number): VisionAttempt => ({ id: `${gameId}:${ply}:attacks:${at}`, at, look: 'attacks', gameId, ply, fen: '', answer: 1, found: 0, missed: 1, wrong: 0, ms: 5000, level: 1, source: 'drill' });

describe('board vision, one move at a time', () => {
  it('gives as many looks as asked for, each one move of another game', () => {
    const looks = pickLooks(source(), 3, seeded(1));
    expect(looks).toHaveLength(3);
    expect(new Set(looks.map((l) => l.stretch.gameId)).size).toBe(3);
    for (const l of looks) {
      expect(l.stretch.moves).toHaveLength(1);
      expect(l.id).toBe(`look:${l.stretch.gameId}:${l.stretch.moves[0].ply}`);
      expect(l).toMatchObject({ kind: 'look', level: 1, looks: ['attacks'] });
    }
  });
  it('first the moves he got wrong before', () => {
    const looks = pickLooks(source({ attempts: [miss('g3', 8, NOW - 2 * 86_400_000)] }), 3, seeded(1));
    expect(looks[0]).toMatchObject({ id: 'look:g3:8', why: 'again' });
    expect(looks[1].why).toBe('level');
  });
  it('a whole stretch is six looks in a row, in order', () => {
    const looks = pickLookStretch(source(), seeded(2));
    expect(looks).toHaveLength(6);
    const plies = looks.map((l) => l.stretch.moves[0].ply);
    expect(plies).toEqual(Array.from({ length: 6 }, (_, k) => plies[0] + k));
    expect(new Set(looks.map((l) => l.stretch.gameId)).size).toBe(1);
  });
  it('nothing without an analysed game', () => {
    expect(pickLooks(source({ analyses: {} }), 3, seeded(1))).toEqual([]);
    expect(pickLookStretch(source({ analyses: {} }), seeded(1))).toEqual([]);
  });
});
