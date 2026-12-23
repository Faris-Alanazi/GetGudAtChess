import { describe, expect, it } from 'vitest';
import { moment, SLIPS } from './fixture';
import { askBoard } from './judge';
import { begin, dotsOf, ending, momentNow, questionOf, step, stopAt, testNow, triesUsed, type Lesson, type LessonEvent, type LessonWords } from './lesson';
import type { Found, ShownVerdict } from './judge';
import type { LessonMoment } from './moments';
import { recordOf } from './store';
import { noMemory, talker } from './talk';
import type { WhatIf } from './whatIf';

const words = (over: Partial<LessonWords> = {}): LessonWords => ({
  talk: talker('straight', noMemory()), story: 'slip', good: null, habit: () => null, ...over,
});
const M = {
  take: moment({ ...SLIPS.intoTake, ply: 21, spent: 3, clock: 300 }, { decided: true }),
  threat: moment({ ...SLIPS.ignored, ply: 31, prev: { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4' } }),
  chance: moment({ ...SLIPS.freePiece, ply: 41 }),
};
const play = (l: Lesson, w: LessonWords, ...es: LessonEvent[]) => es.reduce((s, e) => step(s, e, w), l);
const texts = (l: Lesson) => l.says.map((s) => s.text);
const yes = (m: LessonMoment, uci: string): Found => ({ how: 'yes', say: 'That wins a knight.', start: askBoard(m), uci });
const no = (m: LessonMoment, uci: string): Found => ({ how: 'no', say: 'After ...Ke7 you play Nf3 and nothing is lost.', start: askBoard(m), uci, reply: { uci: 'e5f3', fen: '' } });

describe('a lesson, step by step', () => {
  it('begins with how the game went, something good, and what comes', () => {
    const l = begin([M.take, M.chance], words({ good: { ply: 9, moveNumber: 5, san: 'Bb5', what: 'great' } }));
    expect(l.stage).toBe('hello');
    expect(texts(l)).toEqual(['You were winning this one, and it got away.', 'First the good: Bb5 at move 5 was a great move.', 'Two moments. You do the thinking, I check it.']);
    expect(dotsOf(l)).toEqual(['open', 'open']);
  });
  it('a game without mistakes says so and stops there', () => {
    const l = begin([], words({ story: 'draw' }));
    expect(texts(l)).toEqual(['No big mistakes in this game. Nothing to correct.']);
    expect(play(l, words(), { type: 'start' })).toBe(l);
  });
  it('a lost game without one costly move: how it went, and that there is nothing to stop at', () => {
    expect(texts(begin([], words({ story: 'time' })))).toEqual(['The position was fine. You lost on time.', 'There is no single move worth stopping at.']);
    expect(texts(begin([], words({ story: 'win' })))).toEqual(['No big mistakes in this game. Nothing to correct.']);
  });
  it('first asks what he had in mind, and tells nothing yet', () => {
    const w = words();
    const l = play(begin([M.take], w), w, { type: 'start' });
    expect(l.stage).toBe('mind');
    expect(texts(l)[0]).toBe('Move 11, the move that decided the game. You\'re better, a knight for a pawn up. You played Ne5.'.replace('a knight for a pawn up', 'ahead in material'));
    expect(texts(l)[1]).toBe('What did you have in mind with Ne5?');
    expect(texts(l).join(' ')).not.toMatch(/pawn takes|dxe5|safe/);
    expect(dotsOf(l)).toEqual(['now']);
  });
  it('names their last move', () => {
    const w = words();
    expect(texts(play(begin([M.threat], w), w, { type: 'start' }))[0]).toContain('They just played ...Bg4. You played Kf1.');
  });

  it('"I played fast": checked, then the question, then the reason', () => {
    const w = words();
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'fast' });
    expect(l.stage).toBe('find');
    expect(texts(l).slice(2)).toEqual(['I played fast', '3 seconds, with 5 minutes left. You had the time. Take it now.', 'It\'s their turn. What do they play?']);
    expect(l.runs[0]).toMatchObject({ mind: 'fast', thinking: 'rushed' });
    l = play(l, w, { type: 'checking' });
    expect(l.busy).toBe(true);
    l = play(l, w, { type: 'tried', found: yes(M.take, 'd6e5') });
    expect(l).toMatchObject({ stage: 'why', busy: false });
    expect(l.runs[0]).toMatchObject({ found: 'first', tries: ['d6e5'] });
    expect(texts(l).slice(-2)).toEqual(['...dxe5', 'Yes. That wins a knight.']);
  });

  it('"I was worried": he shows the move, hears what is true, and goes on when he is ready', () => {
    const w = words();
    const verdict: ShownVerdict = { thinking: 'imagined', say: '...Ke7 was no threat.', start: M.take.fenBefore.replace(' w ', ' b '), uci: 'e8e7', reply: { uci: 'f3d4', fen: '' } };
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'fear' });
    expect(l.stage).toBe('show');
    l = play(l, w, { type: 'checking' }, { type: 'shown', verdict });
    expect(l).toMatchObject({ stage: 'show', busy: false, demo: { uci: 'e8e7', reply: { uci: 'f3d4' } } });
    expect(l.runs[0].thinking).toBe('imagined');
    l = play(l, w, { type: 'next' });
    expect(l).toMatchObject({ stage: 'find', demo: null });
  });
  it('the engine did not answer: he is told, nothing is counted, and he can play it again', () => {
    const w = words();
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'safe' }, { type: 'checking' }, { type: 'failed' });
    expect(l).toMatchObject({ stage: 'find', busy: false, demo: null });
    expect(l.runs[0].tries).toEqual([]);
    expect(texts(l).at(-1)).toMatch(/didn't answer/);
    l = play(l, w, { type: 'failed' });
    expect(texts(l).filter((t) => /didn't answer/.test(t))).toHaveLength(1);
  });
  it('a move that is not possible there is asked again; "I\'m not sure" goes on', () => {
    const w = words();
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'win' }, { type: 'checking' }, { type: 'shown', verdict: null });
    expect(l).toMatchObject({ stage: 'show', busy: false });
    l = play(l, w, { type: 'next' });
    expect(l.stage).toBe('show');
    l = play(l, w, { type: 'notSure' });
    expect(l.stage).toBe('find');
    expect(l.runs[0].thinking).toBeUndefined();
  });

  it('wrong tries: each gets its answer, the second a hint, after the third the coach shows it', () => {
    const w = words();
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'safe' });
    expect(l.runs[0].thinking).toBe('not_checked');
    l = play(l, w, { type: 'tried', found: no(M.take, 'e8e7') });
    expect(l).toMatchObject({ stage: 'find', demo: { uci: 'e8e7', good: false } });
    expect(texts(l).at(-1)).toBe('No. After ...Ke7 you play Nf3 and nothing is lost.');
    l = play(l, w, { type: 'again' });
    expect(l.demo).toBeNull();
    l = play(l, w, { type: 'tried', found: no(M.take, 'e8d7') });
    expect(texts(l).at(-1)).toBe('A hint: look at your knight on e5.');
    expect(triesUsed(l)).toBe(false);
    l = play(l, w, { type: 'tried', found: no(M.take, 'e8f8') });
    expect(triesUsed(l)).toBe(true);
    l = play(l, w, { type: 'showMe', answer: 'd6e5' });
    expect(l.stage).toBe('why');
    expect(l.runs[0].found).toBe('shown');
    expect(texts(l).at(-1)).toBe('Three tries are enough. Look. ...dxe5.');
  });
  it('a hint first makes it "later", not "first"', () => {
    const w = words();
    const l = play(begin([M.chance], w), w, { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'hint' }, { type: 'hint' }, { type: 'tried', found: yes(M.chance, 'c1h6') });
    expect(l.runs[0]).toMatchObject({ hint: true, found: 'later' });
    expect(texts(l).filter((t) => t.startsWith('A hint'))).toEqual(['A hint: your bishop on c1 moves.']);
  });

  it('nearly no time on the clock: he is not asked what he was thinking', () => {
    const w = words();
    const l = play(begin([moment({ ...SLIPS.intoTake, spent: 2, clock: 3 })], w), w, { type: 'start' });
    expect(l.stage).toBe('find');
    expect(texts(l)[1]).toContain('You had 5 seconds left here');
    expect(l.runs[0].thinking).toBe('clock');
  });
  it('a slip that only shows many moves later is explained at once', () => {
    const w = words();
    const l = play(begin([moment({ ...SLIPS.mate, depthPlies: 9 })], w), w, { type: 'start' }, { type: 'mind', mind: 'none' });
    expect(l.stage).toBe('why');
    expect(l.runs[0].found).toBeUndefined();
    expect(texts(l).at(-1)).toContain('Nobody finds this one at the board');
  });

  it('the joke only in the roast, how often it happens in every style', () => {
    const habit: LessonWords['habit'] = (_, again) => ({ n: 12, games: 100, first: false, again });
    const w = words({ habit });
    const go: LessonEvent[] = [{ type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'tried', found: yes(M.take, 'd6e5') }];
    const plain = play(begin([M.take], w), w, ...go);
    expect(plain.joke).toBeUndefined();
    expect(plain.habit).toBe('This happened 12 times in your last 100 games.');
    const r = words({ habit, talk: talker('roast', noMemory()) });
    const roast = play(begin([M.take], r), r, ...go);
    expect(roast.joke).toContain('knight');
    expect(roast.habit).toContain('At this point it\'s an opening.');
  });
  it('the same kind of mistake twice in one game is said', () => {
    const w = words({ habit: (_, again) => ({ n: 12, games: 100, first: false, again }) });
    const two = [M.take, moment({ ...SLIPS.intoTake, ply: 51 })];
    const l = play(begin(two, w), w, { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: null }, { type: 'next' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: null });
    expect(l.habit).toBe('That\'s the second time in this game.');
  });

  it('"One more like it" comes on top: no question about his plan, and it does not count at the end', () => {
    const w = words();
    let l = play(begin([M.take], w), w, { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'tried', found: yes(M.take, 'd6e5') });
    l = play(l, w, { type: 'more', moment: moment({ ...SLIPS.intoTake, ply: 61 }) });
    expect(l).toMatchObject({ stage: 'find', i: 1 });
    expect(texts(l)[0]).toMatch(/^One more like it, from another of your games\. Move 31\./);
    l = play(l, w, { type: 'showMe', answer: 'd6e5' }, { type: 'next' });
    expect(l.stage).toBe('end');
    expect(ending(l)).toMatchObject({ asked: 1, found: 1, of: 1 });
  });
});

