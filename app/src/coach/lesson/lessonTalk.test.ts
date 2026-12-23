// Whole conversations as they run in the app: he says things while the engine looks, while the coach's AI thinks, presses a button
// in between, and the AI fails. The lesson and its engine answers are real; the AI and the clock of the engine are made up.
import { describe, expect, it, vi } from 'vitest';
import { moment, SLIPS } from '../brain/fixture';
import { askBoard, type Found } from '../brain/judge';
import { begin, countedFrom, justSaid, momentNow, openKind, playing, step, stopAt, type Lesson, type LessonEvent, type LessonWords } from '../brain/lesson';
import { noMemory, talker, type Style } from '../brain/talk';
import type { CoachEvent, LessonStep, LessonTurn, SentenceDraw } from '../protocol';
import type { EngineLine } from '../../contracts/types';
import { AI_MS, LessonTalk, placeOf, tookOf, turnOf, type Busy, type TalkDeps } from './lessonTalk';

const TAKE = moment({ ...SLIPS.intoTake, ply: 21, spent: 3, clock: 300, prev: { fen: '3k4/8/3p4/8/8/5N2/8/4K3 b - - 0 1', uci: 'd8e8' } });
const THREAT = moment({ ...SLIPS.ignored, ply: 31, prev: { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4' } });
const say = (text: string, extra: object = {}): CoachEvent => ({ type: 'sentence', id: 'x', text, ...extra });
const does = (s: LessonStep, words?: string): CoachEvent => ({ type: 'action', action: { type: 'lesson', step: s, ...(words ? { say: words } : {}) } });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

/** `live`: not a lesson, a game that is being played. */
function app(moments = [TAKE, THREAT], ai?: (turn: LessonTurn, message: string, n: number) => CoachEvent[] | Error | Promise<CoachEvent[]>, live?: Lesson) {
  let style: Style = 'straight';
  const words = (): LessonWords => ({ talk: talker(style, noMemory()), story: 'slip', good: null, habit: () => null });
  let l: Lesson = live ?? begin(moments, words());
  const x = {
    get l() { return l; },
    turns: [] as LessonTurn[], news: [] as string[][], shown: [] as unknown[], drawn: [] as SentenceDraw[], pressed: [] as string[], busy: [] as Busy[], problems: [] as (string | null)[], quiet: 0, checked: [] as string[],
    verdict: { how: 'yes', say: '...dxe5. That wins a knight.', start: '', uci: 'd6e5' } as Found,
    engineMs: 5,
    /** Their winning chance after any move of his: 50 is as good as the best one. */
    theirs: 50,
    /** There is a Claude key, though the AI may be switched off. */
    key: !!ai,
    act(e: LessonEvent) {
      l = step(l, e, words());
      if (l.ahead) x.answer(l.ahead, 'ahead');
    },
    answer(uci: string, by: 'words' | 'ahead' = 'words') {
      x.checked.push(uci);
      x.act({ type: 'checking', uci, by });
      setTimeout(() => {
        if (!l.busy) return;
        if (l.stage === 'show') x.act({ type: 'shown', verdict: { thinking: 'empty', say: 'That does nothing.', start: momentNow(l)!.fenAfter, uci } });
        else x.act({ type: 'tried', found: { ...x.verdict, uci, start: askBoard(momentNow(l)!) } });
      }, x.engineMs);
    },
    /** The page of a game is wiped, or the coach stops it. */
    page(next: Lesson) { talk.hear(l.says); l = countedFrom(l.last ?? 0, next); },
    words,
    /** What was said since the start of this moment, his words marked with ">". */
    get talk() { return l.says.map((s) => (s.who === 'you' ? `> ${s.text}` : s.text)); },
    async until(ok: () => boolean, ms = 1500) { const end = Date.now() + ms; while (!ok() && Date.now() < end) await wait(5); expect(ok(), JSON.stringify(x.talk)).toBe(true); },
    async says(text: string) { const n = x.quiet; talk.say(text); await x.until(() => x.quiet > n); },
  };
  const deps: TalkDeps = {
    now: () => l, act: x.act, answer: (uci) => x.answer(uci), showMe: () => x.act({ type: 'showMe', answer: momentNow(l)!.refutation[0] ?? null }),
    pause: vi.fn(), goOn: vi.fn(), words, page: () => {
      const m = momentNow(l);
      return m ? { can: { gold: true, better: true, tell: true, takeBack: true, keep: true }, facts: {}, fen: m.fenAfter, sees: { fen: m.fenAfter, last: m.uci.slice(2, 4) } } : { can: { takeBack: true }, facts: {}, fen: START, sees: { fen: START } };
    },
    press: (b) => { x.pressed.push(b); }, setStyle: (s) => { style = s; },
    look: async (fen, o): Promise<EngineLine[]> => { void o; return fen.includes(' w ') ? [{ uci: 'e1e2', san: 'Ke2', win: 50, pv: ['e1e2'], depth: 20 } as EngineLine] : [{ uci: 'e8e7', san: 'Ke7', win: x.theirs, pv: ['e8e7'], depth: 20 } as EngineLine]; },
    show: (fen, moves) => { x.shown.push([fen, ...moves]); }, draw: (d) => { x.drawn.push(d); },
    ai: () => (ai ? async (message, turn, onEvent, signal, said) => {
      x.turns.push(turn!);
      x.news.push(said.map((s) => (s.who === 'you' ? `> ${s.text}` : s.text)));
      const got = await ai(turn!, message, x.turns.length);
      if (got instanceof Error) throw got;
      for (const e of got) { if (signal.aborted) throw new Error('aborted'); onEvent(e); }
      onEvent({ type: 'done' });
    } : null),
    hasKey: () => x.key, onBusy: (b) => { x.busy.push(b); }, onProblem: (p) => { x.problems.push(p); }, onQuiet: (n) => { x.quiet += n; },
  };
  const talk = new LessonTalk(deps);
  if (!live) x.act({ type: 'start' });
  return Object.assign(x, { talk_: talk, deps });
}

describe('by the rules alone', () => {
  it('his answer, his move, and on to the reason: three sentences of his and nothing pressed', async () => {
    const a = app();
    await a.says('i just moved too fast');
    expect(openKind(a.l)).toBe('reply');
    await a.says('the pawn takes my knight');
    expect(a.checked).toEqual(['d6e5']);
    expect(a.l.stage).toBe('why');
    expect(a.talk.at(-1)).toBe('Yes. ...dxe5. That wins a knight.');
    await a.says('next');
    expect(a.pressed).toEqual(['gold']);
  });
  it('what he says while the engine still looks is read when that is through', async () => {
    const a = app();
    a.engineMs = 120;
    a.verdict = { ...a.verdict, how: 'no', say: 'That does nothing.' };
    await a.says('no idea');
    a.talk_.say('king to e7');
    a.talk_.say('give me a hint');
    await a.until(() => a.quiet === 3);
    expect(a.checked).toEqual(['e8e7']);
    // his words stand there at once, the answers come in their order
    expect(a.talk.slice(-4)).toEqual(['> king to e7', '> give me a hint', 'No. That does nothing.', 'A hint: look at your knight on e5.']);
  });
  it('"what if": the engine looks, he hears what comes of it, and the board shows it', async () => {
    const a = app();
    await a.says('no idea');
    await a.says('dxe5');
    await a.says('what if i play Ke2 now');
    expect(a.busy).toContain('look');
    expect(a.shown).toHaveLength(1);
    expect(a.talk.at(-1)).toMatch(/Ke2/);
  });
  it('"what if he takes and I …": the answer names their move too, and the board plays all of it', async () => {
    const a = app();
    await a.says('no idea');
    await a.says('dxe5');
    await a.says('what if he takes and i play king e2');
    expect(a.talk.at(-1)).toBe('After ...dxe5, Ke2 is the best move here.');
    expect(a.shown).toEqual([[TAKE.fenAfter, 'd6e5', 'e1e2', 'e8e7']]);
  });
  it('"no idea, just show me the move": the answer comes at once', async () => {
    const a = app();
    await a.says('no idea, just show me the move');
    expect(a.l).toMatchObject({ stage: 'why', runs: [{ mind: 'none', found: 'shown' }, {}] });
    expect(a.talk.at(-1)).toMatch(/dxe5\.$/);
  });
  it('another way of talking, in the middle of it: the question stays', async () => {
    const a = app();
    await a.says('roast me');
    expect(openKind(a.l)).toBe('mind');
    expect(a.talk.at(-1)).toMatch(/^You asked for it\. /);
  });
  it('without a key he is asked, not guessed for', async () => {
    const a = app();
    await a.says('blub blub blub blub');
    expect(openKind(a.l)).toBe('mind');
    expect(a.talk.at(-1)).toMatch(/other words|didn't catch/);
    expect(a.problems).toEqual([]);
  });
});

describe('with the coach\'s AI', () => {
  const LONG = 'well you know my idea there was to put some pressure somewhere and my friend told me it is good, so that';
  it('is told where the lesson stands, and his words close the question', async () => {
    const a = app(undefined, () => [does({ do: 'answer', mind: 'plan' }, 'You wanted to put pressure on them.')]);
    await a.says(LONG);
    expect(a.turns[0]).toMatchObject({ ply: 21, i: 1, of: 2, style: 'straight', open: 'mind', asked: 'What did you have in mind with Ne5?' });
    // his newest words go along by themselves, not in the talk
    expect(JSON.stringify(a.turns[0].talk)).not.toMatch(/my friend/);
    expect(a.l.runs[0]).toMatchObject({ mind: 'plan', words: LONG });
    expect(openKind(a.l)).toBe('reply');
    expect(a.talk).toContain('You wanted to put pressure on them.');
    expect(a.busy).toEqual(['think', null]);
  });
  it('answers something else in a sentence, and his own question comes back', async () => {
    const a = app(undefined, () => [say('I like that story.')]);
    await a.says(LONG);
    expect(openKind(a.l)).toBe('mind');
    expect(a.talk.slice(-2)).toEqual(['I like that story.', 'So, what did you have in mind with Ne5?']);
  });
  it('he presses a button while it still thinks: that counts, and the late answer is dropped', async () => {
    let free: (e: CoachEvent[]) => void = () => {};
    const a = app(undefined, () => new Promise<CoachEvent[]>((r) => { free = r; }));
    a.talk_.say(LONG);
    await a.until(() => a.turns.length === 1);
    a.act({ type: 'mind', mind: 'fast' });
    free([does({ do: 'answer', mind: 'win' }, 'You wanted to win something.')]);
    await a.until(() => a.quiet === 1);
    expect(a.l.runs[0].mind).toBe('fast');
    expect(a.talk.join(' ')).not.toMatch(/win something/);
  });
  it('"that\'s not what I meant" in other words: the question is open again, and the same words are read once more', async () => {
    const a = app(undefined, (turn, _, n) => (n === 1 ? [does({ do: 'back' })] : [does({ do: 'answer', mind: 'safe' })]));
    await a.says('i wanted to win something');
    expect(a.l.was).toBeDefined();
    await a.says('hmm you put that in a strange way, for me it was all about my knight being fine over there on that spot');
    expect(a.turns[0].before).toEqual({ open: 'mind', asked: 'What did you have in mind with Ne5?', took: 'I wanted to win something' });
    expect(a.turns[1]).toMatchObject({ open: 'mind' });
    expect(a.turns[1].before).toBeUndefined();
    expect(a.l.runs[0].mind).toBe('safe');
  });
  it('fails: he hears why, the rules answer, and after two failures it is left alone', async () => {
    const a = app(undefined, () => new Error('Today\'s limit is reached.'));
    for (let i = 0; i < 3; i++) await a.says(LONG);
    expect(a.turns).toHaveLength(2);
    expect(a.problems).toEqual(['Today\'s limit is reached.', 'Today\'s limit is reached.']);
    expect(openKind(a.l)).toBe('mind');
    // a minute later it is asked again
    const later = Date.now() + 61_000;
    const real = Date.now.bind(Date), from = real();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => later + real() - from);
    try { await a.says(LONG); } finally { clock.mockRestore(); }
    expect(a.turns).toHaveLength(3);
  });
  it('he never says that there is no key when there is one', async () => {
    const ASK = 'is my king safe enough to open the middle?';
    const last = async (a: ReturnType<typeof app>) => { await a.says(ASK); return a.talk.at(-1); };
    expect(await last(app([], undefined, playing('white')))).toMatch(/without a Claude key/);
    expect(await last(app([], () => new Error('No answer.'), playing('white')))).toBe('I can\'t answer that one right now.');
    const off = app([], undefined, playing('white'));
    off.key = true;
    expect(await last(off)).toMatch(/while Claude is switched off/);
  });
  it('an answer that says nothing at all is as good as none', async () => {
    const a = app(undefined, () => []);
    await a.says('blub blub blub blub');
    expect(a.talk.at(-1)).toMatch(/other words|didn't catch/);
  });
  it('once the answer is out it explains, draws, and plays a line on the board', async () => {
    const d: SentenceDraw = { arrows: [{ from: 'd6', to: 'e5', color: 'red' }], squares: [], fens: [TAKE.fenAfter] };
    const a = app(undefined, () => [say('The pawn guards that square.', { draw: d }), { type: 'action', action: { type: 'show_line', startFen: TAKE.fenAfter, moves: [{ uci: 'd6e5', san: 'dxe5', fen: '' }] } }, say('Look at the board.')]);
    await a.says('no idea');
    await a.says('dxe5');
    await a.says('but explain to me please why this pawn is so very important for them over there and what I do about it');
    expect(a.turns.at(-1)).toMatchObject({ open: null });
    expect(a.turns.at(-1)!.hidden).toBeUndefined();
    expect(a.talk.slice(-2)).toEqual(['The pawn guards that square.', 'Look at the board.']);
    expect(a.drawn).toEqual([d]);
    expect(a.shown).toEqual([[TAKE.fenAfter, 'd6e5']]);
  });
  it('the board shows no reason: the page asks for one, and only the answer stands there', async () => {
    const a = app(undefined, (turn) => (turn.reason ? [say('From d4 the knight looks at both sides.')] : [say('Because of the pawn.')]));
    // the question is still open: nothing is asked, or it would be given away
    a.talk_.reason();
    await wait(80);
    expect(a.turns).toEqual([]);
    await a.says('no idea');
    await a.says('dxe5');
    const before = a.talk;
    a.talk_.reason();
    await a.until(() => a.talk.length > before.length);
    expect(a.turns.at(-1)).toMatchObject({ open: null, reason: true });
    expect(a.talk).toEqual([...before, 'From d4 the knight looks at both sides.']);
    // what he says meanwhile is dealt with after it, and the microphone hears of his own words only
    const n = a.quiet;
    a.talk_.reason();
    await a.says('but why is that so important to them over there, tell me more about it please');
    expect(a.talk.at(-1)).toBe('Because of the pawn.');
    expect(a.quiet).toBe(n + 1);
    expect(a.turns.at(-1)!.reason).toBeUndefined();
  });
  it('no reason to be had: nothing is said, and nothing is reported', async () => {
    for (const ai of [undefined, () => new Error('No answer.'), () => []] as Parameters<typeof app>[1][]) {
      const a = app(undefined, ai);
      a.act({ type: 'mind', mind: 'none' });
      a.act({ type: 'showMe', answer: 'd6e5' });
      const before = a.talk;
      a.talk_.reason();
      await wait(120);
      expect(a.l.stage).toBe('why');
      expect(a.talk).toEqual(before);
      expect(a.problems.filter(Boolean)).toEqual([]);
    }
  });
  it('"what if", and nothing is won or lost there: the AI says what the difference is, and the engine\'s line stands in when it cannot', async () => {
    const ask = 'what if i play Kd1 now';
    const out = (ai: Parameters<typeof app>[1], theirs: number) => {
      const a = app(undefined, ai);
      a.theirs = theirs;
      a.act({ type: 'mind', mind: 'none' });
      a.act({ type: 'showMe', answer: 'd6e5' });
      return a;
    };
    const a = out(() => [say('Then your king is far away from the pawns.')], 70);
    await a.says(ask);
    expect(a.talk.slice(-2)).toEqual([`> ${ask}`, 'Then your king is far away from the pawns.']);
    expect(a.shown).toEqual([]);
    const down = out(() => new Error('No answer.'), 70);
    await down.says(ask);
    expect(down.talk.at(-1)).toBe('Kd1 is weaker than Ke2. They answer ...Ke7: it brings their king closer to the middle. You\'re a little worse.');
    expect(down.shown).toHaveLength(1);
    // a move that is as good as the rest: why, only the AI can say
    const same = out(() => new Error('No answer.'), 50);
    await same.says(ask);
    expect(same.turns).toHaveLength(1);
    expect(same.talk.at(-1)).toMatch(/^Kd1 is about as good as anything else here\. They answer /);
    // the best move needs nobody to explain it
    const fine = out(() => [say('No.')], 50);
    await fine.says('what if i play Ke2 now');
    expect(fine.turns).toEqual([]);
    expect(fine.talk.at(-1)).toBe('Ke2 is the best move here.');
  });
  it('the AI has as long as it was told to think, and then the rules answer', async () => {
    vi.useFakeTimers();
    try {
      for (const effort of ['low', 'high', 'max', undefined] as const) {
        const a = app(undefined, () => []);
        a.deps.effort = () => effort;
        // it never answers; like the real one it stops when it is told to
        a.deps.ai = () => (_words, _turn, _onEvent, signal) => new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
        a.talk_.say(LONG);
        await vi.advanceTimersByTimeAsync(1000);
        expect(a.busy.at(-1)).toBe('think');
        await vi.advanceTimersByTimeAsync(AI_MS[effort ?? 'medium'] - 2000);
        expect(a.problems, `${effort}`).toEqual([]);
        await vi.advanceTimersByTimeAsync(2000);
        expect(a.problems.at(-1), `${effort}`).toBe('The coach\'s AI took too long.');
        a.talk_.end();
      }
    } finally {
      vi.useRealTimers();
    }
    expect(AI_MS.low).toBeLessThan(AI_MS.high);
    expect(AI_MS.high).toBeLessThan(AI_MS.max);
  });
  it('he leaves: nothing more happens', async () => {
    let free: (e: CoachEvent[]) => void = () => {};
    const a = app(undefined, () => new Promise<CoachEvent[]>((r) => { free = r; }));
    a.talk_.say(LONG);
    await a.until(() => a.turns.length === 1);
    a.talk_.end();
    const before = a.l;
    free([does({ do: 'answer', mind: 'win' })]);
    await wait(80);
    expect(a.l).toBe(before);
    expect(a.quiet).toBe(0);
  });
});

describe('while he plays a game with the coach', () => {
  const PLAN = 'what would be a good plan for me here with all of these pawns still at home';
  it('he can ask any time, and the AI hears once what the coach said by himself', async () => {
    const a = app([], () => [say('Bring your knights out first.')], playing('white', 'Play. I only speak when a move is a mistake.'));
    await a.says(PLAN);
    expect(a.turns).toEqual([null]);
    expect(a.news[0]).toEqual(['Play. I only speak when a move is a mistake.']);
    expect(a.talk.at(-1)).toBe('Bring your knights out first.');
    // answered by the rules: the AI has not heard this one
    await a.says('which color am i');
    a.page(playing('white'));
    await a.says(PLAN);
    expect(a.news[1]).toEqual(['> which color am i', 'You have the white pieces.']);
    expect(a.talk).toEqual([`> ${PLAN}`, 'Bring your knights out first.']);
  });
  it('a stop that is over is not forgotten: "why was that bad?" two moves later', async () => {
    const a = app([], () => [say('Their pawn could take it.')], playing('white'));
    a.page(stopAt(TAKE, a.words()));
    await a.says('take it back');
    expect(a.pressed).toEqual(['takeBack']);
    a.page(playing('white'));
    await a.says('explain to me once more please why my knight move was so bad over there');
    expect(a.news[0].join(' ')).toMatch(/look again before they answer|that move has a problem/i);
    expect(a.news[0]).toContain('> take it back');
  });
  it('after a long talk without the AI it hears the newest dozen lines, and the older ones never come later', async () => {
    const a = app([], () => [say('Bring your knights out first.')], playing('white', 'The first line of all.'));
    for (let i = 0; i < 9; i++) await a.says('which color am i');
    await a.says(PLAN);
    expect(a.news[0]).toHaveLength(12);
    expect(a.news[0]).not.toContain('The first line of all.');
    await a.says(PLAN);
    expect(a.news[1]).toEqual([]);
  });
  it('the coach stops the game while the AI still thinks: the late answer is dropped', async () => {
    let free: (e: CoachEvent[]) => void = () => {};
    const a = app([], () => new Promise<CoachEvent[]>((r) => { free = r; }), playing('white'));
    a.talk_.say(PLAN);
    await a.until(() => a.turns.length === 1);
    a.page(stopAt(TAKE, a.words()));
    free([say('Bring your knights out first.')]);
    await a.until(() => a.quiet === 1);
    expect(openKind(a.l)).toBe('reply');
    expect(a.talk.join(' ')).not.toMatch(/knights out/);
  });
  it('at a stop it is told where the game stands, like in a lesson', async () => {
    const a = app([], () => [say('I like that story.')], stopAt(TAKE, { talk: talker('straight', noMemory()), story: 'blow', good: null, habit: () => null }));
    await a.says('my friend told me that knights belong into the middle of the board and that you always say so too');
    expect(a.turns[0]).toMatchObject({ ply: 21, i: 1, of: 1, open: 'find' });
    expect(a.news[0]).toEqual([]);
    expect(openKind(a.l)).toBe('reply');
  });
  it('without a key the rules answer, and nothing is asked of a server', async () => {
    const a = app([], undefined, playing('white'));
    await a.says('what should i play');
    expect(a.talk.at(-1)).toMatch(/What can they do to you\?/);
    expect(a.problems).toEqual([]);
  });
});

describe('where the lesson stands', () => {
  it('only what he does moves it, not what is said', () => {
    const a = app();
    const at = placeOf(a.l);
    a.act({ type: 'said', text: 'hello' });
    a.act({ type: 'reply', text: 'Hello.' });
    a.act({ type: 'lost' });
    expect(placeOf(a.l)).toBe(at);
    a.act({ type: 'mind', mind: 'none' });
    expect(placeOf(a.l)).not.toBe(at);
  });
  it('what was understood, in words: a move, or that he is not sure', async () => {
    const a = app([THREAT]);
    await a.says('i was scared he takes my knight');
    expect(tookOf(a.l)).toBe('I was worried about something');
    // the way back stands under his answer, and only as long as nothing else was said
    expect(justSaid(a.l)).toBe(true);
    await a.says('thanks');
    expect(justSaid(a.l)).toBe(false);
    expect(turnOf(a.l, 'roast', a.l.moments[0].fenBefore)).toMatchObject({ i: 1, of: 1, style: 'roast', open: null, hidden: true });
  });
  it('at the end the coach reads the one question too, which the page shows in its own colour', () => {
    const a = app([THREAT]);
    for (const e of [{ type: 'mind', mind: 'none' }, { type: 'showMe', answer: null }, { type: 'next' }] as const) a.act(e);
    expect(a.l.stage).toBe('end');
    expect(a.l.says.at(-1)!.text).toMatch(/would have caught it:$/);
    expect(turnOf(a.l, 'straight', a.l.moments[0].fenAfter)!.talk.at(-1)!.text).toMatch(/would have caught it: Threat\? What can they do to me\?$/);
  });
});
