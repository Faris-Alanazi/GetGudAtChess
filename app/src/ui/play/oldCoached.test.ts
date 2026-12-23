import { describe, expect, it } from 'vitest';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { MoveFacts } from '../../coach/protocol';
import type { OldCoach } from './oldCoached';
import { pausedGameOf, pausedRow, resignedRecord, restoreGame, type PausedGame } from './paused';

// A paused game from before 23 Dec 2026, played with the old "AI coach", as its file stands on the disk. The player has
// Black. After 2 Nf3 he gave his queen away: 2... Qg5.
const c = new Chess();
for (const m of ['e4', 'e5', 'Nf3']) c.move(m);
const BEFORE = c.fen();
const FACTS: MoveFacts = {
  ply: 4, san: 'Qg5', uci: 'd8g5', fenBefore: BEFORE, fenAfter: (c.move('Qg5'), c.fen()), winBefore: 48, winAfter: 8, loss: 40,
  bestUci: 'b8c6', bestSan: 'Nc6', decided: false, special: null, theme: 'hung_piece', punishUci: 'f3g5', punishSan: 'Nxg5',
};
const MEM: OldCoach['mem'] = { retry: null };
const oldGame = (coach: OldCoach, moveStands: boolean): PausedGame => ({
  id: 'play-1', startedAt: 1, updatedAt: 2, mode: 'coached', base: 0, inc: 0, playerColor: 'black', level: 3, startFen: DEFAULT_POSITION,
  moves: [['e4', 'e2e4'], ['e5', 'e7e5'], ['Nf3', 'g1f3'], ...(moveStands ? [['Qg5', 'd8g5']] : [])].map(([san, uci]) => ({ san, uci, clock: 0 })),
  clocks: { white: 0, black: 0 }, plyClocks: [], takebacks: 0, looksUsed: false, practiceId: 'practice-1', coach,
});
const question = 'my_move_safe' as const;
const STOPPED = [{ fenBefore: BEFORE, question, fixed: false }];

describe('a paused game with the old AI coach opens as a game with the coach', () => {
  it('a mistake he had not answered: the game is stopped at it', () => {
    const r = restoreGame(oldGame({ mem: { retry: { fenBefore: BEFORE, tries: 1, theme: 'hung_piece' } }, slip: { stage: 1, facts: FACTS } }, true))!;
    expect(r.setup).toEqual({ base: 0, inc: 0, playerColor: 'black', level: 3, startFen: DEFAULT_POSITION, withCoach: true });
    expect(r.fen).toBe(FACTS.fenAfter);
    expect(r.net).toEqual({ mem: { retry: { fenBefore: BEFORE, tries: 1, question } }, stops: STOPPED, stop: { question, facts: FACTS }, answer: null });
  });

  it('the answer he was shown after a second try is still on the board', () => {
    const r = restoreGame(oldGame({ mem: { retry: { fenBefore: BEFORE, tries: 2, theme: 'hung_piece' } }, slip: { stage: 2, facts: FACTS } }, false))!;
    expect(r.fen).toBe(BEFORE);
    expect(r.net).toEqual({ mem: { retry: { fenBefore: BEFORE, tries: 2, question } }, stops: STOPPED, stop: null, answer: { question, facts: FACTS } });
  });

  it('a third mistake there: he can still take it back or keep it', () => {
    const r = restoreGame(oldGame({ mem: { retry: { fenBefore: BEFORE, tries: 3, theme: 'hung_piece' } }, slip: { stage: 3, facts: FACTS } }, true))!;
    expect(r.net!.stop).toEqual({ question, facts: FACTS });
    expect(r.net!.answer).toBeNull();
  });

  it('a move he had taken back: the coach still knows that he looks for a better one', () => {
    const r = restoreGame(oldGame({ mem: { retry: { fenBefore: BEFORE, tries: 1, theme: 'hung_piece' } }, slip: null }, false))!;
    expect(r.net).toEqual({ mem: { retry: { fenBefore: BEFORE, tries: 1, question } }, stops: STOPPED, stop: null, answer: null });
  });

  it('nothing open: the game goes on', () => {
    expect(restoreGame(oldGame({ mem: MEM, slip: null }, true))!.net).toEqual({ mem: { retry: null }, stops: [], stop: null, answer: null });
  });

  it('is saved as a game with the coach from then on', () => {
    const r = restoreGame(oldGame({ mem: MEM, slip: { stage: 1, facts: FACTS } }, true))!;
    const again = pausedGameOf({ ...r, id: 'play-1', startedAt: 1, net: r.net! }, 3);
    expect(again.mode).toBe('safety');
    expect(again.coach).toBeUndefined();
    expect(restoreGame(again)!.net).toEqual(r.net);
  });

  it('is called "With the coach" in My games, paused or resigned', () => {
    const p = oldGame({ mem: MEM, slip: null }, true);
    expect(pausedRow(p, 3).kind).toBe('With the coach');
    expect(resignedRecord(p, 4, 'me')).toMatchObject({ appMode: 'coach', coached: true, timeControl: '-', result: 'loss' });
  });
});
