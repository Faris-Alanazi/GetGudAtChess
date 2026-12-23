import { describe, expect, it } from 'vitest';
import type { GameRecord, MoveRecord } from '../../../contracts/types';
import { engine, moment, SLIPS, step as played } from '../fixture';
import { begin, step, type Lesson, type LessonEvent, type LessonWords } from '../lesson';
import type { LessonMoment } from '../moments';
import { noMemory, talker } from '../talk';
import { factsOf, guardsWords, replyTo, tooEarly, tryOut, type Facts } from './replies';
import type { About } from './types';

const w: LessonWords = { talk: talker('straight', noMemory()), story: 'slip', good: null, habit: () => ({ n: 12, games: 100, first: true, again: 0 }) };
const TAKE = moment({ ...SLIPS.intoTake, ply: 21, spent: 3, clock: 300, prev: { fen: '3k4/8/3p4/8/8/5N2/8/4K3 b - - 0 1', uci: 'd8e8' } });
const run = (m: LessonMoment, ...es: LessonEvent[]): Lesson => es.reduce((s, e) => step(s, e, w), begin([m, m], w));
const MIND = run(TAKE, { type: 'start' });
const FIND = run(TAKE, { type: 'start' }, { type: 'mind', mind: 'forgot' });
const WHY = run(TAKE, { type: 'start' }, { type: 'mind', mind: 'forgot' }, { type: 'showMe', answer: 'd6e5' });
const FACTS: Facts = { opening: 'Vienna Game', theirs: 812, mine: 790, result: 'loss', termination: 'timeout', then: [{ fen: TAKE.fenAfter, uci: 'd6e5' }, { fen: played(TAKE.fenAfter, 'd6e5'), uci: 'e1e2' }] };
const ask = (about: About, l: Lesson, more: { square?: string; word?: string } = {}, f = FACTS, fen = TAKE.fenAfter) => replyTo({ kind: 'ask', about, ...more }, l, w, f, fen);

