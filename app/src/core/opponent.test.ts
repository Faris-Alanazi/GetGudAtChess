import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { GameRecord, MoveRecord } from '../contracts/types';
import { EVENTS_VERSION } from './events';
import { isCounted, recount, rephase } from './opponent';
import { SPECIAL_VERSION } from './special';

const game: GameRecord = {
  id: 'g1', source: 'app', pgn: '', playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
  speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'win',
  termination: 'resignation', plyCount: 4,
};

/** Saved moves of a short game, each with the mark the old rule gave it. */
function saved(): MoveRecord[] {
  const c = new Chess();
  // [move, engine's first choice, loss, old mark]
  const plan: [string, string | undefined, number, MoveRecord['label']][] = [
    ['e2e4', 'e2e4', 0, 'best'],        // the first choice
    ['e7e5', 'c7c5', 0.3, 'best'],      // another move, under half a point: was best
    ['g1f3', 'g1f3', 0.4, 'best'],      // the first choice with a little engine noise
    ['b8c6', undefined, 0.3, 'best'],   // no first choice recorded
  ];
  return plan.map(([uci, bestUci, loss, label], i) => {
    const fenBefore = c.fen();
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    return {
      ply: i + 1, moveNumber: Math.floor(i / 2) + 1, color: m.color === 'w' ? 'white' : 'black', isPlayer: m.color === 'w',
      san: m.san, uci, fenBefore, fenAfter: c.fen(), winBefore: 50, winAfter: 50 - loss, loss, accuracy: 99, label,
      bestUci, whiteWinAfter: 50, phase: 'opening', clockState: 'unknown', decided: false,
    };
  });
}

describe('recount', () => {
  it('marks the saved moves of both sides again with the current rule', () => {
    const out = recount(game, saved());
    expect(out.moves.map((m) => m.label)).toEqual(['best', 'excellent', 'best', 'best']);
    // the player's and the opponent's summaries are rebuilt too
    expect(out.summary.playerMoves).toBe(2);
    expect(out.opponent?.summary.playerMoves).toBe(2);
  });
  it('the grading study\'s marks: an old Miss that turned a won game into a lost one is a Blunder now', () => {
    const moves = saved();
    // the opponent hands over a won game, then the player throws it away completely: the old rule called it a Miss
    moves[2] = { ...moves[2], winBefore: 90, winAfter: 10, loss: 80, label: 'miss', bestUci: 'd2d4' };
    moves[1] = { ...moves[1], loss: 30, label: 'blunder' };
    const out = recount(game, moves);
    expect(out.moves[2].label).toBe('blunder');
    expect(out.moves[2].missWhy).toBeUndefined();
    // the marks are stamped as worked out with the current Brilliant / Great rules, so the page does not redo them
    expect(out.specialVersion).toBe(SPECIAL_VERSION);
  });

  it('a stale Brilliant or Great from older rules is taken off when the saved data no longer supports it', () => {
    const moves = saved();
    moves[0] = { ...moves[0], special: 'great', specialWhy: { altGap: 15 } };
    const out = recount(game, moves);
    expect(out.moves[0].special).toBeUndefined();
    expect(out.moves[0].specialWhy).toBeUndefined();
  });

  it('games counted with older rules are counted once more', () => {
    expect(EVENTS_VERSION).toBe(15);
    const old = { ...recount(game, saved()), eventsVersion: EVENTS_VERSION - 1 } as Parameters<typeof isCounted>[0];
    expect(isCounted(old)).toBe(false);
  });

  // The part of the game was only worked out at the first analysis, so a
  // change to core/phases.ts left every saved game on the old split.
  it('works out each move\'s part of the game again from its position', () => {
    const moves = saved().map((m) => ({ ...m, phase: 'endgame' as const })); // a stale saved split
    const out = recount(game, moves);
    expect(out.moves.map((m) => m.phase)).toEqual(['opening', 'opening', 'opening', 'opening']);
    expect(out.summary.movesByPhase).toEqual({ opening: 2 });
    expect(out.opponent?.summary.movesByPhase).toEqual({ opening: 2 });
  });
  it('keeps the saved split when the positions were not saved', () => {
    const moves = saved().map((m, i) => ({ ...m, fenBefore: i === 2 ? '' : m.fenBefore, phase: 'middlegame' as const }));
    expect(rephase(moves).map((m) => m.phase)).toEqual(['middlegame', 'middlegame', 'middlegame', 'middlegame']);
    const fresh = saved();
    expect(rephase(fresh)[0]).toBe(fresh[0]); // an unchanged move is not copied
  });
});
