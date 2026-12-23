// His words as a step of the lesson: what the code lets through, what it doubts, and what it refuses. The sentences are the
// collection of the hearing rules (src/coach/brain/hear/phrases.*.json): written down by somebody else, each with its meaning.
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/coach/brain/hear/scenes';
import build from '../../src/coach/brain/hear/phrases.build.json';
import score from '../../src/coach/brain/hear/phrases.score.json';
import type { LessonStep, LessonTurn } from '../../src/coach/protocol';
import { playMove } from './check';
import { boardFor, replyBoard } from './lessonFacts';
import { readStep, type StepRead } from './lessonStep';
import { sceneAt } from './madeUp';

interface Means { kind: string; mind?: string; move?: string; on?: string; moves?: string[]; style?: string; then?: Means; yes?: boolean }
interface Phrase { id: string; at: string; text: string; means: Means; sure: string; or?: Means }
const PHRASES = [...build, ...score] as Phrase[];

/** The call a good reader would make for a sentence. */
function rightCall(p: Phrase, m = p.means): Record<string, unknown> | null {
  switch (m.kind) {
    case 'answer': return m.yes !== undefined ? { do: 'answer', yes: m.yes } : m.mind ? { do: 'answer', mind: m.mind, ...(m.move ? { [m.on === 'after' ? 'reply' : 'move']: m.move } : {}) } : { do: 'answer', move: m.move };
    case 'several': return { do: 'which' };
    case 'style': return { do: 'style', style: m.style };
    case 'undo': return { do: 'back' };
    case 'hint': case 'show': case 'skip': case 'next': case 'wait': case 'repeat': return { do: m.kind };
    default: return null;
  }
}
const step = (r: StepRead): LessonStep | null => (r.ok && 'step' in r ? r.step : null);

describe('the whole collection of spoken sentences', () => {
  const calls = PHRASES.flatMap((p) => { const c = rightCall(p); return c ? [{ p, c, x: sceneAt(p.at, p.means.kind === 'undo' ? { before: { open: 'mind', took: 'x' } } : {}) }] : []; });

  it('the right step goes through, almost always at the first try', () => {
    const doubted: string[] = [];
    for (const { p, c, x } of calls) {
      const r = readStep(c, x, p.text);
      if (!r.ok && !r.soft) {
        // a hint is only there when something is to be found
        expect([p.id, p.text, c.do]).toEqual([p.id, p.text, 'hint']);
        expect(x.open).not.toBe('find');
        continue;
      }
      if (!r.ok) {
        doubted.push(`${p.id} ${p.at} ${JSON.stringify(c)} "${p.text.slice(0, 120)}" ${r.why}`);
        expect(readStep(c, x, p.text, true).ok).toBe(true);
      }
    }
    if (process.env.STEP_SHOW) console.log(`${doubted.length} of ${calls.length}\n${doubted.join('\n')}`);
    expect(doubted.length / calls.length).toBeLessThan(0.05);
  });

  it('the move he had in mind goes along when he named it', () => {
    const named = calls.filter(({ c }) => c.mind && (c.move || c.reply));
    const lost = named.filter(({ p, c, x }) => { const s = step(readStep(c, x, p.text)); return !(s?.do === 'answer' && (s.uci || s.reply)); });
    if (process.env.STEP_SHOW) console.log(`${lost.length} of ${named.length}\n${lost.map(({ p, c }) => `${p.id} ${p.at} ${JSON.stringify(c)} "${p.text.slice(0, 160)}"`).join('\n')}`);
    expect(lost.length / named.length).toBeLessThan(0.12);
  });

  it('the coach cannot answer for him: the right move in the mouth of somebody who did not name it is sent back', () => {
    const others = PHRASES.filter((p) => p.at.endsWith('.find') && !['answer', 'several', 'undo'].includes(p.means.kind) && p.or?.kind !== 'answer');
    const through = others.filter((p) => {
      const x = sceneAt(p.at);
      const right = x.m.ask === 'move' ? x.m.best.uci : x.m.refutation[0];
      return readStep({ do: 'answer', move: playMove(boardFor(x)!.fen, right)!.san }, x, p.text).ok;
    });
    if (process.env.STEP_SHOW) console.log(`${through.length} of ${others.length}\n${through.map((p) => `${p.id} ${p.at} ${p.means.kind} "${p.text.slice(0, 160)}"`).join('\n')}`);
    expect(others.length).toBeGreaterThan(30);
    expect(through.length / others.length).toBeLessThan(0.1);
  });
});

