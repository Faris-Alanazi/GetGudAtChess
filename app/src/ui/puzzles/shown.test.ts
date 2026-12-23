import { describe, expect, it } from 'vitest';
import type { VisionLook } from '../../contracts/types';
import { pictureOf, type Stretch } from '../../core';
import { answerSteps, applyUci } from '../../rush/run';
import { fromPackRow, type PackRow } from '../../rush/pack';
import type { RushPuzzle } from '../../rush/types';
import type { SafeRound, TrainerItem } from '../../trainer/types';
import { act, begin, type Act, type Play } from './play';
import { askingOf, finderOfPlay, shownOf, sideOf, soFarOf } from './shown';

const PROMO_ROW: PackRow = ['p1', '8/1P6/8/8/8/8/k7/7K b - - 0 1', 'a2a3 b7b8q a3a4 b8b4', 700, 'promotion'];
const promo = fromPackRow(PROMO_ROW)!;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const own: RushPuzzle = {
  id: 'own:g:7', source: 'own', fen: START, solution: ['e2e4'], accepted: ['e2e4', 'd2d4'], rating: 1000, themes: ['defence'],
  cause: 'hung_piece', spot: 'safe.into_take', gameId: 'g', ply: 7, playedSan: 'a4',
};
const LOSES: SafeRound = {
  id: 'safe:g:9', gameId: 'g', ply: 9, fen: '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nd4', safe: false, mine: true,
  replies: ['d8d4'], line: ['d8d4', 'h2h3'], cost: 40,
};
const looks: VisionLook[] = ['attacks'];
const stretch: Stretch = {
  id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, endsAtMistake: false, review: false,
  moves: [{ ply: 20, picture: pictureOf('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5')!, isPlayer: false, loss: 0, looks }],
};
const item = (x: RushPuzzle | SafeRound): TrainerItem => ('replies' in x
  ? { kind: 'safe', id: x.id, why: 'level', round: x } : { kind: 'puzzle', id: x.id, why: 'level', puzzle: x });
const LOOK: TrainerItem = { kind: 'look', id: 'look:g:20', why: 'level', stretch, looks, level: 1 };
const play = (it: TrainerItem, ...acts: Act[]): Play => acts.reduce((p, a) => act(p, a, 1000), begin(it, 0));
const move = (uci: string): Act => ({ type: 'move', uci });
const tick: Act = { type: 'tick' };

describe('the study board of a puzzle', () => {
  it('missed: stands on the position he had to solve, the right move green and his red, and Why? speaks about his move', () => {
    const s = shownOf(play(item(promo), tick, move('b7b8q'), tick, move('b8b1'), tick), {});
    const fens = answerSteps(promo.lead!.fen, s.line as string[]).map((x) => x.fen);
    expect(s).toMatchObject({ startFen: promo.lead!.fen, line: ['a2a3', 'b7b8q', 'a3a4', 'b8b4'], at: 3, playOut: false });
    expect(s.marks!(3)).toEqual([{ orig: 'b8', dest: 'b4', brush: 'green' }, { orig: 'b8', dest: 'b1', brush: 'red' }]);
    expect(s.marks!(2)).toEqual([]);
    expect(s.marks!(4)).toEqual([]);
    expect(s.why).toEqual({ at: 3, input: { fen: fens[3], played: 'b8b1', mine: true, prev: { fen: fens[2], uci: 'a3a4' } } });
    expect(s.badge).toBeUndefined();
  });

  it('the answer he asked for: the same, with no move of his', () => {
    const s = shownOf(play(item(own), { type: 'show' }), {});
    expect(s).toMatchObject({ startFen: START, line: ['e2e4'], at: 0 });
    // green the best move, orange what he played in the game
    expect(s.marks!(0)).toEqual([{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'a2', dest: 'a4', brush: 'orange' }]);
    expect(s.why).toEqual({ at: 0, input: { fen: START, mine: true } });
  });

  it('solved: stands on his move with the best mark on it; Why? explains that move by itself', () => {
    const s = shownOf(play(item(promo), tick, move('b7b8q'), tick, move('b8b4')), {});
    expect(s.at).toBe(4);
    expect(s.why).toBeUndefined();
    expect(s.badge).toEqual({ square: 'b4', mark: 'best' });
  });

  it('a good move of his own position: the best one is drawn beside it', () => {
    const s = shownOf(play(item(own), move('d2d4')), {});
    expect(s.marks!(1)).toEqual([{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'a2', dest: 'a4', brush: 'orange' }]);
  });

  it('"In your game": what he played there and their answer, with his move in orange before it is played', () => {
    const p = play(item(own), move('d2d4'));
    const s = shownOf(p, { punish: ['e7e5'] }, { inGame: true });
    expect(s).toMatchObject({ startFen: START, line: ['a2a4', 'e7e5'], at: 0, playOut: false });
    expect(s.marks!(0)).toEqual([{ orig: 'a2', dest: 'a4', brush: 'orange' }]);
    expect(s.marks!(1)).toEqual([]);
    expect(s.badge).toBeUndefined();
    // there is no such line for a puzzle from the collection
    expect(shownOf(play(item(promo), tick, { type: 'show' }), {}, { inGame: true }).line).toEqual(promo.lead ? [promo.lead.uci, ...promo.solution] : promo.solution);
  });
});

