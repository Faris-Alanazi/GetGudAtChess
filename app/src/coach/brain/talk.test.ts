import { describe, expect, it } from 'vitest';
import type { Thinking } from './judge';
import type { GoodMoment } from './moments';
import { ALL_LINES, hasteOf, MINDS, MIND_SAYS, nextLine, noMemory, STYLES, talker, THINKING_WORDS, type GameStory, type OpenKind, type SmallTalk, type Style } from './talk';

const styles = STYLES.map((s) => s.id);
const good = (what: GoodMoment['what']): GoodMoment => ({ ply: 47, moveNumber: 24, san: 'Qh6', what, ...(what === 'stopped' ? { about: 'your knight on c6' } : what === 'steady' ? { n: 14 } : {}) });

/** Every sentence the coach can say, with made-up facts, a few times over so every variant comes up. */
function everything(style: Style): string[] {
  const t = talker(style, noMemory());
  const out: string[] = [];
  for (let k = 0; k < 4; k++) {
    for (const s of ['slip', 'blow', 'slide', 'time', 'draw_slip', 'draw', 'win', 'clean'] as GameStory[]) out.push(t.hello(s));
    for (const w of ['brilliant', 'great', 'mate', 'found', 'stopped', 'steady'] as const) out.push(t.good(good(w)));
    for (const n of [1, 2, 3]) out.push(t.agenda(n));
    out.push(t.askMind('Nd5'), t.scramble(6), t.showPlan(), t.showFear(), t.saidNone(), t.saidForgot(), t.notSure(), t.cantPlay(), t.cantPlay('Your knight on e5 is pinned: it stands between your king and their queen on e7, so it can\'t go there.'), t.tooDeep(), t.wrong(), t.near(), t.shown(), t.enough());
    for (const kind of ['unsafe', 'threat', 'chance', 'better'] as const) out.push(t.saidSafe(kind));
    for (const h of [{ spent: 3, clock: 200 }, { spent: 3, clock: 12 }, { spent: 40, clock: 200 }, {}]) out.push(t.saidFast(h));
    for (const a of ['reply', 'threat', 'chance', 'better'] as const) out.push(t.find(a, '...Re8'), t.find(a));
    out.push(t.right(true), t.right(false));
    out.push(t.hint({ piece: 'knight', square: 'e5', whose: 'mine', moves: false }), t.hint({ square: 'c1', whose: 'mine', moves: true }), t.hint({ piece: 'rook', square: 'e8', whose: 'theirs', moves: false }));
    for (const [found, asked] of [[0, 1], [1, 1], [0, 2], [1, 2], [2, 2], [0, 3], [2, 3], [3, 3]]) out.push(t.result(found, asked), ...(asked > 1 ? [t.testDone(found, asked)] : []));
    for (const k2 of Object.keys(THINKING_WORDS) as Thinking[]) for (const n of [1, 2, 3]) out.push(t.times(k2, n));
    for (const [n, of] of [[1, 1], [2, 2], [2, 3], [3, 3]]) out.push(t.oneQuestion({ n, of, safe: true, line: 'threat' }));
    for (const kind of ['unsafe', 'threat', 'chance', 'quiet', 'deep'] as const) out.push(t.stop(kind));
    out.push(t.watching(), t.holds(), t.praise('great'), t.praise('brilliant'), t.second(), t.kept());
    for (const again of [1, 2, 3, 9]) for (let k = 0; k < 3; k++) out.push(t.habit({ n: 12, games: 100, first: false, again }));
    for (const first of [true, false]) for (let k = 0; k < 3; k++) out.push(t.habit({ n: 12, games: 100, first, again: 0 }));
    // when he talks back
    out.push(t.saidUnseen(), t.sawIt(), t.saidPlan(), t.lost(), t.which(), t.whichPiece(), t.mean(), t.firstYou(), t.notYet(), t.youFind('e5'), t.later(), t.takeAGuess(), t.wait(), t.goOn(), t.takenBack(), t.styleNow(), t.really(), t.tooHard(), t.tooHard('off'), t.tooHard('down'), t.takeOrKeep(), t.seekFirst(), t.playIt('Nf3'), t.playIt('...Nf6'), t.playOn(), t.lookFirst(), t.betterNow('Nf3'), t.betterNow('...Nf6'), t.itsBack(), t.theirTurn(), t.afterGame());
    for (const cost of [true, false]) out.push(t.tookIt('a pawn', cost));
    for (const o of ['mind', 'plan', 'fear', 'reply', 'threat', 'move'] as OpenKind[]) for (const it of ['Nd5', '...Nxd5']) out.push(t.back(o, it), t.explain(o, it));
    for (const x of ['mind', 'board', 'test', 'talk', 'game'] as const) out.push(t.lostAgain(x));
    for (const is of ['yes', 'no', 'open'] as const) out.push(t.piece('knight', is), t.piece('pawn', is, 'f7'));
    out.push(t.noSuch('check'), t.noSuch('mate'), t.noHint('mind'), t.noHint('show'), t.noHint('test'), t.noneThere('test'), t.noneThere('more'), t.noneThere('end'), t.noneThere('hint'), t.noneThere('takeBack'));
    for (const x of ['thanks', 'hello', 'ok', 'sorry', 'laugh', 'bye'] as SmallTalk[]) out.push(t.smallTalk(x));
  }
  return out;
}

