// The words for why a game was lost: one wording for the Progress page, the game report, the games list and the coach.
import { describe, expect, it } from 'vitest';
import type { LossMoment, LossReason } from './losses';
import { LOSS_HELP, LOSS_NAME, LOSS_TAG, lossLine, lossMove, lossPly, lossStory, lossTag } from './lossWords';

const at = (moveNumber: number, san: string, from: number, to: number): LossMoment =>
  ({ ply: 2 * moveNumber - 1, moveNumber, san, fenBefore: '', phase: 'middlegame', from, to });
const reason = (o: Partial<LossReason>): LossReason => ({ how: 'slip', move: null, final: null, decider: null, end: 3, gaveUp: false, left: false, ...o });

const nxe5 = at(24, 'Nxe5', 91.4, 38.2);
const slip = reason({ how: 'slip', move: at(22, 'Rd1', 93, 91), decider: nxe5 });
const blow = reason({ how: 'blow', move: nxe5, decider: nxe5 });
const slide = reason({ how: 'slide', move: at(17, 'Qd2', 58, 45) });
const time = reason({ how: 'time', end: 61.7 });

describe('one lost game in words', () => {
  it('names the move that decided it and what it cost', () => {
    expect(lossLine(slip)).toBe('Move 24, Nxe5: from 91% to 38%');
    expect(lossLine(blow)).toBe('Move 24, Nxe5: from 91% to 38%');
  });
  it('names the biggest step when no single move decided it, and the clock when that did', () => {
    expect(lossLine(slide)).toBe('Move 17, Qd2: from 58% to 45%');
    expect(lossLine(time)).toBe('Out of time with a winning chance of 62%');
  });
  it('links to the move it names, and to the end of the game when it names none', () => {
    expect([lossPly(slip, 80), lossPly(blow, 80), lossPly(slide, 80), lossPly(time, 80)]).toEqual([47, 47, 33, 80]);
  });
});

describe('the story of a lost game, for its report', () => {
  it('has the name of the reason as its headline, the same as on Progress', () => {
    for (const why of [slip, blow, slide, time]) expect(lossStory(why).head).toBe(LOSS_NAME[why.how]);
  });
  it('tells the move and what it cost', () => {
    expect(lossStory(slip).text).toBe('Move 24, Nxe5: your winning chance went from 91% to 38%.');
    expect(lossStory(blow).text).toBe('Move 24, Nxe5: your winning chance went from 91% to 38%.');
    expect(lossStory(slide).text).toBe('No one move decided it: it went down step by step. Move 17, Qd2, took you from 58% to 45%.');
    expect(lossStory(time).text).toBe('Your time ran out with a winning chance of 62%.');
  });
  it('does not call it "no one move" when he was behind and one move lost the rest', () => {
    const behind = reason({ how: 'slide', move: at(13, 'Qxd5', 36, 12) });
    expect(lossStory(behind).text).toBe('You fell behind step by step. Then move 13, Qxd5, took you from 36% to 12%.');
  });
  it('adds that he gave up a game that was not lost', () => {
    expect(lossStory({ ...slide, end: 43, gaveUp: true }).text).toBe(
      'No one move decided it: it went down step by step. Move 17, Qd2, took you from 58% to 45%. You gave up with a winning chance of 43%: this game was not lost yet.',
    );
  });
  it('a level game he gave up after a few moves was not lost by small mistakes', () => {
    // a real one: resigned on move 5 with a little more than half
    const early = reason({ how: 'slide', move: at(5, 'd3', 53, 53), end: 52.9, gaveUp: true });
    expect(lossStory(early)).toEqual({ head: 'You gave up a game that was not lost', text: 'Your winning chance was still 53%.' });
    expect(lossLine(early)).toBe('You gave up with a winning chance of 53%');
    expect(lossMove(early)).toBeNull();
  });
  it('a game he left is not "small steps", and not called giving up', () => {
    const left = reason({ how: 'slip', move: at(13, 'Bb5', 89, 90), decider: at(13, 'Bb5', 89, 90), end: 90, left: true });
    expect(lossStory(left)).toEqual({ head: 'You were winning and left the game', text: 'Your winning chance was still 90%.' });
    expect(lossLine(left)).toBe('You left the game with a winning chance of 90%');
    expect(lossPly(left, 26)).toBe(26);
    expect(lossStory({ ...left, how: 'slide' }).head).toBe('You left a game that was not lost');
  });
  it('says that he gave up a winning game, and does not blame a move', () => {
    // a real one: a queen up, and he resigned
    const quit = reason({ how: 'slip', move: at(16, 'Nf3', 92, 93), decider: at(16, 'Nf3', 92, 93), end: 93.2, gaveUp: true });
    expect(lossStory(quit)).toEqual({ head: 'You were winning and gave up', text: 'Your winning chance was still 93%.' });
    expect(lossLine(quit)).toBe('You gave up with a winning chance of 93%');
    expect(lossPly(quit, 32)).toBe(32);
  });
  it('never says "went" for a move that changed nothing', () => {
    // a win that leaked away in tiny steps: the costliest move is still small
    const small = reason({ how: 'slip', move: at(30, 'Kf1', 80, 79.8), decider: at(30, 'Kf1', 80, 79.8) });
    expect(lossStory(small).text).toBe('It got away in small steps, not in one bad move.');
    expect(lossLine(small)).toBe('It got away in small steps');
  });
});

describe('the quiet tag in the games list', () => {
  it('is the short name of the reason', () => {
    for (const why of [slip, blow, slide, time]) expect(lossTag(why)).toBe(LOSS_TAG[why.how]);
  });
  it('says so when he gave up or left and no move is to blame', () => {
    const calm = { move: at(5, 'd3', 53, 53), decider: null, end: 53 };
    expect(lossTag(reason({ ...calm, how: 'slide', gaveUp: true }))).toBe('Gave up');
    expect(lossTag(reason({ ...calm, how: 'slide', left: true }))).toBe('Left the game');
    // he gave up after a move that did cost him: the reason is that move's
    expect(lossTag({ ...slide, end: 43, gaveUp: true })).toBe('Small mistakes');
  });
});

describe('the names', () => {
  it('are there for each of the four reasons, short and without dashes', () => {
    for (const words of [LOSS_NAME, LOSS_TAG, LOSS_HELP]) {
      expect(Object.keys(words).sort()).toEqual(['blow', 'slide', 'slip', 'time']);
      for (const w of Object.values(words)) expect(w).not.toMatch(/[–—!]| - /);
    }
  });
});
