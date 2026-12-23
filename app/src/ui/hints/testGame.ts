// For the tests only: a short game and a hand-made analysis of it in the app's real saved shape (GameAnalysis, with
// the engine's best move of each move in MoveRecord.bestUci / bestSan). Nothing in the app imports this file.
import type { Color, GameAnalysis, MoveLabel, MoveRecord, ParsedMove } from '../../contracts/types';
import { parseGame } from '../../core/pgn';

/** 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#: seven moves, read by the app's own game reader. */
export const GAME = parseGame('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0');
export const START = GAME.moves[0].fenBefore;

interface Facts { best: string; bestSan: string; winBefore: number; winAfter: number; label: MoveLabel; mateIn?: number }

/** What the engine said about each move, from the mover's side (White is the player). */
const FACTS: Facts[] = [
  { best: 'e2e4', bestSan: 'e4', winBefore: 52, winAfter: 52, label: 'best' },
  { best: 'e7e5', bestSan: 'e5', winBefore: 48, winAfter: 48, label: 'best' },
  { best: 'g1f3', bestSan: 'Nf3', winBefore: 52, winAfter: 51, label: 'excellent' },
  { best: 'g8f6', bestSan: 'Nf6', winBefore: 49, winAfter: 47, label: 'excellent' },
  { best: 'g1f3', bestSan: 'Nf3', winBefore: 53, winAfter: 45, label: 'inaccuracy' },
  { best: 'g7g6', bestSan: 'g6', winBefore: 55, winAfter: 0, label: 'blunder', mateIn: -1 },
  { best: 'h5f7', bestSan: 'Qxf7#', winBefore: 100, winAfter: 100, label: 'best', mateIn: 0 },
];

/** One saved move, every field the app stores filled in. */
export function savedRecord(m: ParsedMove, f: Facts, player: Color = 'white'): MoveRecord {
  const loss = Math.max(0, f.winBefore - f.winAfter);
  const rec: MoveRecord = {
    ply: m.ply,
    moveNumber: m.moveNumber,
    color: m.color,
    isPlayer: m.color === player,
    san: m.san,
    uci: m.uci,
    fenBefore: m.fenBefore,
    fenAfter: m.fenAfter,
    winBefore: f.winBefore,
    winAfter: f.winAfter,
    loss,
    accuracy: Math.max(0, 100 - loss),
    label: f.label,
    bestUci: f.best,
    bestSan: f.bestSan,
    whiteWinAfter: m.color === 'white' ? f.winAfter : 100 - f.winAfter,
    phase: 'opening',
    clockState: 'unknown',
    decided: f.winBefore >= 95 || f.winBefore <= 5,
  };
  if (f.mateIn !== undefined) rec.mateIn = f.mateIn;
  return rec;
}

export const ANALYSIS: GameAnalysis = {
  id: 'g1',
  gameId: 'g1',
  budgetVersion: 'test',
  analysedAt: 0,
  status: 'complete',
  moves: GAME.moves.map((m, i) => savedRecord(m, FACTS[i])),
  ledger: [],
  chances: [],
  threats: [],
  summary: {
    accuracy: 80,
    accuracyByPhase: { opening: 80 },
    playerMoves: 4,
    movesByPhase: { opening: 4 },
    developedBy10: 1,
    earlyQueenMoves: 2,
    samePieceTwice: 1,
    lowClock: false,
    panicClock: false,
    clockAtMove: {},
    maxWin: 100,
    minWin: 45,
    reachedWinning: true,
    reachedLosing: false,
    mateChances: { in1: [1, 1], in2: [0, 0], in3: [0, 0] },
    matesAllowed: 0,
    endgameReached: false,
    stalemateWhileWinning: false,
  },
};

/** A game that began from a set-up position at move 30: its saved plies are counted from there (59, 60 ...). */
export const SET_UP = parseGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 30"]\n\n30. e4 Kd7 31. e5 Ke6 *');
const SET_UP_BEST: [string, string][] = [['e2e4', 'e4'], ['e8d7', 'Kd7'], ['e1d2', 'Kd2'], ['d7e6', 'Ke6']];
export const SET_UP_SAVED: MoveRecord[] = SET_UP.moves.map((m, i) => {
  const [best, bestSan] = SET_UP_BEST[i];
  return savedRecord(m, { best, bestSan, winBefore: 90, winAfter: 90, label: best === m.uci ? 'best' : 'excellent' });
});