describe('a stop in a game he plays with the coach', () => {
  const w = words();
  it('his move let something happen: the question comes at once, on the board after his move', () => {
    const l = stopAt(M.take, w);
    expect(l).toMatchObject({ stage: 'find', i: 0, busy: false, demo: null });
    expect(texts(l)).toHaveLength(2);
    expect(play(l, w, { type: 'tried', found: yes(M.take, 'd6e5') })).toMatchObject({ stage: 'why', runs: [{ found: 'first' }] });
  });
  it('his own better move is not asked there: he takes his move back and finds it in the game', () => {
    for (const m of [M.chance, moment(SLIPS.quiet)]) {
      const l = stopAt(m, w);
      expect(l.stage).toBe('find');
      expect(texts(l)).toHaveLength(1);
      expect(texts(l)[0]).not.toContain(m.best.san);
      expect(play(l, w, { type: 'showMe', answer: m.best.uci })).toMatchObject({ stage: 'why', runs: [{ found: 'shown' }] });
    }
  });
  it('what nobody sees at the board is told at once', () => {
    expect(stopAt(moment({ ...SLIPS.mate, depthPlies: 9 }), w).stage).toBe('why');
  });
});

describe('the end', () => {
  const w = words();
  const through = (ms: LessonMoment[], minds: ('safe' | 'fast' | 'none')[], found: boolean[]) => {
    let l = play(begin(ms, w), w, { type: 'start' });
    ms.forEach((m, k) => {
      l = play(l, w, { type: 'mind', mind: minds[k] });
      l = found[k] ? play(l, w, { type: 'tried', found: yes(m, m.ask === 'move' ? m.best.uci : 'd6e5') }) : play(l, w, { type: 'showMe', answer: null });
      l = play(l, w, { type: 'next' });
    });
    return l;
  };
  it('what he found, how he was thinking, and the one question that catches the most', () => {
    const l = through([M.take, moment({ ...SLIPS.intoTake, ply: 33 }), M.chance], ['safe', 'safe', 'none'], [true, false, true]);
    expect(l).toMatchObject({ stage: 'end', over: true });
    expect(texts(l)).toEqual([
      'You found two of three yourself.',
      'Twice: you said it was safe, and it wasn\'t. Don\'t feel it, check it: what can they take, and what can they check?',
      'This question would have caught two of the three:',
    ]);
    expect(ending(l)).toEqual({ asked: 3, found: 2, of: 3, question: { line: 'threat', safe: true, n: 2 }, thinking: { kind: 'not_checked', n: 2 }, practise: 'safe.into_take' });
  });
  it('three different mistakes: no single question is claimed', () => {
    const l = through([M.take, M.threat, M.chance], ['none', 'none', 'none'], [true, true, true]);
    expect(ending(l).question).toBeNull();
    expect(texts(l)[0]).toBe('You found all three. So you can see it. You need to look.');
  });
  it('any moment can be opened again, and "next" leads back to the end', () => {
    const l = through([M.take, M.chance], ['safe', 'safe'], [true, true]);
    const again = play(l, w, { type: 'goto', i: 0 });
    expect(again).toMatchObject({ stage: 'why', i: 0 });
    expect(momentNow(again)).toBe(M.take);
    expect(play(again, w, { type: 'next' }).stage).toBe('end');
  });
  it('a safe move is not blamed for "I thought it was safe"', () => {
    const l = play(begin([M.chance], w), w, { type: 'start' }, { type: 'mind', mind: 'safe' });
    expect(l.runs[0].thinking).toBeUndefined();
    expect(texts(l).at(-2)).toBe('It was safe. But you could have done more.');
  });
});