describe('what the coach can tell by himself', () => {
  it('about the game and the move, at any time', () => {
    expect(ask('theirs', MIND)).toBe('Just before your move they played ...Ke8.');
    expect(ask('mine', MIND)).toBe('You played Ne5.');
    expect(ask('colour', MIND)).toBe('You have the white pieces.');
    expect(ask('clock', MIND)).toBe('You had 5 minutes left, and you took 3 seconds for this move.');
    expect(ask('opening', MIND)).toBe('The opening is called Vienna Game.');
    expect(ask('rival', MIND)).toBe('They had 812 points, and you had 790.');
    expect(ask('result', MIND)).toBe('You lost this game on time.');
    expect(ask('left', MIND)).toBe('This is number 1 of 2.');
    expect(ask('word', MIND, { word: 'pin' })).toMatch(/^A pin: a piece can't move/);
  });
  it('whose turn it is on the board he sees', () => {
    expect(ask('turn', FIND)).toBe('It\'s their turn on this board.');
    expect(ask('turn', MIND, {}, FACTS, TAKE.fenBefore)).toBe('It\'s your turn on this board.');
  });
  it('how he stood before the move, and what it cost only when the answer is out', () => {
    expect(ask('standing', MIND)).toMatch(/^Before your move: you're better/);
    expect(ask('standing', MIND)).not.toMatch(/After/);
    expect(ask('standing', WHY)).toMatch(/ After it: you're in trouble\.$/);
  });
  it('keeps what he is to find out himself', () => {
    for (const about of ['then', 'often', 'guards', 'why', 'better', 'try'] as const) {
      expect(tooEarly({ kind: 'ask', about }, FIND), about).toBe(true);
      expect(tooEarly({ kind: 'ask', about }, WHY), about).toBe(false);
    }
    expect(ask('guards', FIND, { square: 'e5' })).toBeNull();
    expect(ask('then', FIND)).toBeNull();
    expect(ask('often', FIND)).toBeNull();
  });
  it('how the game went on', () => {
    expect(ask('then', WHY)).toBe('They saw it and played ...dxe5. Then you played Ke2.');
    expect(ask('then', WHY, {}, { ...FACTS, then: [{ fen: TAKE.fenAfter, uci: 'e8e7', loss: 40 }] })).toBe('They missed it and played ...Ke7.');
    expect(ask('then', WHY, {}, { ...FACTS, then: [{ fen: TAKE.fenAfter, uci: 'e8e7', loss: 1 }] })).toBe('They played ...Ke7, and that was just as good.');
    expect(ask('then', WHY, {}, { ...FACTS, then: [] })).toBe('That was the last move of the game.');
  });
  it('how often it happens to him', () => {
    expect(ask('often', WHY)).toBe('12 times in your last 100 games. Nothing costs you more right now.');
  });
  it('nothing about a moment that has not begun, and nothing it does not know', () => {
    const hello = begin([TAKE, TAKE], w);
    expect(ask('mine', hello)).toBeNull();
    expect(ask('left', hello)).toBe('There are 2 moments to look at.');
    expect(ask('other', WHY)).toBeNull();
    expect(ask('result', MIND, {}, {})).toBeNull();
    expect(ask('rival', MIND, {}, {})).toBe('I don\'t know their rating.');
  });
});

describe('who looks at a square', () => {
  it('his piece: attacked and guarded', () => {
    expect(guardsWords(TAKE.fenAfter, 'e5', 'white')).toBe('Your knight on e5. Their pawn on d6 attacks it. Nothing guards it.');
    expect(guardsWords('4k3/8/3p4/4N3/3P1P2/8/8/4K3 w - - 0 1', 'e5', 'white')).toMatch(/Your pawn on (d4|f4) and your pawn on (d4|f4) guard it\.$/);
  });
  it('their piece, an empty square, a king', () => {
    expect(guardsWords(TAKE.fenAfter, 'd6', 'white')).toBe('Their pawn on d6. Nothing attacks it. Nothing guards it.');
    expect(guardsWords(TAKE.fenAfter, 'c5', 'white')).toBe('Nothing stands on c5. None of your pieces covers it. Their pawn on d6 covers it.');
    expect(guardsWords(TAKE.fenAfter, 'e1', 'white')).toBe('Your king on e1. Nothing attacks it.');
  });
});

describe('"What if I play …?"', () => {
  const fen = '4k3/7p/7n/8/8/8/6P1/2B1K3 w - - 0 1';
  const look = engine(
    [fen, ['c1h6', 'e8e7'], 900],
    [played(fen, 'c1h6'), ['e8e7', 'h6g5'], -900],
    [played(fen, 'c1b2'), ['h6f5', 'e1e2'], -20],
    [TAKE.fenBefore, ['f3d4', 'e8e7'], 60],
    [TAKE.fenAfter, ['d6e5', 'e1e2', 'e8e7'], 800],
    [played(TAKE.fenAfter, 'e8e7'), ['e5f3', 'e7e6'], 60],
  );
  it('the best move, with what it wins', async () => {
    expect(await tryOut(fen, 'c1h6', 'white', look, 1)).toEqual({ say: 'Bxh6 is the best move here. It wins a knight.', line: ['c1h6', 'e8e7', 'h6g5'] });
  });
  it('a weaker one, and how he stands after it', async () => {
    expect((await tryOut(fen, 'c1b2', 'white', look, 1))!.say).toMatch(/^Bb2 is weaker than Bxh6\. They answer \.\.\.Nf5, and /);
  });
  it('one that loses something', async () => {
    expect((await tryOut(TAKE.fenBefore, 'f3e5', 'white', look, 1))!.say).toBe('After Ne5 they play ...dxe5 and win a knight.');
  });
  it('one that is no better and no worse than the rest: what comes next, never which of them the engine puts first', async () => {
    const equal = engine([TAKE.fenBefore, ['f3d4', 'e8e7'], 60], [played(TAKE.fenBefore, 'e1f2'), ['e8e7', 'f2e3'], -55]);
    expect(await tryOut(TAKE.fenBefore, 'e1f2', 'white', equal, 1)).toMatchObject({ say: 'Kf2 is about as good as anything else here. They answer ...Ke7: it brings their king closer to the middle. It\'s about even.', bare: true });
    // the knight is lost whatever he plays
    const at = '4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1';
    const lost = engine([at, ['e1d2', 'd6e5', 'd2d3'], -800], [played(at, 'e1e2'), ['d6e5', 'e2e3'], 810]);
    expect(await tryOut(at, 'e1e2', 'white', lost, 1)).toEqual({ say: 'After Ke2 they play ...dxe5 and win a knight. But nothing else is much better here.', line: ['e1e2', 'd6e5', 'e2e3'] });
  });
  it('a move of theirs', async () => {
    expect((await tryOut(TAKE.fenAfter, 'e8e7', 'white', look, 1))!.say).toMatch(/^After \.\.\.Ke7 you play Nf3, and /);
  });
  it('a piece that is only taken back is not won, on either side', async () => {
    const before = '4k3/8/8/3n4/8/2N5/1P6/4K3 b - - 0 1', last = { fen: before, uci: 'd5c3' };
    const at = played(before, last.uci);
    const back = engine([at, ['b2c3', 'e8e7'], 100], [played(at, 'b2c3'), ['e8e7', 'e1e2'], -100]);
    expect((await tryOut(at, 'b2c3', 'white', back, 1))!.say).toBe('bxc3 is the best move here. It wins a knight.');
    expect((await tryOut(at, 'b2c3', 'white', back, 1, last))!.say).toBe('bxc3 is the best move here.');
    // nothing is won: what the answer does on the board, and how he stands then
    expect(await tryOut(at, 'b2c3', 'black', back, 1, last)).toMatchObject({ say: 'After bxc3 you play ...Ke7: it brings your king closer to the middle. It\'s about even.', bare: true });
  });
  it('checkmate, a draw, and a move that is not there', async () => {
    // a bishop alone can never win
    expect((await tryOut(SLIPS.freePiece.fen, 'c1h6', 'white', look, 1))!.say).toBe('After Bxh6 the game is a draw.');
    expect((await tryOut(SLIPS.missedMate.fen, 'e8e1', 'black', look, 1))!.say).toBe('...Re1# is checkmate.');
    expect(await tryOut(fen, 'c1c8', 'white', look, 1)).toBeNull();
  });
});

it('takes the facts from the game a moment comes from', () => {
  const game = { openingName: 'Vienna Game', opponentRating: 812, playerRating: 790, result: 'win', termination: 'checkmate' } as GameRecord;
  const moves = [{ ply: 21, fenBefore: 'a', uci: 'x' }, { ply: 22, fenBefore: 'b', uci: 'd6e5', loss: 0 }] as MoveRecord[];
  expect(factsOf(game, moves, TAKE)).toEqual({ opening: 'Vienna Game', theirs: 812, mine: 790, result: 'win', termination: 'checkmate', then: [{ fen: 'b', uci: 'd6e5', loss: 0 }] });
  expect(factsOf(undefined, undefined, undefined)).toEqual({});
});
