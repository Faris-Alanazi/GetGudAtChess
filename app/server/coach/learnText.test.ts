// What the app itself wrote for the coach may be said again: the sentence check must not stop the coach's own facts.
import { describe, expect, it } from 'vitest';
import { checkSentence } from './check';
import { newSession, type CoachSessionRecord } from './session';
import { learnText } from './toolKit';

/** An open talk: no board, so a move passes only when it is in the facts. */
const passes = (s: CoachSessionRecord, text: string) => checkSentence(text, { positions: [], knownPositions: s.knownFens, allowedSans: new Set(s.allowedSans) }).ok;

describe('the moves named in a longer text of the app', () => {
  it('the page\'s own advice may be read out', () => {
    const s = newSession('learn-text-1', undefined, 'test');
    const advice = 'You meet 1.d4 in 23% of your games with Black, and score 38% there.';
    expect(passes(s, advice)).toBe(false);
    learnText(s, advice);
    expect(passes(s, advice)).toBe(true);
  });

  it('moves in words, castling, and everything inside a list or an object', () => {
    const s = newSession('learn-text-2', undefined, 'test');
    const said = ['After knight takes e5 their queen comes to g5.', 'You castled short too late.', 'He played Bxf7+ there.'];
    learnText(s, { talks: [{ summary: said[0], said: [{ who: 'you', said: said[1] }, { who: 'player', said: said[2] }] }], lines: 3, none: null });
    for (const x of said) expect(passes(s, x), x).toBe(true);
    expect(passes(s, 'After bishop takes d5 it is over.')).toBe(false);
  });
});
