import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, GameSummary, MoveRecord, Phase } from '../contracts/types';
import { scaledAccuracy } from '../core/win';
import { skillHistory } from './history';
import { weekIdOf } from './weekly';

const WEEK = 7 * 86_400_000;
const T0 = new Date(2026, 9, 7, 12, 0).getTime(); // Wed 7 Oct 2026
const PLIES = 40; // 20 moves of each side

function game(id: string, playedAt: number): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
    result: 'win', termination: 'resignation', plyCount: PLIES,
  };
}

/** Every move at accuracy `acc`. Moves from ply `endgameFrom` on are in the endgame, the ones before in the middle game. */
function analysis(id: string, acc: number, endgameFrom = PLIES + 1): GameAnalysis {
  const phaseOf = (ply: number): Phase => (ply >= endgameFrom ? 'endgame' : 'middlegame');
  const moves: MoveRecord[] = Array.from({ length: PLIES }, (_, i) => ({
    ply: i + 1, moveNumber: Math.ceil((i + 1) / 2), color: i % 2 ? 'black' : 'white', isPlayer: i % 2 === 0,
    san: 'e4', uci: 'e2e4', fenBefore: '', fenAfter: '', winBefore: 50, winAfter: 50, loss: 0,
    accuracy: acc, label: 'best', whiteWinAfter: 50, phase: phaseOf(i + 1), clockState: 'normal', decided: false, timeSpent: 5,
  }));
  const accuracyByPhase: GameSummary['accuracyByPhase'] = {};
  const movesByPhase: GameSummary['movesByPhase'] = {};
  for (const m of moves) {
    if (!m.isPlayer) continue;
    accuracyByPhase[m.phase] = acc;
    movesByPhase[m.phase] = (movesByPhase[m.phase] ?? 0) + 1;
  }
  const summary: GameSummary = {
    accuracy: acc, accuracyByPhase, playerMoves: PLIES / 2, movesByPhase, developedBy10: 3, castledByMove: 8,
    earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {},
    maxWin: 60, minWin: 40, reachedWinning: false, reachedLosing: false,
    mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: endgameFrom <= PLIES,
    stalemateWhileWinning: false,
  };
  return { id, gameId: id, budgetVersion: 'x', analysedAt: T0, status: 'complete', moves, ledger: [], chances: [], threats: [], summary };
}

describe('skillHistory', () => {
  it('gives one point per week with games and skips empty weeks', () => {
    const games = [game('a', T0), game('b', T0 + 3_600_000), game('c', T0 + 2 * WEEK), game('d', T0 + 4 * WEEK)];
    const analyses = { a: analysis('a', 60), b: analysis('b', 70), c: analysis('c', 80), d: analysis('d', 90) };
    const pts = skillHistory(games, analyses, 'blitz', 'middlegame_accuracy');
    expect(pts.length).toBe(3);
    // every move counts once, then the same curve as one game's accuracy: the first week pools 60 and 70 into 65
    [65, 80, 90].forEach((raw, i) => expect(pts[i].value).toBeCloseTo(scaledAccuracy(raw), 6));
    expect(pts[0].from).toBeLessThan(pts[1].from);
    expect(pts[1].from - pts[0].from).toBe(2 * WEEK);
    expect(pts[0].n).toBeGreaterThan(0);
  });

  it('is empty for a skill nobody has examples of, and for no games', () => {
    expect(skillHistory([], {}, 'all', 'middlegame_accuracy')).toEqual([]);
    const games = [game('a', T0)];
    expect(skillHistory(games, { a: analysis('a', 70) }, 'blitz', 'no_such_skill')).toEqual([]);
  });

  it('leaves out games that are not analysed', () => {
    const games = [game('a', T0), game('b', T0 + WEEK)];
    expect(skillHistory(games, { a: analysis('a', 70) }, 'blitz', 'middlegame_accuracy').length).toBe(1);
  });

  it('gives no part-of-game point for a week with fewer than 20 moves in that part', () => {
    // week 1: one game whose only endgame move (the player's last) is perfect; week 2: three games of 10 endgame moves each
    const games = [game('a', T0), game('b', T0 + WEEK), game('c', T0 + WEEK + 3_600_000), game('d', T0 + WEEK + 7_200_000)];
    const analyses = { a: analysis('a', 100, PLIES - 1), b: analysis('b', 70, 21), c: analysis('c', 70, 21), d: analysis('d', 70, 21) };
    const pts = skillHistory(games, analyses, 'all', 'endgame_accuracy');
    expect(pts.map((p) => p.weekId)).toEqual([weekIdOf(T0 + WEEK)]);
    expect(pts[0].value).toBeCloseTo(scaledAccuracy(70), 6);
  });
});