describe('a move for the open question', () => {
  const find = (over: Partial<LessonTurn> = {}) => sceneAt('A.find', over);
  it('has to be possible on the board he looks at', () => {
    expect(step(readStep({ do: 'answer', move: 'Nxf7' }, find(), 'knight takes f7'))).toEqual({ do: 'answer', uci: 'g5f7' });
    expect(step(readStep({ do: 'answer', move: '...Nxf7 (knight takes pawn)' }, find(), 'knight takes f7'))).toEqual({ do: 'answer', uci: 'g5f7' });
    const bad = readStep({ do: 'answer', move: 'Bxf7+' }, find(), 'bishop takes f7', true);
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.why).toMatch(/opponent's turn/);
    expect(!bad.ok && bad.soft).toBeFalsy();
    expect(readStep({ do: 'answer' }, find(), 'knight takes f7', true).ok).toBe(false);
  });
  it('is not taken a second time after it was wrong', () => {
    const r = readStep({ do: 'answer', move: 'Bxd5' }, find({ tries: ['c4d5'] }), 'the bishop takes my knight', true);
    expect(!r.ok && r.why).toMatch(/already/);
  });
  it('is doubted when his words fit several, and accepted when the coach stays with it', () => {
    const r = readStep({ do: 'answer', move: 'Nxf7' }, find(), 'he takes a pawn');
    expect(r).toMatchObject({ ok: false, soft: true });
    expect(!r.ok && r.why).toContain('Nxh7');
    expect(readStep({ do: 'answer', move: 'Nxf7' }, find(), 'he takes a pawn', true).ok).toBe(true);
  });
  it('a short answer is read with what was said before', () => {
    const talk: LessonTurn['talk'] = [{ who: 'you', text: 'he takes a pawn' }, { who: 'coach', text: 'Which one, f7 or h7?' }];
    expect(readStep({ do: 'answer', move: 'Nxf7' }, find({ talk }), 'the one on f7').ok).toBe(true);
    expect(readStep({ do: 'answer', move: 'Nxf7' }, find({ talk: [{ who: 'coach', text: 'Do you mean the knight takes on f7?' }] }), 'yes').ok).toBe(true);
    expect(readStep({ do: 'answer', move: 'Nxf7' }, find({ talk: [{ who: 'coach', text: 'Do you want a hint?' }] }), 'yes').ok).toBe(false);
  });
});

describe('which one?', () => {
  it('the moves that fit go to the page, and it is asked in words when there are too many', () => {
    const x = sceneAt('A.find');
    expect(step(readStep({ do: 'which' }, x, 'he takes a pawn'))).toEqual({ do: 'which', moves: expect.arrayContaining(['g5f7', 'g5h7']) });
    expect(readStep({ do: 'which' }, x, 'something with the bishop')).toEqual({ ok: true, ask: 'Where does the bishop go?' });
    expect(readStep({ do: 'which' }, x, 'this one here')).toEqual({ ok: true, ask: 'Which piece, and where does it go?' });
  });
  it('one he has tried is not offered again', () => {
    expect(step(readStep({ do: 'which' }, sceneAt('A.find', { tries: ['g5h7'] }), 'he takes a pawn'))).toEqual({ do: 'which', moves: ['g5f7'] });
  });
});

