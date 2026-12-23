// The practice picker and the opponent's side, on a real game played out move by move.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { OPPONENT_VERSION, hasOpponentSide, mirrorAnalysis, mirrorGame, opponentSide } from './opponent';
import { STRETCH_MOVES, pickStretch, stretchAt, type DangerOk } from './visionPicker';

const AGREED: DangerOk = () => ({ ok: true });

// A short, sharp game: pieces get attacked and left in danger on most moves.
const SAN = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'.split(' ');

function game(): { g: GameRecord; a: GameAnalysis } {
  const c = new Chess();
  const moves: MoveRecord[] = SAN.map((san, i) => {
    const fenBefore = c.fen();
    const m = c.move(san);
    const white = i % 2 === 0;
    return {
      ply: i + 1, moveNumber: Math.floor(i / 2) + 1, color: white ? 'white' : 'black', isPlayer: white, san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''), fenBefore, fenAfter: c.fen(), winBefore: 50, winAfter: white && i === 8 ? 20 : 50,
      loss: white && i === 8 ? 30 : 0, accuracy: 90, label: 'best', whiteWinAfter: 50, phase: 'opening', clockState: 'unknown', decided: false,
    };
  });
  const g: GameRecord = {
    id: 'g1', source: 'chesscom', pgn: '', playedAt: 1_700_000_000_000, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them', playerRating: 420, opponentRating: 430,
    result: 'loss', termination: 'checkmate', plyCount: moves.length,
  };
  const a = {
    id: 'g1', gameId: 'g1', budgetVersion: 'x', analysedAt: 0, status: 'complete', moves, ledger: [], chances: [], threats: [],
    summary: {} as GameAnalysis['summary'],
  } as GameAnalysis;
  return { g, a };
}

describe('picking a stretch of the player\'s game', () => {
  it('takes six moves, both sides, with the picture of each', () => {
    const { g, a } = game();
    const s = stretchAt(g, a, 5, ['attacks', 'danger'], false, STRETCH_MOVES, AGREED)!;
    expect(s.moves.map((m) => m.ply)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(s.moves.every((m) => m.looks.includes('danger'))).toBe(true);
    expect(s.moves.map((m) => m.isPlayer)).toEqual([true, false, true, false, true, false]);
    expect(s.viewer).toBe('white');
    expect(s.moves[2].picture.san).toBe('Nxe5');
    expect(STRETCH_MOVES).toBe(6);
  });

  it('can be shorter (the quick practice inside a game takes three)', () => {
    const { g, a } = game();
    expect(stretchAt(g, a, 7, ['danger'], false, 3, AGREED)!.moves.map((m) => m.ply)).toEqual([7, 8, 9]);
  });

  it('asks look 2 only on moves the engine agrees with, and needs it on all but two moves', () => {
    const { g, a } = game();
    // never checked: no stretch can ask look 2
    expect(stretchAt(g, a, 5, ['attacks', 'danger'])).toBeNull();
    // two moves not agreed: look 2 is left out there, with the reason
    const two = stretchAt(g, a, 5, ['attacks', 'danger'], false, STRETCH_MOVES, (_id, ply) => (ply === 6 || ply === 9 ? { ok: false, skip: 'not agreed' } : { ok: true }))!;
    expect(two.moves.filter((m) => !m.looks.includes('danger')).map((m) => [m.ply, m.dangerSkip])).toEqual([[6, 'not agreed'], [9, 'not agreed']]);
    // three not agreed: too few, the stretch is not used
    expect(stretchAt(g, a, 5, ['attacks', 'danger'], false, STRETCH_MOVES, (_id, ply) => ({ ok: ply > 7 }))).toBeNull();
    // look 1 alone needs no engine
    expect(stretchAt(g, a, 5, ['attacks'])).not.toBeNull();
  });

  it('brings back a move the player got wrong before, in the middle of its stretch', () => {
    const { g, a } = game();
    const s = pickStretch([g], { g1: a }, { seed: 1, looks: ['attacks'], due: [{ gameId: 'g1', ply: 8 }] })!;
    expect(s.review).toBe(true);
    expect(s.moves.some((m) => m.ply === 8)).toBe(true);
  });

  it('a single move to look at again is that very move', () => {
    const { g, a } = game();
    const s = pickStretch([g], { g1: a }, { seed: 1, looks: ['attacks'], length: 1, due: [{ gameId: 'g1', ply: 8 }] })!;
    expect(s.review).toBe(true);
    expect(s.moves.map((m) => m.ply)).toEqual([8]);
  });

  it('finds nothing in a game too short for a stretch', () => {
    const { g, a } = game();
    const short = { ...a, moves: a.moves.slice(0, 5) };
    expect(pickStretch([g], { g1: short }, { seed: 3, looks: ['attacks'] })).toBeNull();
  });
});

describe("the opponent's side", () => {
  it('swaps who is "the player" and keeps everything else', () => {
    const { g } = game();
    const m = mirrorGame(g);
    expect(m).toMatchObject({ playerColor: 'black', result: 'win', playerRating: 430, opponentRating: 420, playerName: 'them' });
  });

  it('works out the same events for the other side, and the mirrored analysis reads them', () => {
    const { g, a } = game();
    expect(hasOpponentSide(a)).toBe(false);
    expect(mirrorAnalysis(a)).toBeNull();
    const side = opponentSide(g, a.moves);
    expect(side.version).toBe(OPPONENT_VERSION);
    expect(side.summary.playerMoves).toBe(7);
    const withSide = { ...a, opponent: side };
    const mirrored = mirrorAnalysis(withSide)!;
    expect(mirrored.moves.every((m, i) => m.isPlayer === !a.moves[i].isPlayer)).toBe(true);
    expect(mirrored.summary).toBe(side.summary);
  });
});
