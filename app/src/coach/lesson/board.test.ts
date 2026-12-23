import { describe, expect, it } from 'vitest';
import { moment, SLIPS } from '../brain/fixture';
import { begin, step, type Lesson, type LessonEvent, type LessonWords } from '../brain/lesson';
import { noMemory, talker } from '../brain/talk';
import type { WhatIf } from '../brain/whatIf';
import { arrowMove, arrowOwner, askView, problemOnly, stepAt, stepShapes, stepView } from './board';
import { toldSteps } from './useGameCoach';

const w: LessonWords = { talk: talker('straight', noMemory()), story: 'slip', good: null, habit: () => null };
const go = (l: Lesson, ...es: LessonEvent[]) => es.reduce((s, e) => step(s, e, w), l);
const prev = { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4' };
const threat = moment({ ...SLIPS.ignored, prev });
const take = moment(SLIPS.intoTake);
const chance = moment(SLIPS.freePiece);

describe('the reason at a stop in a game', () => {
  it('says what goes wrong and never names the better move: that one is his to find', () => {
    const better = (t: string) => /Better was/.test(t);
    for (const m of [take, threat]) {
      expect(m.why.steps.some((s) => better(s.text))).toBe(true);
      expect(problemOnly(m.why.steps).length).toBeGreaterThan(0);
      expect(toldSteps(m).some((s) => better(s.text) || s.arrows.some((a) => a.color === 'green'))).toBe(false);
    }
  });
  it('his own missed move is shown when he asks for it', () => {
    expect(toldSteps(chance)).toBe(chance.why.steps);
    expect(toldSteps(chance)[0].arrows).toEqual([{ from: 'c1', to: 'h6', color: 'green' }]);
  });
  it('each step has its own board, with nothing to move', () => {
    const after = toldSteps(take).find((s) => s.where === 'after')!;
    expect(stepView(take, after)).toMatchObject({ fen: take.fenAfter, last: ['f3', 'e5'], movable: 'none', shapes: stepShapes(after), tag: 'After your move' });
    const before = toldSteps(threat).find((s) => s.where === 'before')!;
    expect(stepView(threat, before)).toMatchObject({ fen: threat.fenBefore, last: ['h5', 'g4'], tag: 'Before your move' });
  });
});

describe('the board of a lesson, before the answer is out', () => {
  it('first: the position before his move, his move as an arrow, nothing to move', () => {
    expect(askView(go(begin([threat], w), { type: 'start' }))).toEqual({
      fen: threat.fenBefore, last: ['h5', 'g4'], movable: 'none', shapes: [{ orig: 'e1', dest: 'f1', brush: 'orange' }], highlights: [], tag: 'Before your move',
    });
  });
  it('"I was worried": their pieces move, on the position before his move', () => {
    expect(askView(go(begin([threat], w), { type: 'start' }, { type: 'mind', mind: 'fear' }))).toMatchObject({ movable: 'black', last: ['h5', 'g4'] });
  });
  it('"I wanted to win something": his pieces move, after his move', () => {
    const v = askView(go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'win' }))!;
    expect(v).toMatchObject({ movable: 'white', last: ['f3', 'e5'] });
    expect(v.fen.split(' ')[0]).toBe(take.fenAfter.split(' ')[0]);
  });
  it('the question: their reply, their threat, or his own better move', () => {
    const ask = (m: typeof take) => askView(go(begin([m], w), { type: 'start' }, { type: 'mind', mind: 'forgot' }))!;
    expect(ask(take)).toMatchObject({ fen: take.fenAfter, movable: 'black', last: ['f3', 'e5'], shapes: [], highlights: [] });
    expect(ask(threat)).toMatchObject({ movable: 'black', last: ['h5', 'g4'] });
    expect(ask(threat).fen.split(' ')[0]).toBe(threat.fenBefore.split(' ')[0]);
    expect(ask(chance)).toMatchObject({ fen: chance.fenBefore, movable: 'white' });
  });
  it('nothing moves while the engine looks; a hint lights one square', () => {
    const l = go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'forgot' });
    expect(askView(go(l, { type: 'checking' }))!.movable).toBe('none');
    expect(askView(go(l, { type: 'hint' }))!.highlights).toEqual([{ square: 'e5', color: 'green' }]);
  });
  it('the move he played stays on the board while the engine looks, and leaves nothing behind', () => {
    const l = go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'checking', uci: 'e8e7' });
    const v = askView(l)!;
    expect(v).toMatchObject({ movable: 'none', last: ['e8', 'e7'], shapes: [] });
    expect(v.fen).not.toBe(take.fenAfter);
    const after = go(l, { type: 'failed' });
    expect(after).not.toHaveProperty('sent');
    expect(askView(after)!.fen).toBe(take.fenAfter);
  });
  it('a wrong try is played, with the answer to it', () => {
    const l = go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'tried', found: { how: 'no', say: 'x', start: take.fenAfter, uci: 'e8e7', reply: { uci: 'e5f3', fen: '' } } });
    const v = askView(l)!;
    expect(v).toMatchObject({ movable: 'none', last: ['e8', 'e7'], shapes: [{ orig: 'e5', dest: 'f3', brush: 'green' }], tag: 'Your answer' });
    expect(askView(go(l, { type: 'again' }))!.fen).toBe(take.fenAfter);
  });
  it('"Test me": the made-up position with the move as an arrow and what changed lit, then the study board again', () => {
    const fen = take.fenBefore.replace('p', '1');
    const t: WhatIf = { fen, squares: ['d6'], say: 'I took their pawn on d6 off the board.', ask: 'safe', uci: 'f3e5', yes: true, why: 'x', line: [] };
    const l = go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: 'd6e5' }, { type: 'test', tests: [t] });
    expect(askView(l)).toEqual({ fen, movable: 'none', shapes: [{ orig: 'f3', dest: 'e5', brush: 'orange' }], highlights: [{ square: 'd6', color: 'yellow' }], tag: 'A made-up position' });
    // answered: he may move the pieces of the made-up position on the study board
    expect(askView(go(l, { type: 'guess', yes: false }))).toBeNull();
    expect(askView(go(l, { type: 'guess', yes: false }, { type: 'next' }))).toBeNull();
  });
  it('the study board takes over once the answer is out', () => {
    expect(askView(go(begin([take], w), { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: 'd6e5' }))).toBeNull();
    expect(askView(begin([take], w))).toBeNull();
  });
  it('an explanation step stands before or after his move, with its drawing', () => {
    const steps = take.why.steps;
    expect(steps.map(stepAt)).toEqual(steps.map((s) => (s.where === 'after' ? 1 : 0)));
    expect(stepShapes(steps.find((s) => s.arrows.length)!).length).toBeGreaterThan(0);
  });
});

describe('an arrow he draws is an answer', () => {
  it('from his piece: his move; from theirs: a move he is afraid of', () => {
    expect(arrowOwner(threat.fenBefore, 'f3', 'white')).toBe('mine');
    expect(arrowOwner(threat.fenBefore, 'g4', 'white')).toBe('theirs');
    expect(arrowOwner(threat.fenBefore, 'a1', 'white')).toBeNull();
  });
  it('only when the move is possible; a pawn on the last row becomes a queen', () => {
    expect(arrowMove(threat.fenBefore, 'f3', 'd4')).toBe('f3d4');
    expect(arrowMove(threat.fenBefore, 'f3', 'f4')).toBeNull();
    expect(arrowMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8')).toBe('a7a8q');
  });
});