describe('the study board of "Safe or not?"', () => {
  it('wrong: the move is played, then the punishment goes on by itself; at its end Why? explains the move that was asked', () => {
    const s = shownOf(play(item(LOSES), { type: 'say', safe: true }), {});
    expect(s).toMatchObject({ startFen: LOSES.fen, line: ['b3d4', 'd8d4', 'h2h3'], at: 1, playOut: true });
    expect(s.why).toEqual({ at: 3, input: { fen: LOSES.fen, played: 'b3d4', mine: true, loss: 40 } });
    expect(s.marks!(0)).toEqual([{ orig: 'b3', dest: 'd4', brush: 'yellow' }, { orig: 'd4', brush: 'yellow' }]);
    // their answer is drawn before it is played
    expect(s.marks!(1)).toEqual([{ orig: 'd8', dest: 'd4', brush: 'green' }]);
    expect(s.marks!(2)).toEqual([]);
  });
  it('the wrong answer he played for them is drawn in red beside the right one', () => {
    const s = shownOf(play(item(LOSES), { type: 'say', safe: false }, move('d8d7'), tick), {});
    expect(s.marks!(1)).toEqual([{ orig: 'd8', dest: 'd4', brush: 'green' }, { orig: 'd8', dest: 'd7', brush: 'red' }]);
  });
  it('a safe move: nothing to find for them, so no arrow', () => {
    const s = shownOf(play(item({ ...LOSES, uci: 'b3c5', san: 'Nc5', safe: true, replies: [], line: ['d8d5'], cost: 0 }), { type: 'say', safe: false }), {});
    expect(s).toMatchObject({ line: ['b3c5', 'd8d5'], at: 1, playOut: true });
    expect(s.marks!(1)).toEqual([]);
  });
  it('he saw why: the board stays on the answer he played', () => {
    const s = shownOf(play(item(LOSES), { type: 'say', safe: false }, move('d8d4')), {});
    expect(s).toMatchObject({ at: 2, playOut: false, badge: { square: 'd4', mark: 'best' } });
    expect(s.why!.at).toBe(2);
  });
});

describe('the study board of board vision', () => {
  it('shows the move with the answer marked, on exactly the position he looked at', () => {
    const p = play(LOOK, tick, { type: 'tap', square: 'd4' }, { type: 'check' });
    const s = shownOf(p, {});
    const { fenBefore, fenAfter } = stretch.moves[0].picture;
    expect(s).toMatchObject({ startFen: fenBefore, line: ['f8c5'], at: 1 });
    // the same text of the position, so the board plays no move (and no sound) when the answer opens
    expect(applyUci(fenBefore, 'f8c5')!.fen).toBe(fenAfter);
    expect(s.marks!(1)).toContainEqual({ orig: 'd4', brush: 'green', label: '✓' });
    expect(s.marks!(0)).toEqual([]);
  });
  it('more than one look: the last one first, and any of them when he picks it', () => {
    const two: VisionLook[] = ['attacks', 'danger'];
    const it2: TrainerItem = { ...LOOK, looks: two, stretch: { ...stretch, moves: [{ ...stretch.moves[0], looks: two }] } };
    const p = play(it2, tick, { type: 'tap', square: 'd4' }, { type: 'check' }, { type: 'check' }, { type: 'check' });
    // the second look: the knight in danger was not tapped
    expect(shownOf(p, {}).marks!(1)).toContainEqual({ orig: 'd4', brush: 'yellow', label: '!' });
    expect(shownOf(p, {}, { look: 0 }).marks!(1)).toContainEqual({ orig: 'd4', brush: 'green', label: '✓' });
  });
});