it('the question that catches a mistake', () => {
  expect(questionOf(M.take)).toEqual({ line: 'threat', safe: true });
  expect(questionOf(M.threat)).toEqual({ line: 'threat', safe: false });
  expect(questionOf(M.chance)).toEqual({ line: 'chance', safe: false });
  expect(questionOf({ kind: 'better' })).toEqual({ line: 'better', safe: false });
});

it('an event that does not belong to the step changes nothing', () => {
  const w = words();
  const l = begin([M.take], w);
  for (const e of [{ type: 'next' }, { type: 'hint' }, { type: 'again' }, { type: 'checking' }, { type: 'mind', mind: 'win' }, { type: 'goto', i: 0 }] as LessonEvent[]) expect(step(l, e, w)).toBe(l);
});

describe('"Test me"', () => {
  const t = (yes: boolean, say: string): WhatIf => ({ fen: M.take.fenBefore, squares: ['d6'], say, ask: 'safe', uci: 'f3e5', yes, why: yes ? 'The best they have is ...Ke7, and you lose nothing.' : 'They play ...dxe5 and win a knight.', line: ['d6e5'] });
  const list = [t(true, 'I took their pawn on d6 off the board.'), t(false, 'I gave you a pawn on d4.')];
  const atWhy = (w: LessonWords) => play(begin([M.take, M.chance], w), w, { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: 'd6e5' });

  it('one changed position after the other, then back to the reason', () => {
    const w = words();
    let l = play(atWhy(w), w, { type: 'test', tests: list });
    expect(l.stage).toBe('test');
    expect(testNow(l)).toBe(list[0]);
    expect(texts(l)).toEqual(['I change one thing on the board. Look again.', 'I took their pawn on d6 off the board. Is Ne5 safe now?']);
    // before he has answered nothing goes on
    expect(play(l, w, { type: 'next' })).toBe(l);

    l = play(l, w, { type: 'guess', yes: true });
    expect(texts(l).slice(2)).toEqual(['Yes, it\'s safe', 'Right. The best they have is ...Ke7, and you lose nothing.']);
    expect(l.says.at(-1)!.tone).toBe('good');
    // one answer each
    expect(play(l, w, { type: 'guess', yes: false })).toBe(l);
    expect(l.runs[0].tests).toBeUndefined();

    l = play(l, w, { type: 'next' });
    expect(texts(l)).toEqual(['I gave you a pawn on d4. Is Ne5 safe now?']);
    l = play(l, w, { type: 'guess', yes: true });
    expect(texts(l).slice(1)).toEqual(['Yes, it\'s safe', 'Wrong. They play ...dxe5 and win a knight.', 'One of two right. Look at the reason once more.']);
    expect(l.says[2].tone).toBe('bad');
    expect(l.runs[0].tests).toEqual({ right: 1, of: 2 });

    l = play(l, w, { type: 'next' });
    expect(l).toMatchObject({ stage: 'why', i: 0, says: [] });
    expect(l.test).toBeUndefined();
    // and the lesson goes on where it was
    expect(momentNow(play(l, w, { type: 'next' }))).toBe(M.chance);
  });
  it('a single one is not summed up', () => {
    const w = words();
    const l = play(atWhy(w), w, { type: 'test', tests: list.slice(0, 1) }, { type: 'guess', yes: false });
    expect(texts(l).at(-1)).toBe('Wrong. The best they have is ...Ke7, and you lose nothing.');
    expect(l.runs[0].tests).toEqual({ right: 0, of: 1 });
  });
  it('only at the reason, and only when there is one', () => {
    const w = words();
    const l = atWhy(w);
    expect(play(l, w, { type: 'test', tests: [] })).toBe(l);
    const start = begin([M.take], w);
    expect(play(start, w, { type: 'test', tests: list })).toBe(start);
    expect(play(l, w, { type: 'guess', yes: true })).toBe(l);
  });
  it('is kept with the lesson', () => {
    const w = words();
    const l = play(atWhy(w), w, { type: 'test', tests: list }, { type: 'guess', yes: true }, { type: 'next' }, { type: 'guess', yes: false }, { type: 'next' });
    expect(recordOf(l, 'g', 'straight', 5).runs[0]).toMatchObject({ ply: 21, found: 'shown', tests: { right: 2, of: 2 } });
  });
});
