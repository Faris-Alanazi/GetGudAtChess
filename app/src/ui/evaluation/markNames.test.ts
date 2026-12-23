// The same words for the same marks on every page: the game review names a move
// "Inaccuracy", "Mistake", "Missed chance" or "Blunder"; Progress and the coach count them with the same words.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveLabel, MoveRecord } from '../../contracts/types';
import { EVENTS_VERSION } from '../../core/events';
import { SKILL_NAMES } from '../../eval/names';
import { monthlyTable } from '../../eval/monthly';
import { averageGame } from '../../eval/partWords';
import { LABEL_INFO } from '../board/labels';

const NAMES = [
  ['inaccuracy', 'Inaccuracy', 'Inaccuracies', 'inaccuracies'],
  ['mistake', 'Mistake', 'Mistakes', 'mistakes'],
  ['miss', 'Missed chance', 'Missed chances', 'misses'],
  ['blunder', 'Blunder', 'Blunders', 'blunders'],
] as const;

/** Six analysed blitz games in December, each with one move of every mark, all in the middle of the game. */
function december(): { games: GameRecord[]; analyses: Record<string, GameAnalysis> } {
  const games: GameRecord[] = [];
  const analyses: Record<string, GameAnalysis> = {};
  const marks: MoveLabel[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
  for (let i = 0; i < 6; i++) {
    const id = `d${i}`;
    const g = {
      id, source: 'chesscom', pgn: '', playedAt: new Date(2026, 11, 1 + i, 12).getTime(), timeControl: '300+3', baseSeconds: 300,
      incrementSeconds: 3, speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
      result: 'win', termination: 'resignation', plyCount: 40,
    } as GameRecord;
    games.push(g);
    const moves = Array.from({ length: 40 }, (_, k) => ({
      ply: k + 1, moveNumber: Math.ceil((k + 1) / 2), color: k % 2 ? 'black' : 'white', isPlayer: k % 2 === 0, san: 'e4', uci: 'e2e4',
      fenBefore: '', fenAfter: '', winBefore: 50, winAfter: 50, loss: 0, accuracy: 90, label: k % 2 === 0 && k < 8 ? marks[k / 2] : 'best',
      whiteWinAfter: 50, phase: 'middlegame', clockState: 'normal', decided: false, timeSpent: 5,
    }) as MoveRecord);
    analyses[id] = {
      id, gameId: id, budgetVersion: 'x', analysedAt: g.playedAt, status: 'complete', moves, ledger: [], chances: [], threats: [],
      summary: {
        accuracy: 80, accuracyByPhase: { middlegame: 80 }, playerMoves: 20, movesByPhase: { middlegame: 20 }, developedBy10: 3, castledByMove: 8,
        earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {}, maxWin: 60, minWin: 40,
        reachedWinning: false, reachedLosing: false, mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0,
        endgameReached: false, stalemateWhileWinning: false,
      },
      eventsVersion: EVENTS_VERSION,
    } as unknown as GameAnalysis;
  }
  return { games, analyses };
}

describe('mark names agree page to page', () => {
  const d = december();
  const month = monthlyTable(d.games, d.analyses, 'blitz', new Date(2026, 11, 20, 12).getTime());

  it('the review names one mark, Progress counts them with the plural of the same name', () => {
    for (const [k, one, many, rowId] of NAMES) {
      expect(LABEL_INFO[k].name).toBe(one);
      // Month by month
      expect(month.rows.find((r) => r.id === rowId)?.name).toBe(many);
    }
    // the average game on the Overview
    const you = { games: 6, accuracy: 80, mistakesPerGame: { inaccuracy: 1, mistake: 2, miss: 1, blunder: 3 }, lossPerGame: 9, unpunishedShare: null };
    expect(averageGame({ you, they: null })).toBe('In an average game: 80% accuracy, 3.0 blunders and 2.0 mistakes.');
  });

  it('the middle of the game is "Middle game" everywhere, as on the game review', () => {
    expect(month.rows.find((r) => r.id === 'middlegame_accuracy')?.name).toBe('Middle game');
    expect(SKILL_NAMES.middlegame_accuracy.name).toBe('Middle game accuracy');
    expect(SKILL_NAMES.middlegame_clean.name).toMatch(/^Middle game: /);
    for (const s of Object.values(SKILL_NAMES)) expect(s.name).not.toMatch(/Middlegame|Middle of the game/);
  });
});
