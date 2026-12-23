// The set-up of a game: two kinds only (a normal game, with the coach), his last choice, what a link says, and the clock.
import { describe, expect, it } from 'vitest';
import { DEFAULT_POSITION } from 'chess.js';
import { DEFAULT_SETUP, customTime, readSetup, resolveSetup, setupFromLink, startFrom, timeOf, timeWords, type SetupChoice } from './setup';

const link = (q: string, last: SetupChoice = DEFAULT_SETUP) => setupFromLink(new URLSearchParams(q), last);

describe('his last choice', () => {
  it('comes back as it was', () => {
    const s: SetupChoice = { time: 'custom', customMin: 7, customInc: 4, color: 'random', level: 3, mode: 'safety' };
    expect(readSetup(JSON.stringify(s))).toEqual(s);
  });

  it('the first time, or when it cannot be read: 5 + 3 with White against the even match', () => {
    for (const raw of [null, '', '{', '[]', '7']) expect(readSetup(raw)).toEqual(DEFAULT_SETUP);
    expect(DEFAULT_SETUP).toMatchObject({ mode: 'normal', time: '5+3', color: 'white', level: 1 });
  });

  it('the first time the bot is the even match his own games name, and never against a level he chose', () => {
    expect(readSetup(null, 3)).toEqual({ ...DEFAULT_SETUP, level: 3 });
    expect(readSetup(JSON.stringify({ ...DEFAULT_SETUP, level: 5 }), 3).level).toBe(5);
    expect(readSetup(null, null)).toEqual(DEFAULT_SETUP);
  });

  it('there is one coach: a game he chose with the AI coach, or once as "Checklist practice", is a game with the coach', () => {
    for (const old of ['coached', 'practice', 'safety']) expect(readSetup(JSON.stringify({ ...DEFAULT_SETUP, mode: old })).mode).toBe('safety');
  });

  it('a part that means nothing any more is as the first time, and the rest stays', () => {
    expect(readSetup(JSON.stringify({ time: '1+0', customMin: 'x', color: 'green', level: 99, mode: 'ladder', customInc: 9 }))).toEqual({ ...DEFAULT_SETUP, customInc: 9 });
  });
});

describe('his own time as an older version kept it', () => {
  it('is brought inside the limits, so the page says the time the game really gets', () => {
    const s = readSetup(JSON.stringify({ ...DEFAULT_SETUP, time: 'custom', customMin: 0, customInc: 99 }));
    expect(s).toMatchObject({ time: 'custom', customMin: 1, customInc: 60 });
    expect(timeOf(s)).toEqual({ base: s.customMin * 60, inc: s.customInc });
  });
});

describe('a link to Play', () => {
  it('opens the kind it names; every older name of a game with a coach means the coach', () => {
    expect(link('type=normal', { ...DEFAULT_SETUP, mode: 'safety' }).mode).toBe('normal');
    for (const type of ['safety', 'coached', 'checklist']) expect(link(`type=${type}`).mode, type).toBe('safety');
  });

  it('leaves his last choice alone where it says nothing, or nothing we know', () => {
    const last: SetupChoice = { ...DEFAULT_SETUP, mode: 'safety', level: 4, time: '15+10', color: 'black' };
    expect(link('', last)).toEqual(last);
    expect(link('type=rated&level=12&tc=soon', last)).toEqual(last);
  });

  it('sets the level and the time: one of ours, or his own', () => {
    expect(link('level=3&tc=600+0')).toMatchObject({ level: 3, time: '10+0' });
    // "+" in an address reads as a space
    expect(link('tc=180 2')).toMatchObject({ time: '3+2' });
    expect(link('tc=420+4')).toMatchObject({ time: 'custom', customMin: 7, customInc: 4 });
  });
});

describe('the game it becomes', () => {
  it('a normal game has a clock, a game with the coach has none', () => {
    expect(resolveSetup({ ...DEFAULT_SETUP, level: 2 }, DEFAULT_POSITION)).toEqual({ base: 300, inc: 3, playerColor: 'white', level: 2, startFen: DEFAULT_POSITION, withCoach: false });
    expect(resolveSetup({ ...DEFAULT_SETUP, mode: 'safety', color: 'black' }, DEFAULT_POSITION)).toEqual({ base: 0, inc: 0, playerColor: 'black', level: 1, startFen: DEFAULT_POSITION, withCoach: true });
  });

  it('Random is White or Black by chance', () => {
    const s: SetupChoice = { ...DEFAULT_SETUP, color: 'random' };
    expect(resolveSetup(s, DEFAULT_POSITION, () => 0.1).playerColor).toBe('white');
    expect(resolveSetup(s, DEFAULT_POSITION, () => 0.9).playerColor).toBe('black');
  });

  it('his own time stays between 1 and 180 minutes, and 0 and 60 seconds a move', () => {
    expect(customTime(7, 4)).toEqual({ customMin: 7, customInc: 4 });
    expect(customTime(0, -3)).toEqual({ customMin: 1, customInc: 0 });
    expect(customTime(500, 99)).toEqual({ customMin: 180, customInc: 60 });
    expect(customTime(Number.NaN, Number.NaN)).toEqual({ customMin: 1, customInc: 0 });
    expect(timeOf({ ...DEFAULT_SETUP, time: 'custom', customMin: 500, customInc: 4 })).toEqual({ base: 10_800, inc: 4 });
  });

  it('says the time in words', () => {
    expect(timeWords({ base: 300, inc: 3 })).toBe('5 minutes each, and 3 more seconds after every move.');
    expect(timeWords({ base: 600, inc: 0 })).toBe('10 minutes each.');
    expect(timeWords({ base: 60, inc: 1 })).toBe('1 minute each, and 1 more second after every move.');
  });
});

describe('the position the game starts from', () => {
  it('the normal start when the link names none', () => {
    expect(startFrom(null)).toEqual({ fen: DEFAULT_POSITION, custom: false, note: null });
  });

  it('a position that can be played', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 30';
    expect(startFrom(fen)).toEqual({ fen, custom: true, note: null });
  });

  it('one that cannot: the normal start, and a note that says why', () => {
    expect(startFrom('8/8/8/8/8/8/4P3/4K3 w - - 0 1')).toEqual({ fen: DEFAULT_POSITION, custom: false, note: 'This position cannot be used. Each side needs exactly one king. The game starts from the normal start.' });
    // Black to move is checkmated: the game would be over before it begins
    expect(startFrom('R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1')).toEqual({ fen: DEFAULT_POSITION, custom: false, note: 'In this position the game is already over. The game starts from the normal start.' });
  });
});