describe('every sentence the coach can say', () => {
  it('is whole, starts with a capital letter or a move, and ends like a sentence', () => {
    for (const s of styles) for (const line of everything(s)) {
      expect(line, s).not.toBe('');
      expect(line, s).not.toMatch(/undefined|null|NaN|\[object|  /);
      expect(line, s).toMatch(/^[A-Z"0-9]/);
      expect(line, s).toMatch(/[.!?:]$/);
    }
  });
  it('is short: no sentence is longer than 25 words', () => {
    for (const s of styles) for (const line of everything(s)) for (const one of line.split(/(?<=[.!?:])\s/)) expect(one.split(/\s+/).length, `${s}: ${one}`).toBeLessThanOrEqual(25);
  });
  it('counts the way people do', () => {
    for (const s of styles) for (const line of everything(s)) expect(line, s).not.toMatch(/\bno of\b|\bone (tries|moments|times)\b|\ball (no|one|two)\b/i);
    expect(talker('straight', noMemory()).result(0, 3)).toBe('I had to show you all three.');
    expect(talker('straight', noMemory()).result(0, 1)).toBe('I had to show you this one.');
  });
  it('is plain: no words a player would have to look up', () => {
    const hard = /\b(centipawn|tempo|zugzwang|prophyla|initiative|blunder|refut|evaluat|prophylaxis|en prise|desperado|null move)\w*/i;
    for (const s of styles) for (const line of everything(s)) expect(line, s).not.toMatch(hard);
  });
  it('uses straight quotes and no long dashes', () => {
    for (const s of styles) for (const line of everything(s)) expect(line).not.toMatch(/[—–“”‘’…]/);
  });
  it('the roast is funnier, never about him as a person', () => {
    for (const line of everything('roast')) expect(line).not.toMatch(/\b(stupid|idiot|dumb|loser|moron|pathetic|you suck|hopeless)\b/i);
  });
  it('every style has every kind of sentence', () => {
    for (const [kind, lines] of Object.entries(ALL_LINES)) {
      const sets = 'gentle' in lines ? [lines] : Object.values(lines as Record<string, Record<Style, unknown[]>>);
      for (const x of sets) for (const s of styles) expect((x as Record<Style, unknown[]>)[s].length, `${kind} ${s}`).toBeGreaterThan(0);
    }
  });
});

describe('never the same line twice in a row', () => {
  it('goes round', () => {
    const m = noMemory();
    expect([1, 2, 3, 4].map(() => nextLine(['a', 'b', 'c'], 'k', m))).toEqual(['a', 'b', 'c', 'a']);
  });
  it('also when the lines that fit are others than last time', () => {
    const m = noMemory();
    expect(nextLine(['a', 'b'], 'k', m)).toBe('a');
    expect(nextLine(['x', 'a'], 'k', m)).toBe('x');
    expect(nextLine(['x', 'a'], 'k', m)).toBe('a');
    expect(nextLine([], 'k', m)).toBeNull();
  });
  it('a line with a move or a number in it is remembered too: its words are new every time, the joke is not', () => {
    const t = talker('roast', noMemory());
    const asked = ['Nd5', 'Bc4', 'Qh5', 'O-O'].map((san) => t.askMind(san).replace(san, 'X'));
    expect(new Set(asked.slice(0, 3)).size).toBe(3);
    expect(asked[3]).toBe(asked[0]);
    const often = [12, 31, 18].map((n) => t.habit({ n, games: 100, first: false, again: 0 }).replace(/^\d+/, 'N'));
    expect(new Set(often).size).toBe(3);
  });
  it('what was remembered before this is read as it was', () => {
    let m: Record<string, string> = { k: 'a' };
    const memory = { read: () => m, write: (x: Record<string, string>) => { m = x; } };
    expect(nextLine(['a', 'b'], 'k', memory)).toBe('b');
    expect(nextLine(['a', null, 'c'], 'k', memory)).toBe('c');
  });
  it('remembers over lessons: two lessons in a row do not begin the same way', () => {
    const m = noMemory();
    const first = talker('straight', m).hello('slip');
    expect(talker('straight', m).hello('slip')).not.toBe(first);
  });
});

describe('"I played fast"', () => {
  it('is checked against his clock', () => {
    expect(hasteOf({ spent: 2, clock: 300 })).toBe('rushed');
    expect(hasteOf({ spent: 2, clock: 14 })).toBe('clock');
    expect(hasteOf({ spent: 41, clock: 300 })).toBe('slow');
    expect(hasteOf({})).toBe('unknown');
    expect(hasteOf({ spent: 2 })).toBe('unknown');
  });
  it('says the seconds', () => {
    expect(talker('straight', noMemory()).saidFast({ spent: 2.3, clock: 362 })).toBe('2 seconds, with 6 minutes left. You had the time. Take it now.');
    expect(talker('roast', noMemory()).saidFast({ spent: 0.4, clock: 100 })).toBe('A second. You had 1 minute left. What were you saving it for?');
  });
});

describe('how often it happens', () => {
  const h = { n: 5, games: 100, first: false, again: 0 };
  const t = talker('straight', noMemory());
  it('says what is true, and nothing when there is nothing to say', () => {
    expect(t.habit(h)).toBe('This happened 5 times in your last 100 games.');
    expect(t.habit({ ...h, first: true })).toBe('This happened 5 times in your last 100 games. Nothing costs you more right now.');
    expect(t.habit({ ...h, n: 1 })).toBe('This one is rare for you.');
    expect(t.habit({ ...h, n: 1, games: 12 })).toBe('');
    expect(t.habit({ ...h, again: 1 })).toBe('That\'s the second time in this game.');
    expect(t.habit({ ...h, again: 2 })).toBe('That\'s the third time in this game.');
    expect(talker('roast', noMemory()).habit({ ...h, again: 2 })).toBe('Third time in one game. You\'re consistent, I\'ll give you that.');
    expect(talker('roast', noMemory()).habit({ ...h, n: 23 })).toBe('23 times in your last 100 games. At this point it\'s an opening.');
  });
});

it('six answers to tap, each with its own words, and words for the two he can only say himself', () => {
  expect(new Set(MINDS.map((m) => m.say)).size).toBe(6);
  expect(new Set(Object.values(MIND_SAYS)).size).toBe(8);
});