describe('the board while he still has to answer', () => {
  it('a puzzle: the moves so far, and his wrong move where it stands for a moment', () => {
    const p0 = begin(item(promo), 0);
    expect(soFarOf(p0)).toEqual({ startFen: promo.lead!.fen, line: [] });
    // their move comes first: he cannot move yet
    expect(askingOf(p0)).toEqual({ turn: 'white', fen: promo.lead!.fen, movable: 'none', shapes: [], squares: [] });
    const p1 = play(item(promo), tick, move('b7b8q'), tick);
    expect(soFarOf(p1)).toEqual({ startFen: promo.lead!.fen, line: ['a2a3', 'b7b8q', 'a3a4'] });
    expect(askingOf(p1)).toEqual({ turn: 'white', fen: answerSteps(promo.lead!.fen, soFarOf(p1).line)[3].fen, last: 'a3a4', movable: 'white', shapes: [], squares: [] });
    const wrong = act(p1, move('b8b1'), 0);
    expect(soFarOf(wrong)).toEqual(soFarOf(p1));
    expect(askingOf(wrong)).toMatchObject({ last: 'b8b1', movable: 'none', wrong: 'b1' });
  });
  it('solved: the line goes on from exactly where the board stands, so nothing moves when the answer opens', () => {
    const p = play(item(promo), tick, move('b7b8q'), tick, move('b8b4'));
    const s = shownOf(p, {});
    expect(answerSteps(s.startFen, s.line as string[])[s.at!].fen).toBe(askingOf(p).fen);
  });
  it('safe or not: the position, then the move that was asked', () => {
    expect(soFarOf(begin(item(LOSES), 0))).toEqual({ startFen: LOSES.fen, line: [] });
    const p = play(item(LOSES), { type: 'say', safe: false });
    expect(soFarOf(p)).toEqual({ startFen: LOSES.fen, line: ['b3d4'] });
    // the move that is asked about is an arrow and the square it goes to; once he is right about it, he moves the other side's pieces
    expect(askingOf(begin(item(LOSES), 0))).toEqual({
      turn: 'white', fen: LOSES.fen, movable: 'none', shapes: [{ orig: 'b3', dest: 'd4', brush: 'yellow' }, { orig: 'd4', brush: 'yellow' }], squares: [],
    });
    expect(askingOf(p)).toMatchObject({ turn: 'black', last: 'b3d4', movable: 'black', shapes: [] });
  });
  it('board vision: the move is played on the board first', () => {
    const { fenBefore, fenAfter } = stretch.moves[0].picture;
    expect(soFarOf(begin(LOOK, 0))).toEqual({ startFen: fenBefore, line: [] });
    expect(askingOf(begin(LOOK, 0))).toMatchObject({ fen: fenBefore, movable: 'none' });
    const p = play(LOOK, tick, { type: 'tap', square: 'd4' });
    expect(soFarOf(p)).toEqual({ startFen: fenBefore, line: ['f8c5'] });
    expect(askingOf(p)).toEqual({ turn: 'white', fen: fenAfter, last: 'f8c5', movable: 'none', shapes: [], squares: [{ square: 'd4', color: 'blue' }] });
    // once checked, his taps are marked
    expect(askingOf(act(p, { type: 'check' }, 0)).shapes).toContainEqual({ orig: 'd4', brush: 'green', label: '✓' });
  });
  it('the hint lights the piece that moves, in green: blue is the colour of Chance?', () => {
    expect(askingOf(act(begin(item(own), 0), { type: 'hint' }, 0)).squares).toEqual([{ square: 'e2', color: 'green' }]);
  });
  it('his side stands at the bottom', () => {
    expect(sideOf(begin(item(promo), 0))).toBe('white');
    expect(sideOf(begin(LOOK, 0))).toBe('white');
    expect(sideOf(begin(item({ ...LOSES, fen: LOSES.fen.replace(' w ', ' b ') }), 0))).toBe('black');
    // also while he plays the other side's answer
    expect(sideOf(play(item(LOSES), { type: 'say', safe: false }))).toBe('white');
  });
});

describe('the question that finds the move', () => {
  it('a puzzle: from the kind of puzzle and the move', () => {
    expect(finderOfPlay(play(item(promo), tick, { type: 'show' }))).toBeNull();
    const free: RushPuzzle = { id: 'li:9', source: 'lichess', fen: '4r2k/6pp/8/8/8/8/6PP/4Q2K w - - 0 1', solution: ['e1e8'], rating: 700, themes: ['mate1'] };
    expect(finderOfPlay(play(item(free), { type: 'show' }))).toEqual({ line: 'chance', words: ['Check', 'Take'] });
  });
  it('his own position: from its precise weak spot, with the shield when the move was not safe', () => {
    expect(finderOfPlay(play(item(own), { type: 'show' }))).toEqual({ line: 'better', words: [], safe: true });
  });
  it('nothing before the answer is out, and nothing for the other kinds', () => {
    expect(finderOfPlay(begin(item(own), 0))).toBeNull();
    expect(finderOfPlay(play(item(LOSES), { type: 'say', safe: true }))).toBeNull();
  });
});
