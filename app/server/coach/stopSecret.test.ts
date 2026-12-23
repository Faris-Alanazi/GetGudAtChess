// The game is stopped at his mistake. The better move is his to find: when may the coach name it, and what does it know before?
import { describe, expect, it } from 'vitest';
import { SLIPS, moment } from '../../src/coach/brain/fixture';
import { outMessage, type Scene } from './lessonFacts';
import { givesAway } from './playSecret';
import type { SaidLine } from './said';
import { stopOf } from './stopSecret';

/** His knight walked into a pawn; Nd4 was better, and Ng5 is about as good. */
const m = moment(SLIPS.intoTake, { lines: [{ uci: 'f3d4', win: 60 }, { uci: 'f3g5', win: 59 }, { uci: 'e1e2', win: 40 }] });
const at = (talk: SaidLine[] = [], over: Partial<Scene> = {}): Scene => ({
  m, live: true, open: null, later: [], turn: { ply: m.ply, i: 1, of: 1, style: 'straight', open: null, talk, fen: m.fenAfter }, ...over,
});
const you = (text: string): SaidLine => ({ who: 'you', text });
const coach = (text: string): SaidLine => ({ who: 'coach', text });
const facts = (x: Scene, words: string) => outMessage(x, words, stopOf(x, words)!);

describe('the better move at a stop', () => {
  it('is not in the facts until he may hear it, and neither are the moves that are as good', () => {
    for (const [x, words] of [[at(), 'oh no my knight'], [at(), 'what should I have played?'], [at([you('what was better'), coach('Look again.')]), 'why does he take it']] as const) {
      const says = facts(x, words);
      expect(says).not.toMatch(/Nd4|Ng5|d4\b/);
      expect(says).toContain('dxe5');   // what goes wrong is told
      expect(says).toMatch(/You have not been told it/);
      expect(stopOf(x, words)!.secret?.good).toEqual(['f3d4', 'f3g5']);
    }
  });

  it('asked for it once, he is sent back to look; asked twice, he hears it', () => {
    const once = stopOf(at(), 'what should I have played?')!;
    expect(once.note).toMatch(/first time/);
    expect(once.note).toMatch(/once more/);
    expect(once.own).toMatch(/Ask me once more/);
    const twice = stopOf(at([you('what should I have played?'), coach('Take your move back and look for it yourself first.')]), 'just tell me')!;
    expect(twice.secret).toBeNull();
    expect(twice.note).toMatch(/second time/);
    expect(twice.note).toContain('Nd4');
    expect(twice.note).toContain('Ng5');
    expect(twice.own).toBe('The better move was Nd4. Take yours back and play it.');
    // anything else he says is no wish for the move
    expect(stopOf(at([you('oh no'), you('why'), you('what was better')]), 'can he really take it')!.secret).not.toBeNull();
    expect(stopOf(at(), 'oh no')!.own).toBeUndefined();
  });

  it('named by the page or by him, it is no secret', () => {
    expect(stopOf(at([coach('The better move was Nd4. Take yours back and play it.')]), 'why')!).toMatchObject({ secret: null });
    const found = stopOf(at(), 'was knight d4 better?')!;
    expect(found.secret).toBeNull();
    expect(found.note).toMatch(/found it/);
    expect(found.own).toBeUndefined();
  });

  it('what went wrong may be said with every square in it, a move nobody has named may not', () => {
    const { secret } = stopOf(at(), 'oh no')!;
    for (const x of ['The pawn on d6 takes your knight.', 'Your knight on e5 has no protector.', 'You put the knight on e5, where a pawn takes it.', 'Look at what their pawns can take.', 'Take your move back and look for a safe square.']) expect([x, givesAway(x, secret!)]).toEqual([x, null]);
    for (const x of ['Knight to d4 was better.', 'The knight belongs on g5.', 'You could play Ng5.', 'King to e2 was possible.', 'The square d4 was free.']) expect([x, givesAway(x, secret!)]).not.toEqual([x, null]);
    // a move he has named may be talked about
    expect(givesAway('King to e2 leaves the knight where it is.', stopOf(at(), 'what about king e2')!.secret!)).toBeNull();
  });

  it('there is no secret in a saved game, nor where the better move was the question itself', () => {
    expect(stopOf(at([], { live: false }), 'why')).toBeNull();
    expect(stopOf(at([], { m: moment(SLIPS.fork) }), 'why')).toBeNull();
  });
});
