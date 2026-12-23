// Made-up games with a saved analysis, and made-up moments of a lesson, for the tests. Nothing of his is in here.
import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, LedgerEvent, MoveRecord, SpotId } from '../../src/contracts/types';
import { SCENES } from '../../src/coach/brain/hear/scenes';
import type { LessonTurn } from '../../src/coach/protocol';
import { EVENTS_VERSION, summarise } from '../../src/core/events';
import { parseGame } from '../../src/core/pgn';
import type { Scene } from './lessonFacts';

export const madeUpGame = (over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'made-up-1', source: 'app', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 *', playedAt: Date.now(),
  timeControl: '600+0', baseSeconds: 600, incrementSeconds: 0, speed: 'rapid', rated: false,
  playerColor: 'white', playerName: 'Me', opponentName: 'Bot', result: 'loss', termination: 'other', plyCount: 7, ...over,
});

export interface Cost { cost: number; cause?: LedgerEvent['cause']; spot?: SpotId; best?: string; refutation?: string[] }

/** The analysis of a game in which his moves cost as much as given, by the game's own half-move. Every other move is fine. */
export function madeUpAnalysis(game: GameRecord, costs: Record<number, Cost> = {}, winBefore = 60): GameAnalysis {
  const moves = parseGame(game.pgn).moves.map((m) => {
    const x = costs[m.ply];
    const best = x?.best ? new Chess(m.fenBefore).move(x.best) : undefined;
    const loss = x?.cost ?? 2;
    return {
      ply: m.ply, moveNumber: m.moveNumber, color: m.color, isPlayer: m.color === game.playerColor, san: m.san, uci: m.uci,
      fenBefore: m.fenBefore, fenAfter: m.fenAfter, winBefore, winAfter: winBefore - loss, loss, accuracy: 80,
      label: x ? 'mistake' : 'good', bestSan: best?.san, bestUci: best && best.from + best.to, whiteWinAfter: 50, phase: 'opening',
      clockState: 'normal', decided: false, refutation: x?.refutation,
      lines: best ? [{ uci: best.from + best.to, san: best.san, win: winBefore, pv: [best.from + best.to], depth: 20 }] : undefined,
    } as MoveRecord;
  });
  const ledger = Object.entries(costs).flatMap(([p, x]) => {
    const r = moves.find((m) => m.ply === Number(p));
    return r ? [{
      id: `${game.id}:${p}`, gameId: game.id, ply: r.ply, playedAt: game.playedAt, speed: game.speed, cause: x.cause ?? 'quiet_mistake',
      tags: [], phase: 'opening', clockState: 'normal', cost: x.cost, fenBefore: r.fenBefore, playedSan: r.san, playedUci: r.uci,
      bestSan: r.bestSan, bestUci: r.bestUci, refutation: x.refutation, ...(x.spot ? { spot: x.spot } : {}),
    } as LedgerEvent] : [];
  });
  return {
    id: game.id, gameId: game.id, budgetVersion: 't', analysedAt: Date.now(), status: 'complete', moves, ledger, chances: [], threats: [], eventsVersion: EVENTS_VERSION,
    summary: { ...summarise(game, moves, ledger), accuracy: 80 },
  };
}

/**
 * The same, told by his winning chance: `chances` at each of his turns, then at the `end`. `kinds`: the turns (0 for his first)
 * that were a costly move of that kind.
 */
export function madeUpChances(game: GameRecord, chances: number[], end: number, kinds: Record<number, Omit<Cost, 'cost'>> = {}): GameAnalysis {
  const his = parseGame(game.pgn).moves.filter((m) => m.color === game.playerColor);
  const at = (i: number) => (i < chances.length ? chances[i] : end);
  const a = madeUpAnalysis(game, Object.fromEntries(Object.entries(kinds).map(([i, k]) => [his[Number(i)].ply, { ...k, cost: at(Number(i)) - at(Number(i) + 1) }])));
  his.forEach((m, i) => {
    const mine = a.moves.find((x) => x.ply === m.ply)!;
    Object.assign(mine, { winBefore: at(i), winAfter: at(i + 1), loss: Math.max(0, at(i) - at(i + 1)) });
    const theirs = a.moves.find((x) => x.ply === m.ply + 1);
    if (theirs) Object.assign(theirs, { winBefore: 100 - at(i + 1), winAfter: 100 - at(i + 1), loss: 0 });
  });
  return a;
}

const HALF_DAY = 43_200_000;
/**
 * A player: `n` rapid games, one every half day before `now`, the newest first ("g0"), each lost by a fork he allowed on his
 * fourth move. `chances`: his winning chance at each of his turns, then at the `end`.
 */
export function madeUpPlayer(
  now: number, n: number, over: (i: number) => Partial<GameRecord> = () => ({}), chances = [52, 52, 55, 60], end = 20,
): { games: GameRecord[]; analyses: Record<string, GameAnalysis> } {
  const games = Array.from({ length: n }, (_, i) => madeUpGame({
    id: `g${i}`, source: 'chesscom', rated: true, playedAt: now - (i + 1) * HALF_DAY, plyCount: 60, opponentName: `opp-${i}`, playerRating: 900 - i, opponentRating: 910, ...over(i),
  }));
  const fork = { spot: 'safe.fork' as const, best: 'Nxd4', refutation: ['d8g5'] };
  return { games, analyses: Object.fromEntries(games.map((g) => [g.id, madeUpChances(g, chances, end, { 3: fork })])) };
}

// ---------- a lesson ----------

export const MADE_UP_TEST = { fen: SCENES.A.fenBefore, uci: SCENES.A.uci, question: 'I took their knight off the board. Is ...Nxd5 safe now?' };
/** Where a sentence of the hearing collection was said: "A.mind", "C.show_fear", "test", "why" (the answer is out). */
export function sceneAt(at: string, over: Partial<LessonTurn> = {}): Scene {
  const [s, q] = at.split('.') as ['A', string | undefined];
  const m = SCENES[q ? s : 'A'];
  const open = (q ?? (at === 'test' ? 'test' : null)) as LessonTurn['open'];
  const turn: LessonTurn = {
    ply: m.ply, i: 1, of: 3, style: 'straight', open, asked: 'What is it?', talk: [], fen: m.fenAfter, ...(open === 'test' ? { test: MADE_UP_TEST } : {}),
    ...(q && q !== 'mind' ? { before: { open: 'mind', took: 'I wanted to win something' } } : {}), ...over,
  };
  return { m, turn, open: turn.open ?? (turn.hidden ? 'soon' : null), live: false, later: [] };
}
