// More than one move in one sentence, at a position from a well-known opening: he is Black and has just pushed ...b5 to hold his
// extra pawn, and White plays a4. "What if I answer a4 with a6" was once read as ...a6 instead of his move, a moment too early.
import { describe, expect, it } from 'vitest';
import { after } from '../../../why/why';
import { moment, SLIPS } from '../fixture';
import { hear } from './hear';
import { lastOf, led } from './line';
import type { Ear } from './types';

const BEFORE = 'rnbqkbnr/ppp1pppp/8/8/2pP4/4P3/PP3PPP/RNBQKBNR b KQkq - 0 3';
const M = moment({ fen: BEFORE, uci: 'b7b5', refutation: ['a2a4', 'c7c6', 'a4b5', 'c6b5', 'd1f3'], best: ['g8f6', 'f1c4', 'e7e6'], before: 48, after: 20, ply: 6 });
const AT = M.fenAfter, A4 = after(AT, 'a2a4')!, NF6 = after(BEFORE, 'g8f6')!;
const why: Ear = { stage: 'why', me: 'black', m: M, sees: { fen: AT, last: 'b5' } };
const asked = (text: string, e: Ear = why) => { const { heard, sure } = hear(text, e); return heard.kind === 'ask' && heard.about === 'try' ? { uci: heard.uci, fen: heard.fen, lead: heard.lead?.moves ?? [], from: heard.lead?.fen, sure } : { kind: heard.kind, sure }; };

describe('their move, and his answer to it', () => {
  it('in every way he may say it: the answer is looked up after their move', () => {
    for (const say of ['what if I answer a4 with a6', 'What if he plays a4 and I play a6?', 'what if i meet a4 with a6', 'if a4 then a6', 'after a4 can i play a6', 'can I play a6 after a4?', 'what about a6 against a4',
      'what if a4 a6', 'if he plays a4 i play a6', 'what if i reply to a4 with a6', 'and if he goes a4, can I go a6?', 'what happens if he pushes the pawn to a4 and i push a6', 'is it ok if I play a6 in reply to a4'])
      expect(asked(say), say).toEqual({ uci: 'a7a6', fen: A4, lead: ['a2a4'], from: AT, sure: true });
  });
  it('whatever board he looks at while he says it', () => {
    for (const fen of [BEFORE, AT, A4]) expect(asked('what if I answer a4 with a6', { ...why, sees: { fen } }), fen).toMatchObject({ uci: 'a7a6', fen: A4, sure: true });
  });
  it('"answer with a6", "answer that with a6": to what they play now', () => {
    for (const say of ['what if i answer with a6', 'can i answer that with a6', 'what if i reply with a6']) expect(asked(say), say).toEqual({ uci: 'a7a6', fen: A4, lead: ['a2a4'], from: AT, sure: true });
  });
  it('and his own move instead stays where it was', () => {
    for (const say of ['what if i play a6 instead', 'what about a6', 'he attacks my pawn, what if I play a6', 'he wants my pawn what if i play a6 instead']) expect(asked(say), say).toEqual({ uci: 'a7a6', fen: BEFORE, lead: [], from: undefined, sure: true });
  });
});

describe('his move first', () => {
  it('and then theirs', () => {
    for (const say of ['what if I play Nf6 and he takes on c4', 'can i play knight f6 and then he takes c4', 'what if nf6 bxc4', 'if I play knight to f6, can he take on c4?'])
      expect(asked(say), say).toEqual({ uci: 'f1c4', fen: NF6, lead: ['g8f6'], from: BEFORE, sure: true });
  });
  it('three moves: the last one is what he asks about', () => {
    expect(asked('what if he plays a4, i play a6 and he takes on b5')).toEqual({ uci: 'a4b5', fen: after(A4, 'a7a6'), lead: ['a2a4', 'a7a6'], from: AT, sure: true });
    // "he takes" alone may be the pawn or the bishop: for the coach's AI, with what was read so far
    expect(asked('what if he plays a4, i play a6 and he takes')).toMatchObject({ uci: 'a7a6', lead: ['a2a4'], sure: false });
  });
  it('"he takes, and I take back": the capture the lesson is about', () => {
    const m = moment(SLIPS.intoTake);
    expect(asked('what if he takes and I play king e2', { stage: 'why', me: 'white', m, sees: { fen: m.fenAfter, last: 'e5' } })).toMatchObject({ uci: 'e1e2', lead: ['d6e5'], sure: true });
  });
  it('two moves of his own in a row: only a guess', () => {
    const e: Ear = { ...why, me: 'white', m: { ...M, color: 'white' } };
    expect(asked('what if i play a4 then a6', e)).toMatchObject({ uci: 'a7a6', sure: false });
  });
});

it('when their move is not to be found, his answer to it is not looked up somewhere else', () => {
  expect(asked('what if I answer the check with a6')).toMatchObject({ sure: false });
  expect(asked('what if I answer the check with a6')).not.toHaveProperty('uci');
  // the pawn cannot go there, and ...a6 one move earlier is something else
  expect(asked('what if he plays knight d5 and i play a6')).not.toMatchObject({ fen: BEFORE });
});

describe('the answer names the moves that come first', () => {
  it('before what comes of it', () => {
    expect(led('After ...a6 they play axb5 and win a pawn.', { fen: AT, moves: ['a2a4'] })).toBe('After a4 and ...a6 they play axb5 and win a pawn.');
    expect(led('...a6 is fine, only a little weaker than ...c6.', { fen: AT, moves: ['a2a4'] })).toBe('After a4, ...a6 is fine, only a little weaker than ...c6.');
    expect(led('axb5 is the best move here.', { fen: AT, moves: ['a2a4', 'a7a6'] })).toBe('After a4 and ...a6, axb5 is the best move here.');
    expect(led('After axb5 you play ...axb5.', { fen: AT, moves: ['a2a4', 'a7a6'] })).toBe('After a4, ...a6 and axb5 you play ...axb5.');
    expect(led('Nf3.', { fen: AT, moves: [] })).toBe('Nf3.');
  });
  it('and the last of them is the move just played', () => {
    expect(lastOf({ fen: AT, moves: ['a2a4', 'a7a6'] })).toEqual({ fen: A4, uci: 'a7a6' });
    expect(lastOf({ fen: AT, moves: [] })).toBeUndefined();
  });
});
