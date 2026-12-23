// The simplest things first: whoever says what stands on a button must be understood, at every moment.
import { describe, expect, it } from 'vitest';
import { moment, SLIPS } from '../fixture';
import { begin, step, type Lesson, type LessonWords } from '../lesson';
import { fearBoard, planBoard } from '../judge';
import type { LessonMoment } from '../moments';
import { MIND_SAYS, MINDS, noMemory, talker, type Mind } from '../talk';
import { TEST_ANSWERS, type TestAsk } from '../whatIf';
import { hear, type Ear } from './hear';
import { earOf } from './respond';
import { earAt, sanIn } from './scenes';
import { clausesOf } from './words';

const w: LessonWords = { talk: talker('straight', noMemory()), story: 'slip', good: null, habit: () => null };
const ALL = Object.values(SLIPS).map((s, k) => moment({ ...s, ply: 21 + 2 * k, spent: 3, clock: 300 }));
const at = (m: LessonMoment): Lesson => step(begin([m], w), { type: 'start' }, w);

describe('the words on the buttons', () => {
  it('"What did you have in mind?": all six, and the two that have no button', () => {
    for (const m of ALL) for (const mind of Object.keys(MIND_SAYS) as Mind[]) expect(hear(MIND_SAYS[mind], earOf(at(m))), `${MIND_SAYS[mind]} (${m.kind})`).toMatchObject({ sure: true, heard: { kind: 'mind', mind } });
  });
  it('typed in a hurry, without signs and capitals', () => {
    const l = at(ALL[0]);
    for (const { id, say } of MINDS) expect(hear(say.toLowerCase().replace(/['.,]/g, ''), earOf(l)), say).toMatchObject({ sure: true, heard: { kind: 'mind', mind: id } });
  });
  it('by their number', () => {
    const l = at(ALL[0]);
    expect(MINDS.map((_, k) => hear(String(k + 1), earOf(l)).heard)).toMatchObject(MINDS.map((x) => ({ kind: 'mind', mind: x.id })));
  });
  it('"Test me": both answers of every question', () => {
    for (const ask of Object.keys(TEST_ANSWERS) as TestAsk[]) for (const yes of [true, false]) {
      const said = TEST_ANSWERS[ask][yes ? 'yes' : 'no'];
      expect(hear(said, { stage: 'test', me: 'white', m: ALL[0], ask }), `${ask}: ${said}`).toMatchObject({ sure: true, heard: { kind: 'guess', yes } });
    }
  });
  it('the other buttons', () => {
    const find = { stage: 'find', me: 'white', m: ALL[0] } as const, why = { stage: 'why', me: 'white', m: ALL[0] } as const;
    for (const [say, what] of [['Give me a hint', 'hint'], ['Show me', 'show']] as const) expect(hear(say, find), say).toMatchObject({ sure: true, heard: { kind: 'do', what } });
    for (const [say, what] of [['Next', 'next'], ['Test me', 'test'], ['One more like it', 'more'], ['Show me the better move', 'better'], ['Tell me more', 'tell']] as const) expect(hear(say, why), say).toMatchObject({ sure: true, heard: { kind: 'do', what } });
    // he has understood it, and says so first
    for (const [say, what] of [['got it, next', 'next'], ['makes sense, go on', 'next'], ['thanks, next', 'next'], ['ok I get it now, let\'s continue', 'next'], ['got it, test me', 'test'],
      ['perfect, next mistake', 'skip'], ['show me the next one', 'skip'], ['ok I see, so what should I have played', 'better']] as const) expect(hear(say, why), say).toMatchObject({ sure: true, heard: { kind: 'do', what } });
    // and here he only says so, or asks something else
    expect(hear('I see nothing', why)).toMatchObject({ heard: { kind: 'unsure' } });
    expect(hear('got it but what about the pawn', why).heard.kind).not.toBe('do');
  });
});

it('a joining word is a whole word: "thought" has no "though" in it, "something" no "so"', () => {
  const cut = (t: string) => clausesOf(t).map((c) => [c.lead, c.words.join(' ')]);
  expect(cut('I thought it was something so I took it')).toEqual([['', 'i thought it was something'], ['so', 'i took it']]);
  expect(cut('some button, though')).toEqual([['', 'some button']]);
});

it('he asks for the answer before he has looked: a question, never taken for his answer', () => {
  for (const stage of ['mind', 'find'] as const) for (const say of ['what is the best move', 'What should I play?', 'what would you play here'])
    expect(hear(say, { stage, me: 'white', m: ALL[0] }), `${stage}: ${say}`).toEqual({ sure: true, heard: { kind: 'ask', about: 'better' } });
});

describe('another tone, and a question in the same breath', () => {
  const e: Ear = { stage: 'why', me: 'white', m: ALL[0] };
  it('both are heard, with a comma or without', () => {
    for (const [say, style, rest] of [['roast me, how am I doing in this game', 'roast', 'how am i doing in this game'], ['roast me how am i doing in this game', 'roast', 'how am i doing in this game'],
      ['why is that so bad, and no jokes please', 'straight', 'why is that so bad']] as const) expect(hear(say, e), say).toMatchObject({ sure: true, heard: { kind: 'style', style, rest: expect.stringContaining(rest) } });
  });
  it('only the tone', () => {
    for (const say of ['roast me', 'please be a bit nicer to me', 'no more jokes, just the facts']) expect(hear(say, e).heard, say).not.toHaveProperty('rest');
  });
  it('"be honest" with a question wants the truth, not another tone', () => {
    expect(hear('be honest with me, how bad was it', e)).toEqual({ sure: true, heard: { kind: 'ask', about: 'standing' } });
    expect(hear('who was better before that, be honest', e)).toMatchObject({ sure: true, heard: { kind: 'ask', about: 'standing' } });
    expect(hear('be honest', e)).toMatchObject({ sure: true, heard: { kind: 'style', style: 'straight' } });
  });
});

describe('"Which one do you mean?"', () => {
  // "take the pawn on e4" fits the bishop on g6 and the knight on c3
  const ear: Ear = { stage: 'mind', me: 'white', maybe: { moves: ['g6e4', 'c3e4'], fen: 'r1b2b1r/ppp3pp/3k2Bn/4n3/2q1p3/2N3Q1/PPPP1PPP/R1B1K2R w - - 0 1', words: 'take the pawn on e4' } };
  it('a piece, a square, a number or the whole move picks one of them', () => {
    for (const [say, uci] of [['Bxe4', 'g6e4'], ['bxe4', 'g6e4'], ['the knight', 'c3e4'], ['with the bishop', 'g6e4'], ['the one on c3', 'c3e4'], ['knight takes e4', 'c3e4'], ['g6e4', 'g6e4'], ['2', 'c3e4']] as const)
      expect(hear(say, ear), say).toEqual({ sure: true, heard: { kind: 'move', uci } });
  });
  it('another move written out never becomes one of them', () => {
    for (const say of ['Bxc4', 'bxc4', 'Nd5', 'Nb5+', 'Bh5', 'bishop to h5', 'knight d5']) expect(['g6e4', 'c3e4'], say).not.toContain((hear(say, ear).heard as { uci?: string }).uci);
  });
});

describe('"it" is what he spoke of a moment ago', () => {
  const fear = earAt('A.show_fear'), plan = earAt('A.show_plan');
  const feared = (text: string, said?: string) => { const { heard, sure } = hear(text, { ...fear, ...(said ? { said } : {}) }); return sure && heard.kind === 'move' ? sanIn(fearBoard(fear.m!)!, heard.uci) : heard.kind; };
  const wanted = (text: string, said?: string) => { const { heard, sure } = hear(text, { ...plan, ...(said ? { said } : {}) }); return sure && heard.kind === 'move' ? sanIn(planBoard(plan.m!)!, heard.uci) : heard.kind; };
  it('the piece he was worried about', () => {
    expect(feared('he eats it')).toBe('which');
    for (const said of ['I was worried about my knight on c6', 'my knight was under attack', 'my horse on see six was hanging']) expect(feared('he eats it', said), said).toBe('dxc6');
    // a square where nothing can be taken tells nothing, and neither does a piece of theirs
    for (const said of ['I was worried about f2', 'his bishop scared me']) expect(feared('he eats it', said), said).toBe('which');
  });
  it('the piece he wanted to win', () => {
    for (const said of ['I wanted to hit his knight on g5', 'I was after the knight']) expect(wanted('then I take it', said), said).toBe('Qxg5');
  });
});