describe('what he had in mind', () => {
  const mind = sceneAt('D.mind');
  it('needs one of the eight, and the move beside it is left out when it is not possible or not his', () => {
    expect(readStep({ do: 'answer' }, mind, 'x').ok).toBe(false);
    expect(readStep({ do: 'answer', mind: 'hungry' }, mind, 'x').ok).toBe(false);
    expect(step(readStep({ do: 'answer', mind: 'win' }, mind, 'free pawn'))).toEqual({ do: 'answer', mind: 'win' });
    expect(step(readStep({ do: 'answer', mind: 'win', move: 'Nxf7' }, mind, 'I wanted to take on f7 with the knight next'))).toEqual({ do: 'answer', mind: 'win', uci: 'e5f7' });
    // his bishop can take there too: which one he meant is asked on the page
    expect(step(readStep({ do: 'answer', mind: 'win', move: 'Nxf7' }, mind, 'I wanted to take on f7 next'))).toEqual({ do: 'answer', mind: 'win' });
    expect(step(readStep({ do: 'answer', mind: 'win', move: 'Nxf7' }, mind, 'free stuff'))).toEqual({ do: 'answer', mind: 'win' });
    expect(step(readStep({ do: 'answer', mind: 'win', move: 'Qxh8' }, mind, 'queen h8'))).toEqual({ do: 'answer', mind: 'win' });
    expect(step(readStep({ do: 'answer', mind: 'fast', move: 'Nxf7' }, mind, 'I was fast, knight f7'))).toEqual({ do: 'answer', mind: 'fast' });
  });
  it('the answer of theirs that he did not see goes along when it is one move', () => {
    expect(step(readStep({ do: 'answer', mind: 'unseen', reply: 'Qg5' }, mind, 'I didn\'t see queen g5'))).toEqual({ do: 'answer', mind: 'unseen', reply: 'd8g5' });
    expect(step(readStep({ do: 'answer', mind: 'win', reply: 'Qg5' }, mind, 'free pawn, but I didn\'t see queen g5'))).toEqual({ do: 'answer', mind: 'win', reply: 'd8g5' });
    expect(step(readStep({ do: 'answer', mind: 'unseen', reply: 'Qg5' }, mind, 'I didn\'t see it'))).toEqual({ do: 'answer', mind: 'unseen' });
  });
});

