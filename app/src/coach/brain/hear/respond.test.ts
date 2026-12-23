// Whole conversations: he says something, the ears read it, the lesson moves or stays. What the page does by itself (the
// engine's look, the buttons once the reason is out) is only written down here.
import { describe, expect, it } from 'vitest';
import { moment, SLIPS } from '../fixture';
import { askBoard, type Found, type ShownVerdict } from '../judge';
import { begin, momentNow, moveTold, openKind, playing, step, stopAt, testNow, type Lesson, type LessonEvent, type LessonWords } from '../lesson';
import type { LessonMoment } from '../moments';
import { recordOf } from '../store';
import { noMemory, talker, type Style } from '../talk';
import type { WhatIf } from '../whatIf';
import { hear } from './hear';
import { earOf, heardOf, respond, type Doing, type Page } from './respond';
import { sure } from './types';

const words = (style: Style = 'straight'): LessonWords => ({ talk: talker(style, noMemory()), story: 'slip', good: null, habit: () => null });
const TAKE = moment({ ...SLIPS.intoTake, ply: 21, spent: 3, clock: 300, prev: { fen: '3k4/8/3p4/8/8/5N2/8/4K3 b - - 0 1', uci: 'd8e8' } });
const THREAT = moment({ ...SLIPS.ignored, ply: 31, prev: { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4' } });
const CHANCE = moment({ ...SLIPS.freePiece, ply: 41 });
const TEST: WhatIf = { fen: '4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', squares: ['d6'], say: 'I took their pawn on d6 off the board.', ask: 'safe', uci: 'f3e5', yes: true, why: 'Nothing takes it now.', line: ['e8e7'] };

class Talk {
  l: Lesson;
  w = words();
  /** What the page had to do. */
  did: string[] = [];
  ai = false;
  can: Page['can'] = { tell: true, better: true, more: true, test: true, practise: true };
  /** The board he sees, when it is not the one of the question. */
  board?: string;
  facts: Page['facts'] = {};
  constructor(...ms: LessonMoment[]) { this.l = begin(ms, this.w); this.act({ type: 'start' }); }
  act(e: LessonEvent) { this.l = step(this.l, e, this.w); if (this.l.ahead) { this.did.push(`check ${this.l.ahead}`); this.act({ type: 'checking', uci: this.l.ahead, by: 'ahead' }); } return this; }
  do(ds: Doing[], text: string) {
    for (const d of ds) {
      if ('act' in d) this.act(d.act);
      else if ('answer' in d) { this.did.push(`check ${d.answer}`); this.act({ type: 'checking', uci: d.answer, by: 'words' }); }
      else if ('showMe' in d) { this.did.push('showMe'); this.act({ type: 'showMe', answer: 'd6e5' }); }
      else if ('page' in d) this.did.push(d.page);
      else if ('style' in d) { this.w = words(d.style); this.act({ type: 'reply', text: this.w.talk.styleNow(), back: true }); }
      else if ('look' in d) this.did.push(`look ${d.look.uci}`);
      else if ('again' in d) this.hear(d.again);
      else { this.did.push('ai'); void text; }
    }
  }
  private hear(text: string) {
    const page: Page = { ai: this.ai, can: this.can, last: this.l.says.filter((s) => s.who === 'coach').at(-1)?.text, facts: this.facts, fen: this.board ?? askBoard(momentNow(this.l)!) };
    this.do(respond(hear(text, earOf(this.l, this.board ? { fen: this.board } : undefined)), text, this.l, this.w, page), text);
  }
  say(text: string) { this.act({ type: 'said', text }); this.hear(text); return this; }
  /** What was said since his last words. */
  get back(): string[] { const at = this.l.says.map((s) => s.who).lastIndexOf('you'); return this.l.says.slice(at + 1).map((s) => s.text); }
  get open() { return openKind(this.l); }
}
const yes = (m: LessonMoment, uci: string): Found => ({ how: 'yes', say: '...dxe5. That wins a knight.', start: askBoard(m), uci });
const no = (m: LessonMoment, uci: string): Found => ({ how: 'no', say: 'After ...Ke7 you play Nf3 and nothing is lost.', start: askBoard(m), uci, reply: { uci: 'e5f3', fen: '' } });

describe('"What did you have in mind?": his words are the answer, and the question goes away', () => {
  it('the same as a button would do, in his words', () => {
    const t = new Talk(TAKE).say('i just moved too fast');
    expect(t.open).toBe('reply');
    expect(t.l.runs[0]).toMatchObject({ mind: 'fast', words: 'i just moved too fast', thinking: 'rushed' });
    // his words stand there once, and the coach's answer to them comes before the next question
    expect(t.l.says.filter((s) => s.who === 'you').map((s) => s.text)).toEqual(['i just moved too fast']);
    expect(t.back).toEqual(['3 seconds, with 5 minutes left. You had the time. Take it now.', 'It\'s their turn. What do they play?']);
  });
  it('an answer and "show me" in one breath: both are done, and nothing is asked in between', () => {
    const t = new Talk(TAKE).say('no idea, just show me the move');
    expect(t.did).toEqual(['showMe']);
    expect(t.l).toMatchObject({ stage: 'why', runs: [{ mind: 'none', words: 'no idea, just show me the move', thinking: 'no_plan', found: 'shown' }] });
    expect(t.back).toEqual(['Honest answer. Then the position has to tell you what to do.', expect.stringMatching(/^(This is it|Here)\. \.\.\.dxe5\.$/)]);
    // a plan, or a worry: he is not asked to show it first
    expect(new Talk(THREAT).say('i was scared of the bishop, show me').l).toMatchObject({ stage: 'why', runs: [{ mind: 'fear', found: 'shown' }] });
    // only "show me": the same, without an answer
    const u = new Talk(TAKE).say('show me');
    expect(u.back).toHaveLength(2);
    expect(u.l).toMatchObject({ stage: 'why', runs: [{ found: 'shown' }] });
    expect(u.l.runs[0].mind).toBeUndefined();
  });
  it('an answer and "give me a hint", or "next one"', () => {
    const t = new Talk(TAKE).say('i just moved too fast, give me a hint');
    expect(t.l).toMatchObject({ stage: 'find', runs: [{ mind: 'fast', hint: true }] });
    expect(t.back.at(-1)).toMatch(/^A hint: /);
    const u = new Talk(TAKE, CHANCE).say('i just moved too fast, next one');
    expect(u.l).toMatchObject({ stage: 'mind', i: 1, runs: [{ mind: 'fast' }, {}] });
  });
  it('a worry with its move: he is not asked to show it, it is checked at once', () => {
    const t = new Talk(THREAT).say('i was scared he takes my knight');
    expect(t.l.runs[0].mind).toBe('fear');
    expect(t.did).toEqual(['check g4f3']);
    expect(t.l).toMatchObject({ stage: 'show', busy: true, sent: 'g4f3' });
    expect(t.back).toEqual([]);
    const v: ShownVerdict = { thinking: 'half_stopped', say: 'You were right to worry.', start: THREAT.fenBefore, uci: 'g4f3' };
    t.act({ type: 'shown', verdict: v });
    // the move is in his words already: it is not written once more
    expect(t.l.says.slice(-2).map((s) => s.text)).toEqual(['i was scared he takes my knight', 'You were right to worry.']);
  });
  it('his worry has its verdict, and nothing is asked just now: a piece or a move he names is meant for the question that comes', () => {
    /** The knight on h6 is free; he played his king, worried about ...Nf5. */
    const told = (m: LessonMoment, uci: string) => {
      const t = new Talk(m).act({ type: 'mind', mind: 'fear', words: 'x', said: true }).act({ type: 'checking', uci, by: 'words' });
      return t.act({ type: 'shown', verdict: { thinking: 'imagined', say: 'That was no threat.', start: m.fenBefore, uci } });
    };
    const t = told(CHANCE, 'h6f5');
    expect(t.l).toMatchObject({ stage: 'show', demo: { uci: 'h6f5' } });
    expect(t.open).toBeNull();
    t.say('just tell me if it is the king, yes or no');
    expect(t.open).toBe('move');
    // first what he asked, then the question of the coach
    expect(t.back).toEqual(['Not the king. I have another piece in mind.', 'There was something here for you. Find it.']);
    expect(t.l.silent).toBeUndefined();
    // the right piece: where it goes is the next question, and the other one is not asked on top
    const b = told(CHANCE, 'h6f5').say('is it the bishop');
    expect(b.back).toEqual(['The bishop, yes. Where does it go?']);
    expect(b.say('takes the knight').did).toEqual(['check c1h6']);
    // his better move, before anybody asked for it
    const m = told(CHANCE, 'h6f5').say('bishop takes h6');
    expect(m.did).toEqual(['check c1h6']);
    m.act({ type: 'tried', found: { how: 'yes', say: 'Bxh6. It wins a knight.', start: CHANCE.fenBefore, uci: 'c1h6' } });
    expect(m.l).toMatchObject({ stage: 'why', runs: [{ mind: 'fear', found: 'first' }] });
    expect(m.back.join(' ')).not.toMatch(/\?/);
    // the AI has understood a move that can only be played on the next board
    const a = told(CHANCE, 'h6f5');
    a.do(respond(sure(heardOf({ do: 'answer', uci: 'c1h6' }, a.l)), 'grab the horsey over there', a.l, a.w, { ai: false, can: {}, facts: {}, fen: '' }), '');
    expect(a.did).toEqual(['check c1h6']);
    expect(a.l.stage).toBe('find');
    // another move of theirs that he was worried about is still that
    const w = told(CHANCE, 'h6f5').say('and king to e7');
    expect(w.l.stage).toBe('show');
    // too deep to ask: he hears what happened, and the AI reads his words with that on the table
    const deep = { ...CHANCE, ask: null };
    const d = told(deep, 'h6f5');
    d.ai = true;
    d.say('is it the king?');
    expect(d.l.stage).toBe('why');
    expect(d.did).toEqual(['ai']);
  });
  it('what he did not see is the answer to the next question: that one is not asked', () => {
    const t = new Talk(TAKE).say('i didnt see that he takes my knight with the pawn');
    expect(t.l.runs[0]).toMatchObject({ mind: 'unseen', missed: 'd6e5', thinking: 'not_seen' });
    expect(t.did).toEqual(['check d6e5']);
    expect(t.back.join(' ')).not.toMatch(/What do they play/);
    t.act({ type: 'tried', found: yes(TAKE, 'd6e5') });
    expect(t.l.stage).toBe('why');
    expect(t.l.says.at(-1)!.text).toBe('That was it. ...dxe5. That wins a knight.');
    expect(t.l.runs[0].found).toBe('first');
  });
  it('and when it was something else, the question comes after all, and it was no wrong try', () => {
    const t = new Talk(TAKE);
    t.act({ type: 'mind', mind: 'unseen', words: 'x', said: true, missed: 'e8e7' }).act({ type: 'tried', found: no(TAKE, 'e8e7') });
    expect(t.open).toBe('reply');
    expect(t.l.runs[0].tries).toEqual([]);
    expect(t.l.says.at(-1)!.text).toMatch(/What do they play\?|find their move/);
    expect(t.l.silent).toBeUndefined();
  });
  it('he does not remember, or does not want to say', () => {
    expect(new Talk(TAKE).say('i dont remember').l.runs[0]).toMatchObject({ mind: 'forgot', words: 'i dont remember' });
    expect(new Talk(TAKE).say('no idea').l.runs[0]).toMatchObject({ mind: 'none', words: 'no idea' });
    const t = new Talk(TAKE).say('next');
    expect(t.open).toBe('reply');
    expect(t.l.runs[0].mind).toBeUndefined();
  });
});

describe('anything else leaves the question open', () => {
  it('a question of his: it is answered, and the coach comes back to his own', () => {
    const t = new Talk(TAKE).say('what is a pin?');
    expect(t.open).toBe('mind');
    expect(t.back).toHaveLength(1);
    expect(t.back[0]).toMatch(/^A pin: .* So, what did you have in mind with Ne5\?$/);
    expect(t.l.runs[0].mind).toBeUndefined();
  });
  it('time to think with a wrong try on the board: the question is back, and nothing happens by itself', () => {
    const t = new Talk(TAKE).say('no idea').say('king to e7');
    t.act({ type: 'tried', found: no(TAKE, 'e8e7') });
    expect(t.l.demo).not.toBeNull();
    t.say('wait');
    expect(t.l.demo).toBeNull();
    expect(t.open).toBe('reply');
  });
  it('"that\'s not what I meant" is about his last answer: once the talk has gone on after the reason, nothing is taken back', () => {
    const t = new Talk(TAKE).say('i was scared of the pawn');
    t.act({ type: 'mind', mind: 'none' });
    const why = { ...t.l, stage: 'why' as const, was: t.l };
    t.l = why;
    t.act({ type: 'reply', text: 'A pin: a piece can\'t move.' });
    expect(t.l.was).toBeUndefined();
    t.say('that\'s not what i meant');
    expect(t.l.stage).toBe('why');
    expect(t.back.every((x) => x.length > 0)).toBe(true);
  });
  it('time to think: he waits, and says nothing more', () => {
    const t = new Talk(TAKE).say('wait a second');
    expect(t.open).toBe('mind');
    expect(t.back).toEqual(['Take your time.']);
  });
  it('small talk', () => {
    const t = new Talk(TAKE).say('haha');
    expect(t.open).toBe('mind');
    expect(t.back[0]).toMatch(/^Good that you can laugh about it\. .*Ne5\?$/);
  });
  it('"What do you mean?": in other words', () => {
    const t = new Talk(TAKE).say('what do you mean');
    expect(t.open).toBe('mind');
    expect(t.back[0]).toMatch(/^I want to know what you were thinking/);
    expect(t.say('hint please').back[0]).toMatch(/there is no wrong answer/);
  });
  it('another tone, from the next word on', () => {
    const t = new Talk(TAKE).say('roast me');
    expect(t.w.talk.style).toBe('roast');
    expect(t.open).toBe('mind');
    expect(t.back[0]).toMatch(/^You asked for it\./);
  });
  it('what he is to find out himself is never told, whatever he asks', () => {
    for (const x of ['what should i have played', 'why was it bad', 'how often does this happen to me', 'what happened next']) {
      const t = new Talk(TAKE).say(x);
      expect(t.open, x).toBe('mind');
      expect(t.back.join(' '), x).not.toMatch(/dxe5|pawn|takes|Nd4/);
      const f = new Talk(TAKE);
      f.act({ type: 'mind', mind: 'forgot' }).say(x);
      expect(f.open, x).toBe('reply');
      expect(f.back.join(' '), x).not.toMatch(/dxe5|pawn|takes|Nd4/);
    }
  });
});

describe('what the rules do not get', () => {
  const odd = 'the thing with the other one was kind of there from before you know what i am saying about it all';
  it('without a key: he is asked to say it differently, then told what always works', () => {
    const t = new Talk(TAKE).say(odd);
    expect(t.open).toBe('mind');
    expect(t.did).toEqual([]);
    expect(t.back).toEqual(['I didn\'t get that. Say it in other words.']);
    expect(t.say(odd).back).toEqual(['I still don\'t get it. Press one of the answers below, that always works.']);
    // something it got in between: counted from the start again
    expect(t.say('wait').say(odd).back).toEqual(['I didn\'t catch that. Once more?']);
  });
  it('with a key: the coach\'s AI reads it, and the question stays open meanwhile', () => {
    const t = new Talk(TAKE);
    t.ai = true;
    t.say(odd);
    expect(t.did).toEqual(['ai']);
    expect(t.open).toBe('mind');
    expect(t.back).toEqual([]);
  });
  it('a guess is asked, never taken: "Do you mean this?"', () => {
    const t = new Talk(TAKE);
    t.do(respond({ heard: { kind: 'mind', mind: 'fear' }, sure: false }, 'long story', t.l, t.w, { ai: false, can: {}, facts: {}, fen: '' }), 'long story');
    expect(t.open).toBe('mind');
    expect(t.l.maybe).toMatchObject({ minds: ['fear'], words: 'long story' });
    t.say('yes');
    expect(t.l.runs[0]).toMatchObject({ mind: 'fear', words: 'long story' });
    expect(t.l.maybe).toBeUndefined();
  });
});

describe('a move on the board, said in words', () => {
  const at = (m: LessonMoment) => new Talk(m).act({ type: 'mind', mind: 'forgot' });
  it('is played and checked, and written once', () => {
    const t = at(TAKE).say('the pawn takes the knight');
    expect(t.did).toEqual(['check d6e5']);
    t.act({ type: 'tried', found: yes(TAKE, 'd6e5') });
    expect(t.l.stage).toBe('why');
    expect(t.l.says.filter((s) => s.who === 'you').at(-1)!.text).toBe('the pawn takes the knight');
  });
  it('while a wrong try is on the board: the board goes back first', () => {
    const t = at(TAKE).act({ type: 'checking', uci: 'e8e7' }).act({ type: 'tried', found: no(TAKE, 'e8e7') });
    expect(t.l.demo).not.toBeNull();
    t.say('pawn takes e5');
    expect(t.did).toEqual(['check d6e5']);
    expect(t.l.busy).toBe(true);
  });
  it('that cannot be played', () => {
    const t = at(TAKE).say('rook to h8');
    expect(t.open).toBe('reply');
    expect(t.back).toEqual(['They have no rook left on the board. Try another one.']);
    // with their turn on the board, a reason would be about the wrong knight
    expect(at(TAKE).say('what if my knight takes on h8').back[0]).not.toMatch(/no knight/);
  });
  it('only the piece: right or not, he hears it, and what he says next is about that piece', () => {
    const t = at(TAKE).say('is it the pawn?');
    expect(t.back).toEqual(['The pawn, yes. Where does it go?']);
    expect(t.say('it takes the knight').did).toEqual(['check d6e5']);
    const k = at(TAKE).say('just tell me if its the king, yes or no');
    expect(k.back).toEqual(['Not the king. I have another piece in mind.']);
    expect(k.open).toBe('reply');
    // where it goes, told by its neighbour: the bishop is only the place
    const b = at(CHANCE).say('the bishop');
    expect(b.back).toEqual(['The bishop, yes. Where does it go?']);
    expect(b.l.maybe).toMatchObject({ piece: 'b' });
    expect(at(CHANCE).say('my bishop').back).toEqual(['The bishop, yes. Where does it go?']);
  });
  it('a question about a piece is no answer', () => {
    const t = at(TAKE);
    t.ai = true;
    expect(t.say('why though, what does the king do there').did).toEqual(['ai']);
    expect(at(TAKE).say('what about the pawn').back).toEqual(['The pawn, yes. Where does it go?']);
  });
  it('a hint, then the piece again, then "show me"', () => {
    const t = at(CHANCE).say('give me a hint');
    expect(t.back).toEqual(['A hint: your bishop on c1 moves.']);
    expect(t.say('another hint').back[0]).toMatch(/Look at c1 again\. If you'd rather see it, say "show me"\.$/);
    t.say('show me');
    expect(t.did).toEqual(['showMe']);
    expect(t.l.stage).toBe('why');
  });
  it('"I don\'t know": first a hint, then the answer', () => {
    const t = at(CHANCE).say('i dont know');
    expect(t.back[0]).toMatch(/^A hint/);
    expect(t.open).toBe('move');
    t.say('i dont know');
    expect(t.l.stage).toBe('why');
  });
  it('he asks for the answer in other words: a hint is offered, and "yes" takes it', () => {
    const t = at(CHANCE).say('what is the best move');
    expect(t.open).toBe('move');
    expect(t.l.maybe?.hint).toBe(true);
    t.say('yes please');
    expect(t.back[0]).toMatch(/^A hint/);
  });
  it('only the piece: where does it go?', () => {
    const t = at(CHANCE).say('the bishop');
    expect(t.back).toEqual(['The bishop, yes. Where does it go?']);
    expect(at(CHANCE).say('the king').back).toEqual(['Not the king. I have another piece in mind.']);
  });
  it('more than one fits: he picks one', () => {
    const t = at(CHANCE);
    t.do(respond({ heard: { kind: 'which', moves: ['c1h6', 'c1g5'] }, sure: true }, 'bishop up', t.l, t.w, { ai: false, can: {}, facts: {}, fen: '' }), 'bishop up');
    expect(t.l.maybe).toMatchObject({ moves: ['c1h6', 'c1g5'], at: t.l.last });
    t.say('the first one');
    expect(t.did).toEqual(['check c1h6']);
  });
  it('skip: the next moment, on an empty page', () => {
    const t = new Talk(TAKE, CHANCE).act({ type: 'mind', mind: 'forgot' }).say('skip this one');
    expect(t.l).toMatchObject({ i: 1, stage: 'mind' });
    expect(t.l.says.every((s) => s.who === 'coach')).toBe(true);
    expect(t.say('skip').l.stage).toBe('end');
  });
});

describe('"That\'s not what I meant"', () => {
  it('brings the question back, with everything that was said still there', () => {
    const t = new Talk(TAKE).say('i thought it was safe');
    expect(t.open).toBe('reply');
    const n = t.l.says.length;
    t.say('no thats not what i meant');
    expect(t.open).toBe('mind');
    expect(t.l.runs[0].mind).toBeUndefined();
    expect(t.l.says.length).toBeGreaterThan(n);
    expect(t.back[0]).toMatch(/^My mistake\. .*Ne5\?$/);
    // once: there is nothing before that
    expect(t.l.was).toBeUndefined();
  });
  it('with what he meant in the same breath', () => {
    const t = new Talk(TAKE).say('i thought it was safe').say('no i meant i played too fast');
    expect(t.l.runs[0]).toMatchObject({ mind: 'fast' });
    expect(t.open).toBe('reply');
    expect(t.l.says.map((s) => s.text)).toContain('My mistake.');
  });
  it('after a move the coach understood wrongly', () => {
    const t = new Talk(TAKE).act({ type: 'mind', mind: 'forgot' }).say('pawn takes e5');
    t.act({ type: 'tried', found: no(TAKE, 'e8e7') });
    expect(t.l.runs[0].tries).toHaveLength(1);
    t.say('thats not what i meant');
    expect(t.l.runs[0].tries).toHaveLength(0);
    expect(t.open).toBe('reply');
  });
  it('not after a button: he pressed it himself', () => {
    const t = new Talk(TAKE).act({ type: 'mind', mind: 'safe' });
    expect(t.l.was).toBeUndefined();
    expect(earOf(t.l).undo).toBeUndefined();
  });
  it('and not once the answer is out', () => {
    const t = new Talk(TAKE).act({ type: 'mind', mind: 'forgot' }).say('pawn takes e5').act({ type: 'tried', found: yes(TAKE, 'd6e5') });
    expect(t.l.stage).toBe('why');
    expect(t.l.was).toBeUndefined();
  });
});

describe('once the reason is out', () => {
  const out = () => new Talk(TAKE, CHANCE).act({ type: 'mind', mind: 'forgot' }).act({ type: 'showMe', answer: 'd6e5' });
  it('what he says presses the button that does it', () => {
    for (const [x, does] of [['next', 'gold'], ['ok', 'gold'], ['test me', 'test'], ['one more', 'more'], ['tell me more', 'tell'], ['what should i have played', 'better'], ['can i practise this', 'practise']] as const) {
      expect(out().say(x).did, x).toEqual([does]);
    }
  });
  it('and when the page has none, he hears it', () => {
    const t = out();
    t.can = {};
    expect(t.say('test me').back).toEqual(['I have no test for this one.']);
    expect(t.say('one more').back).toEqual(['I found no other one like it in your games.']);
    expect(t.did).toEqual([]);
  });
  it('a move of his own is looked up', () => {
    expect(out().say('what if i play Nd4').did).toEqual(['look f3d4']);
  });
  it('a move with a "why" beside it: he wants to know something else about it', () => {
    const did = (x: string, ai: boolean) => { const t = out(); t.ai = ai; return t.say(x).did; };
    for (const x of ['wait, I can play Nd4. why is it only a pawn?', 'why is it only a pawn if I play Nd4', 'and if I play Nd4, how come that is better?']) {
      expect(did(x, true), x).toEqual(['ai']);
      // without the AI the move is looked up: better than nothing
      expect(did(x, false), x).toEqual(['look f3d4']);
    }
    for (const x of ['why not Nd4?', 'why can\'t I play Nd4?', 'why is Nd4 bad?', 'I play Nd4, why not?']) expect(did(x, true), x).toEqual(['look f3d4']);
  });
  it('a question the rules know nothing about: the AI, or the truth', () => {
    const t = out();
    t.ai = true;
    expect(t.say('how would a grandmaster think about this position?').did).toEqual(['ai']);
    const u = out();
    u.say('how would a grandmaster think about this position?');
    expect(u.back[0]).toMatch(/too hard for me without a Claude key/);
  });
  it('what is said now stands below the reason', () => {
    const t = out();
    const told = t.l.told!;
    expect(told).toBe(t.l.last);
    t.say('what is a fork?');
    expect(t.l.says.filter((s) => s.id > told).map((s) => s.who)).toEqual(['you', 'coach']);
    expect(t.act({ type: 'next' }).l.told).toBeUndefined();
  });
});

describe('"Test me", answered in words', () => {
  const test = () => new Talk(TAKE).act({ type: 'mind', mind: 'forgot' }).act({ type: 'showMe', answer: 'd6e5' }).act({ type: 'test', tests: [TEST] });
  it('yes or no closes it', () => {
    const t = test().say('yes its safe now');
    expect(t.l.test).toMatchObject({ said: true, right: 1 });
    expect(t.l.says.filter((s) => s.who === 'you').map((s) => s.text)).toEqual(['yes its safe now']);
  });
  it('no answer, no result', () => {
    const t = test().say('i dont know');
    expect(t.open).toBe('test');
    expect(t.back).toEqual(['Take a guess. Yes or no?']);
    expect(t.say('what did you change?').back[0]).toBe('I took their pawn on d6 off the board. Is Ne5 safe now?');
  });
  it('what he learned stays: the lines go on being counted on an empty page', () => {
    const t = test();
    const ids = t.l.says.map((s) => s.id);
    t.say('yes').act({ type: 'next' }).say('what is a pin?');
    expect(t.l.stage).toBe('why');
    expect(t.l.says.every((s) => !ids.includes(s.id))).toBe(true);
    expect(testNow(t.l)).toBeUndefined();
  });
});

/** A game with the coach: stopped at a move of his, or going on. */
function game(at: LessonMoment | null, board = START): Talk {
  const t = new Talk(TAKE);
  t.l = at ? stopAt(at, t.w) : playing('white');
  t.can = at ? { takeBack: true, keep: true, tell: true } : { takeBack: true };
  if (!at) t.board = board;
  return t;
}
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const THEIRS = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('a game with the coach is stopped', () => {
  it('his words do what the two buttons do', () => {
    for (const s of ['take it back', 'ok take my move back', 'undo', 'let me try something else', 'oh no ok give me my knight back', 'can I have my queen back please', 'put it back']) expect(game(TAKE).say(s).did, s).toEqual(['takeBack']);
    for (const s of ['keep it', 'i keep my move', 'play on anyway', 'dont take it back']) expect(game(TAKE).say(s).did, s).toEqual(['keep']);
    expect(game(TAKE).say('i resign this game').did).toEqual(['resign']);
  });
  it('a plan for later that cannot be played right now goes to the AI; without a key he hears that it cannot', () => {
    const t = game(TAKE);
    t.ai = true;
    expect(t.say('what if my knight takes on f7').did).toEqual(['ai']);
    expect(game(TAKE).say('what if my knight takes on h8').back[0]).toMatch(/isn't possible|can't/);
  });
  it('"go on" may mean both: he is asked', () => {
    const t = game(TAKE).say('go on');
    expect(t.did).toEqual([]);
    expect(t.back[0]).toMatch(/take your move back, or keep it/i);
  });
  it('the move he names is his answer, and "I give up" shows it', () => {
    expect(game(TAKE).say('the pawn takes my knight').did).toEqual(['check d6e5']);
    expect(game(TAKE).say('i give up').did).toEqual(['showMe']);
    expect(game(TAKE).say('i give up this game').did).toEqual(['resign']);
  });
  it('the better move: once he is to look himself, the second time he hears it', () => {
    const t = game(TAKE).say('what is the best move');
    expect(t.back[0]).toMatch(/Ask me once more/);
    expect(moveTold(t.l)).toBe(false);
    t.say('what is the best move?');
    expect(t.back).toEqual(['The better move was Nd4. Take yours back and play it.']);
    expect(moveTold(t.l)).toBe(true);
    // the question on the board is still his to answer
    expect(t.open).toBe('reply');
    expect(t.did).toEqual([]);
  });
  it('where the better move is the question, the second time shows it with its reason', () => {
    const t = game(CHANCE).say('what is the best move');
    expect(t.open).toBe('move');
    t.say('tell me the best move');
    expect(t.did).toEqual(['showMe']);
    expect(t.l.stage).toBe('why');
    expect(moveTold(t.l)).toBe(true);
    // it is out: asked again he hears it at once
    expect(t.say('what should i have played').back[0]).toMatch(/^The better move was .*\. Take yours back and play it\.$/);
  });
  it('tests and more of the same are for later', () => {
    const t = game(TAKE).say('test me');
    expect(t.back[0]).toMatch(/^That's for after the game\. Now we play\./);
    expect(t.open).toBe('reply');
  });
});

describe('a game with the coach goes on', () => {
  it('a move he names is never played on a guess: "yes", or the same move once more, plays it', () => {
    const t = game(null).say('knight to f3');
    expect(t.did).toEqual([]);
    expect(t.back).toEqual(['Shall I play Nf3? If something is wrong with it, I tell you at once.']);
    expect(t.l.maybe).toMatchObject({ moves: ['g1f3'], fen: START });
    expect(t.say('yes').did).toEqual(['check g1f3']);
    expect(game(null).say('nf3').say('Nf3').did).toEqual(['check g1f3']);
    expect(game(null).say('what if i play Nf3').say('play it').did).toEqual(['check g1f3']);
  });
  it('a question about a move is answered by the AI; without a key he may at least play it', () => {
    const did = (x: string, ai: boolean) => { const t = game(null); t.ai = ai; return t.say(x); };
    for (const s of ['where should my knight go, to f3 or h3?', 'why not d4, doesnt that block something', 'can I play knight f3 here?', 'is d4 a good idea', 'what do you think about knight f3', 'should I push the pawn to e4']) {
      expect(did(s, true).did, s).toEqual(['ai']);
      expect(did(s, false).l.maybe?.moves?.length, s).toBeGreaterThan(0);
    }
    // the move alone, also with the question mark that speech to text likes to put there
    for (const s of ['knight f3', 'knight to f3?', 'let\'s play d4', 'ok d4 then', 'I take the pawn to e4']) expect(did(s, true).l.maybe?.moves?.length, s).toBe(1);
  });
  it('"no" leaves everything as it is, and on another board the "yes" is worth nothing', () => {
    const t = game(null).say('knight to f3').say('no');
    expect(t.did).toEqual([]);
    expect(t.back).toEqual(['Take your time.']);
    const u = game(null).say('knight to f3');
    u.board = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    u.say('knight to f3');
    expect(u.did).toEqual([]);
  });
  it('two knights can go there: he is asked which one', () => {
    const t = game(null, '4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1').say('knight to d2');
    expect(t.l.maybe?.moves?.sort()).toEqual(['b1d2', 'f3d2']);
    expect(t.say('the one on b1').did).toEqual(['check b1d2']);
  });
  it('a move that cannot be played: he hears that at once, and asked why, the AI may tell', () => {
    expect(game(null).say('queen takes f7').did).toEqual([]);
    expect(game(null).say('queen takes f7').back).toEqual(['Your queen on d1 can\'t get to f7 in one move. Try another one.']);
    // asked with "what about" and without a key: the reason is the answer
    const PINNED = '4k3/8/8/4q3/8/8/4N3/4K3 w - - 0 1';
    for (const s of ['knight to f4', 'what about knight to f4?', 'can i play knight f4']) expect(game(null, PINNED).say(s).back, s).toEqual(['Your knight on e2 is pinned: it stands between your king and their queen on e5, so it can\'t go there. Try another one.']);
    const t = game(null);
    t.ai = true;
    expect(t.say('why cant my queen take on f7?').did).toEqual(['ai']);
  });
  it('it is their turn: nothing is played for them', () => {
    const t = game(null, THEIRS).say('pawn to e5');
    expect(t.did).toEqual([]);
    expect(t.back).toEqual(['It\'s their turn now. Let\'s see what they do first.']);
  });
  it('take back, and resign; without a move there is nothing to take back', () => {
    expect(game(null).say('can i take that back').did).toEqual(['takeBack']);
    expect(game(null).say('i give up').did).toEqual(['resign']);
    const t = game(null);
    t.can = {};
    expect(t.say('take it back').back).toEqual(['There is no move to take back now.']);
  });
  it('"what should I play" and "a hint": his three questions, or the AI when there is a key', () => {
    for (const s of ['what should i play', 'give me a hint', 'show me', 'no idea', 'what is the best move here']) {
      expect(game(null).say(s).back[0], s).toMatch(/What can they do to you\?.*Is there a better move\?/);
      const t = game(null);
      t.ai = true;
      expect(t.say(s).did, s).toEqual(['ai']);
    }
  });
  it('"ok" and "go on": play on. What he can see he is told', () => {
    for (const s of ['ok', 'go on', 'next']) expect(game(null).say(s).back, s).toEqual(['Play on. I watch every move.']);
    expect(game(null).say('which color am i').back).toEqual(['You have the white pieces.']);
    expect(game(null).say('whose turn is it').back).toEqual(['It\'s your turn on this board.']);
    const t = game(null);
    t.facts = { opening: 'Italian Game' };
    for (const s of ['what opening is this', 'whats this opening called?', 'which opening is it', 'what opening are we playing']) expect(t.say(s).back, s).toEqual(['The opening is called Italian Game.']);
  });
  it('what the rules don\'t know: the AI, or the truth', () => {
    const t = game(null);
    t.ai = true;
    expect(t.say('is my king safe enough to open the middle?').did).toEqual(['ai']);
    expect(game(null).say('is my king safe enough to open the middle?').back[0]).toMatch(/Claude key/);
  });
});

it('a step of the coach\'s AI does the same as his words would', () => {
  const t = new Talk(TAKE);
  const go = (s: Parameters<typeof heardOf>[0]) => t.do(respond(sure(heardOf(s, t.l)), 'his words', t.l, t.w, { ai: true, can: {}, facts: {}, fen: '' }), 'his words');
  t.act({ type: 'said', text: 'his words' });
  go({ do: 'answer', mind: 'safe' });
  expect(t.l.runs[0]).toMatchObject({ mind: 'safe', words: 'his words' });
  go({ do: 'back' });
  expect(t.open).toBe('mind');
  go({ do: 'answer', mind: 'unseen', reply: 'd6e5' });
  expect(t.did).toEqual(['check d6e5']);
  // a step that makes no sense there does no harm
  t.act({ type: 'tried', found: yes(TAKE, 'd6e5') });
  go({ do: 'answer', yes: true });
  expect(t.l.stage).toBe('why');
});

it('his own words are kept with the lesson', () => {
  const t = new Talk(TAKE).say('i just moved too fast').act({ type: 'showMe', answer: 'd6e5' });
  expect(recordOf(t.l, 'g', 'straight', 1).runs[0]).toMatchObject({ mind: 'fast', words: 'i just moved too fast' });
});