describe('steps that do not fit', () => {
  const why = (r: StepRead) => (r.ok ? '' : r.why);
  it('are sent back with what to do instead', () => {
    expect(why(readStep({ do: 'hint' }, sceneAt('A.mind'), 'hint please'))).toMatch(/no hint for this question/);
    expect(why(readStep({ do: 'test' }, sceneAt('A.find'), 'test me'))).toMatch(/after the answer/);
    expect(why(readStep({ do: 'back' }, sceneAt('A.mind'), 'no'))).toMatch(/nothing to take back/);
    expect(why(readStep({ do: 'answer', move: 'Nxf7' }, sceneAt('why'), 'knight f7'))).toMatch(/No question is open/);
    expect(why(readStep({ do: 'which' }, sceneAt('A.mind'), 'x'))).toMatch(/does not fit/);
    for (const odd of [undefined, null, 7, 'answer', [], {}, { do: 'dance' }, { do: 5 }]) expect(readStep(odd, sceneAt('A.find'), 'x').ok).toBe(false);
  });
  it('going on leaves an open question, and leaving goes on when none is open', () => {
    expect(step(readStep({ do: 'next' }, sceneAt('A.find'), 'go on'))).toEqual({ do: 'skip' });
    expect(step(readStep({ do: 'skip' }, sceneAt('why'), 'skip'))).toEqual({ do: 'next' });
    expect(step(readStep({ do: 'skip' }, sceneAt('A.mind', { open: null, hidden: true }), 'skip'))).toEqual({ do: 'next' });
  });
  it('the answer is shown only to somebody who asks for it', () => {
    const x = sceneAt('A.find');
    expect(readStep({ do: 'show' }, x, 'I dunno')).toMatchObject({ ok: false, soft: true });
    expect(readStep({ do: 'show' }, x, 'I dunno', true).ok).toBe(true);
    expect(readStep({ do: 'show' }, x, 'I dunno just tell me').ok).toBe(true);
    expect(readStep({ do: 'show' }, sceneAt('A.find', { talk: [{ who: 'coach', text: 'Shall I show you?' }] }), 'yes').ok).toBe(true);
    // once the answer is out it is no secret
    expect(readStep({ do: 'show' }, sceneAt('why'), 'how does it go on').ok).toBe(true);
  });
  it('a stop in a game that goes on has no "next" of its own', () => {
    const live = { ...sceneAt('why'), live: true };
    expect(readStep({ do: 'next' }, live, 'ok').ok).toBe(false);
    expect(readStep({ do: 'repeat' }, live, 'again').ok).toBe(true);
  });
  it('taking a move back is only there in a game that goes on, and it is his decision', () => {
    const live = { ...sceneAt('why'), live: true };
    expect(step(readStep({ do: 'takeBack' }, live, 'give me my knight back'))).toEqual({ do: 'takeBack' });
    expect(step(readStep({ do: 'keep' }, live, 'whatever, play on'))).toEqual({ do: 'keep' });
    expect(readStep({ do: 'takeBack' }, live, 'oh no')).toMatchObject({ ok: false, soft: true });
    expect(readStep({ do: 'takeBack' }, sceneAt('why', { talk: [{ who: 'coach', text: 'Do you want to take it back?' }] }), 'yes').ok).toBe(false);
    expect(step(readStep({ do: 'takeBack' }, { ...sceneAt('why', { talk: [{ who: 'coach', text: 'Do you want to take it back?' }] }), live: true }, 'yes'))).toEqual({ do: 'takeBack' });
    expect(readStep({ do: 'takeBack' }, sceneAt('why'), 'take it back').ok).toBe(false);
  });
  it('a move he names that the board forbids: he hears the reason, not only that it does not work', () => {
    expect(readStep({ do: 'answer', move: 'Bxf7' }, sceneAt('A.find'), 'bishop takes on f7')).toEqual({ ok: true, ask: 'Their bishop on c4 can\'t get to f7: your knight on d5 is in the way. Try another one.' });
  });
});

describe('the few words that go with a step', () => {
  const say = (r: StepRead) => (r.ok && 'step' in r ? r.say : 'refused');
  const mind = sceneAt('A.mind', { asked: 'What did you have in mind with ...Nxd5?' });
  it('stay when they are harmless', () => {
    expect(say(readStep({ do: 'answer', mind: 'win', say: 'Free stuff, I see.' }, mind, 'free pawn'))).toBe('Free stuff, I see.');
    expect(say(readStep({ do: 'wait', say: 'Take your time.' }, mind, 'wait'))).toBe('Take your time.');
    expect(say(readStep({ do: 'answer', mind: 'win', move: 'Qxg5', say: 'So Qxg5 was next.' }, mind, 'queen takes g5'))).toBe('So queen takes on g5 was next.');
  });
  it('go when they judge, tell, ask, or are too long; the step stays', () => {
    for (const s of ['Good idea!', 'You missed the fork.', 'What was your idea?', 'x'.repeat(200), 7, '', 'Look at f7.']) {
      expect([s, say(readStep({ do: 'answer', mind: 'win', say: s }, mind, 'free pawn'))]).toEqual([s, undefined]);
    }
    expect(say(readStep({ do: 'answer', move: 'Nxf7', say: 'Yes, that is it.' }, sceneAt('A.find'), 'knight takes f7'))).toBeUndefined();
  });
  it('are one sentence', () => {
    expect(say(readStep({ do: 'wait', say: 'Take your time. I am here. Look at f7.' }, mind, 'wait'))).toBe('Take your time.');
  });
});

it('the boards of the four positions are what the sentences were said about', () => {
  expect(boardFor(sceneAt('A.find'))!.fen).toBe(SCENES.A.fenAfter);
  expect(replyBoard(sceneAt('D.mind')).fen).toBe(SCENES.D.fenAfter);
});
