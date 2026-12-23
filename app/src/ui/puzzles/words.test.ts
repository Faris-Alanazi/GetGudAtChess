import { describe, expect, it } from 'vitest';
import type { VisionLook } from '../../contracts/types';
import { pictureOf, type Stretch } from '../../core';
import type { RushPuzzle } from '../../rush/types';
import type { SafeRound, TrainerItem } from '../../trainer/types';
import { act, begin, type Play } from './play';
import {
  answerWords, badgesOf, gameStory, headlineOf, itemWords, saveWords, storyOf, tagsOf, turnWords,
} from './words';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// White's queen takes a free rook on e8 and it is checkmate two moves on: 1 Qxe8+ is the whole line here.
const FREE = '4r2k/6pp/8/8/8/8/6PP/4Q2K w - - 0 1';
const lichess: RushPuzzle = { id: 'li:1', source: 'lichess', fen: FREE, solution: ['e1e8'], rating: 700, themes: ['mate1', 'backRank'] };
const own: RushPuzzle = {
  id: 'own:g:7', source: 'own', fen: START, solution: ['e2e4'], accepted: ['e2e4', 'd2d4'], rating: 1000, themes: ['defence'],
  cause: 'hung_piece', spot: 'safe.into_take', gameId: 'g', ply: 7, playedSan: 'a4',
};
const LOSES: SafeRound = {
  id: 'safe:g:9', gameId: 'g', ply: 9, fen: '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nd4', safe: false, mine: true,
  replies: ['d8d4'], line: ['d8d4'], cost: 40, spot: 'safe.into_take',
};
const HOLDS: SafeRound = { ...LOSES, uci: 'b3c5', san: 'Nc5', safe: true, mine: false, replies: [], line: ['d8d5'], cost: 0 };
const looks: VisionLook[] = ['attacks'];
const stretch: Stretch = {
  id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, endsAtMistake: false, review: false,
  moves: [{ ply: 20, picture: pictureOf('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5')!, isPlayer: false, loss: 0, looks }],
};
const item = (x: RushPuzzle | SafeRound): TrainerItem => ('replies' in x
  ? { kind: 'safe', id: x.id, why: 'level', round: x } : { kind: 'puzzle', id: x.id, why: 'level', puzzle: x });
const LOOK: TrainerItem = { kind: 'look', id: 'look:g:20', why: 'level', stretch, looks, level: 1 };
const play = (it: TrainerItem, ...acts: Parameters<typeof act>[1][]): Play => acts.reduce((p, a) => act(p, a, 1000), begin(it, 0));

describe('the line at the top of the panel', () => {
  const move = (uci: string) => ({ type: 'move', uci }) as const;
  it('find the move: the question, then the verdict in its place', () => {
    expect(headlineOf(begin(item(lichess), 0))).toEqual({ tone: 'ask', text: 'White to move. Find the best move.' });
    expect(headlineOf(play(item(lichess), move('e1e2')))).toEqual({ tone: 'bad', text: 'Not this one.' });
    expect(headlineOf(play(item(lichess), move('e1e2'), { type: 'tick' }))).toEqual({ tone: 'bad', text: 'Not this one.' });
  });
  it('a longer puzzle says that he is right so far', () => {
    const two = item({ ...lichess, solution: ['e1e2', 'h8g8', 'e2e8'] });
    expect(headlineOf(play(two, move('e1e2')))).toEqual({ tone: 'good', text: 'Right. Now their answer.' });
    expect(headlineOf(play(two, move('e1e2'), { type: 'tick' }))).toEqual({ tone: 'ask', text: 'Right so far. Your move again.' });
  });
  it('safe or not: two questions when the move is not safe', () => {
    expect(headlineOf(begin(item(LOSES), 0))).toEqual({ tone: 'ask', text: 'Is this move safe?' });
    const p = play(item(LOSES), { type: 'say', safe: false });
    expect(headlineOf(p)).toEqual({ tone: 'good', text: 'Right, not safe. Now play their answer.' });
    expect(headlineOf(act(p, move('d8d7'), 0))).toEqual({ tone: 'bad', text: 'Not that answer.' });
    expect(headlineOf(play(item(LOSES), { type: 'say', safe: true }))).toEqual({ tone: 'bad', text: 'This one is not safe.' });
  });
  it('board vision: the question of a look, then how that look went', () => {
    const tap = { type: 'tap', square: 'd4' } as const;
    expect(headlineOf(begin(LOOK, 0))).toEqual({ tone: 'ask', text: 'What does this move attack?' });
    expect(headlineOf(play(LOOK, { type: 'tick' }, { type: 'check' }))).toEqual({ tone: 'bad', text: '0 of 1 found.' });
    expect(headlineOf(play(LOOK, { type: 'tick' }, tap, { type: 'check' }))).toEqual({ tone: 'good', text: '1 of 1 found.' });
    // more than one look: each has its own verdict, and once all are done he can look at any of them again
    const two: VisionLook[] = ['attacks', 'danger'];
    const it2: TrainerItem = { ...LOOK, looks: two, stretch: { ...stretch, moves: [{ ...stretch.moves[0], looks: two }] } };
    const first = play(it2, { type: 'tick' }, tap, { type: 'check' });
    expect(headlineOf(first)).toEqual({ tone: 'good', text: '1 of 1 found.' });
    expect(headlineOf(act(first, { type: 'check' }, 0))).toEqual({ tone: 'ask', text: 'What is in danger now, yours and theirs?' });
    const both = play(it2, { type: 'tick' }, tap, { type: 'check' }, { type: 'check' }, { type: 'check' });
    expect(headlineOf(both).tone).toBe('bad');
    expect(headlineOf(both, 0)).toEqual({ tone: 'good', text: '1 of 1 found.' });
  });
});

describe('the verdict, in one line', () => {
  it('find the move', () => {
    expect(headlineOf(play(item(lichess), { type: 'move', uci: 'e1e8' }))).toEqual({ tone: 'good', text: 'Right.' });
    expect(headlineOf(play(item(lichess), { type: 'show' }))).toEqual({ tone: 'plain', text: 'The answer' });
    expect(headlineOf(play(item(lichess), { type: 'hint' }, { type: 'move', uci: 'e1e8' }))).toEqual({ tone: 'plain', text: 'Right, with a hint.' });
    expect(headlineOf(play(item(own), { type: 'move', uci: 'd2d4' }))).toEqual({ tone: 'good', text: 'A good move.' });
  });
  it('safe or not', () => {
    expect(headlineOf(play(item(HOLDS), { type: 'say', safe: true }))).toEqual({ tone: 'good', text: 'Right, it is safe.' });
    expect(headlineOf(play(item(HOLDS), { type: 'say', safe: false }))).toEqual({ tone: 'bad', text: 'This one is safe.' });
    expect(headlineOf(play(item(LOSES), { type: 'say', safe: true }))).toEqual({ tone: 'bad', text: 'This one is not safe.' });
    expect(headlineOf(play(item(LOSES), { type: 'say', safe: false }, { type: 'move', uci: 'd8d4' }))).toEqual({ tone: 'good', text: 'Right, and you found their answer.' });
    expect(headlineOf(play(item(LOSES), { type: 'say', safe: false }, { type: 'show' }))).toEqual({ tone: 'plain', text: 'Right, it is not safe.' });
  });
});

describe('what the answer does, in words', () => {
  it('names the right move, and what a longer line takes', () => {
    expect(answerWords(play(item(lichess), { type: 'move', uci: 'e1e8' }))).toEqual(['Queen from e1 takes the rook on e8, checkmate.']);
    expect(answerWords(play(item(lichess), { type: 'move', uci: 'e1e2' }))).toEqual(['Best: queen from e1 takes the rook on e8, checkmate.']);
  });
  it('a longer puzzle he solved: the first move is the idea, then what it wins', () => {
    const skewer = item({ ...lichess, fen: '3R4/5p2/4k1p1/3p4/8/5K1P/5PP1/4r3 w - - 0 44', solution: ['d8e8', 'e6d6', 'e8e1'], themes: ['endgame', 'skewer'] });
    const [one, two] = [{ type: 'move', uci: 'd8e8' }, { type: 'move', uci: 'e8e1' }] as const;
    expect(answerWords(play(skewer, one, { type: 'tick' }, two))).toEqual(['Rook from d8 to e8, check.', 'You win a rook.']);
    // missed at the second move: that one is named, and nobody has to read twice that it takes the rook
    expect(answerWords(play(skewer, one, { type: 'tick' }, { type: 'show' }))).toEqual(['Best: rook from e8 takes the rook on e1.']);
    expect(answerWords(play(skewer, { type: 'show' }))).toEqual(['Best: rook from d8 to e8, check.', 'You win a rook.']);
    // the kind that says what it is about comes before the one that only says when
    expect(itemWords(skewer).about).toBe('Attack through a piece');
    expect(badgesOf(skewer)).toEqual(['Attack through a piece', 'Few pieces left']);
  });
  it('a puzzle that gives something up says what for: the count alone would look like a loss', () => {
    const shown = (p: Partial<RushPuzzle>) => answerWords(play(item({ ...lichess, ...p }), { type: 'show' }));
    // the bishop is left behind, and the pawn stands one step from the last row
    const pawn = { fen: '8/8/7k/P7/4n3/2B5/8/7K w - - 0 1', solution: ['a5a6', 'e4c3', 'a6a7'] };
    expect(shown({ ...pawn, themes: ['promotion', 'endgame'] })).toEqual(['Best: pawn from a5 to a6.', 'You give up a bishop, but your pawn is about to become a queen.']);
    // the same with Black
    expect(shown({ fen: '7k/8/2b5/4N3/p7/7K/8/8 b - - 0 1', solution: ['a4a3', 'e5c6', 'a3a2'], themes: ['promotion'] })[1])
      .toBe('You give up a bishop, but your pawn is about to become a queen.');
    // a pawn given for a pawn: two different ones, so the second is "another one"
    expect(shown({ fen: '8/8/5k2/P1P5/8/8/8/7K w - - 0 1', solution: ['a5a6', 'f6e5', 'a6a7', 'e5d5', 'h1g1', 'd5c5', 'g1f1'], themes: ['promotion'] })[1])
      .toBe('You give up a pawn, but another one is about to become a queen.');
    // a pawn that is only near the last row by chance is not named as the reason
    expect(shown({ ...pawn, themes: ['endgame'] })[1]).toBe('You give up a bishop, but it is worth it.');
    // a bishop for a pawn, to drag the king out
    expect(shown({ fen: '4k3/5p2/8/8/2B5/5N2/8/7K w - - 0 1', solution: ['c4f7', 'e8f7', 'f3g5'], themes: ['opening'] })[1])
      .toBe('You give a bishop for a pawn, but it is worth it.');
    // checkmate needs no "but"
    expect(shown({ fen: '3r2k1/5ppp/8/8/8/8/4Q1PP/4R2K w - - 0 1', solution: ['e2e8', 'd8e8', 'e1e8'], themes: ['backRank', 'mate2'] })[1])
      .toBe('You give up your queen, and it ends in checkmate.');
  });
  it('his own position: the engine\'s first choice beside another good move', () => {
    expect(answerWords(play(item(own), { type: 'move', uci: 'd2d4' }))).toEqual(['Pawn from d2 to d4.', 'The engine\'s first choice: pawn from e2 to e4.']);
  });
  it('his own position: what the engine\'s line leads to, when it wins something', () => {
    const at = (fen: string, first: string) => play(item({ ...own, fen, solution: [first], accepted: [first] }), { type: 'show' });
    const wins = at('7k/6pp/8/n7/8/8/6PP/R5K1 w - - 0 1', 'a1a5');
    expect(answerWords(wins, ['a1a5', 'g7g6', 'a5a8', 'h8g7'])).toEqual(['Best: rook from a1 takes the knight on a5.']);
    expect(answerWords(wins)).toEqual(['Best: rook from a1 takes the knight on a5.']);
    expect(answerWords(at('7k/6pp/8/n7/8/8/6PP/R5K1 w - - 0 1', 'g1f1'), ['g1f1', 'g7g6', 'a1a5'])).toEqual(['Best: king from g1 to f1.', 'You win a knight.']);
    const mates = at('7k/5ppp/8/8/8/8/6PP/R5K1 w - - 0 1', 'g1f1');
    expect(answerWords(mates, ['g1f1', 'h7h6', 'a1a8'])[1]).toBeUndefined();
    expect(answerWords(mates, ['g1f1', 'g7g6', 'f1g1'])[1]).toBeUndefined();
    expect(answerWords(mates, ['g1f1', 'h8g8', 'a1a8'])[1]).toBe('It ends in checkmate.');
    // the best of bad moves: a line in which they take more says nothing that helps
    const saves = at('r6k/6pp/8/3p4/4P3/8/6PP/R5K1 w - - 0 1', 'e4d5');
    expect(answerWords(saves, ['e4d5', 'a8a1', 'g1f2'])).toEqual(['Best: pawn from e4 takes the pawn on d5.']);
  });
  it('his own position: what he played in the game and why it was a mistake', () => {
    expect(gameStory(own, undefined)).toEqual(['In your game you played pawn to a4.', 'That move left a piece free to take.']);
    expect(gameStory(own, 'a2a4')[0]).toBe('You played the same move in your game.');
    expect(gameStory(lichess, undefined)).toEqual([]);
  });
  it('safe or not: their answer, and what is taken', () => {
    expect(answerWords(play(item(LOSES), { type: 'say', safe: true }))).toEqual(['They answer: rook from d8 takes the knight on d4.']);
    expect(answerWords(play(item(HOLDS), { type: 'say', safe: true }))).toEqual(['Their best try: rook from d8 to d5. Nothing is lost.']);
  });
  it('safe or not: a trade is called a trade, and a loss is counted after it', () => {
    const say = (round: Partial<SafeRound>) => answerWords(play(item({ ...LOSES, ...round }), { type: 'say', safe: !!round.safe }, { type: 'show' }))[0];
    // his rook takes a rook and is taken: even
    expect(say({ safe: true, replies: [], fen: '2kr4/2p5/8/8/8/8/6PP/3R3K w - - 0 1', uci: 'd1d8', san: 'Rxd8+', line: ['c8d8'], cost: 0 }))
      .toBe('Their best try: king from c8 takes the rook on d8. Rooks are traded.');
    // he takes a pawn with the knight, and the knight is taken
    expect(say({ fen: '3r3k/8/8/8/3p4/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nxd4', line: ['d8d4'] }))
      .toBe('They answer: rook from d8 takes the knight on d4. You lose a knight for a pawn.');
    // he gives a pawn and the engine finds it just as good
    expect(say({ ...HOLDS, line: ['d8d2', 'c5e4', 'd2g2'], cost: 1 }))
      .toBe('Their best try: rook from d8 to d2. You give up a pawn, but you stand just as well.');
    // he gives the queen and it is checkmate: that is the point, there is no "but"
    expect(say({ safe: true, replies: [], fen: '3r2k1/5ppp/8/q7/8/8/P3Q1PP/4R2K w - - 0 1', uci: 'h2h3', san: 'h3', line: ['a5a2', 'e2e8', 'd8e8', 'e1e8'], cost: 0 }))
      .toBe('Their best try: queen from a5 takes the pawn on a2. You give up your queen, and it ends in checkmate.');
    // the line shows a quiet move only, but the move costs a lot
    expect(say({ replies: ['d8d7'], line: ['d8d7'], cost: 41 })).toBe('They answer: rook from d8 to d7. Your chances drop a lot.');
  });
  it('safe or not: he found an answer that works, but a stronger one was there', () => {
    const more = item({ ...LOSES, also: ['d8d7'] });
    expect(answerWords(play(more, { type: 'say', safe: false }, { type: 'move', uci: 'd8d7' })))
      .toEqual(['They answer: rook from d8 to d7. Even stronger: rook from d8 takes the knight on d4.']);
  });
});

describe('small words', () => {
  it('the tags under the board: what comes back, and what is from his own game', () => {
    expect(tagsOf(item(lichess), 'today')).toEqual([]);
    expect(tagsOf(item(own), 'today')).toEqual(['From your game']);
    expect(tagsOf({ ...item(own), why: 'again' }, 'today')).toEqual(['From your game', 'Missed before']);
    // there every position is from his games
    expect(tagsOf({ ...item(own), why: 'again' }, 'mistakes')).toEqual(['Missed before']);
    expect(tagsOf({ ...item(LOSES), why: 'again' }, 'safe')).toEqual(['Missed before']);
  });
  it('what an answer belongs to: the kinds of a puzzle, or his own weak spot; a safe move belongs to none', () => {
    expect(badgesOf(item(lichess))).toEqual(['Checkmate in one move', 'Checkmate on the back row']);
    expect(badgesOf(item({ ...lichess, themes: ['other'] }))).toEqual([]);
    expect(badgesOf(item(own))).toEqual(['Moving a piece where it gets taken']);
    expect(badgesOf(item(LOSES))).toEqual(['Moving a piece where it gets taken']);
    expect(badgesOf(item(HOLDS))).toEqual([]);
    expect(badgesOf(LOOK)).toEqual([]);
  });
  it('what happened in his game', () => {
    expect(storyOf(item(own), play(item(own), { type: 'move', uci: 'a2a4' }, { type: 'tick' }))[0]).toBe('You played the same move in your game.');
    expect(storyOf(item(LOSES), begin(item(LOSES), 0))).toEqual(['You played this move in your game.']);
    expect(storyOf(item(HOLDS), begin(item(HOLDS), 0))).toEqual([]);
    expect(storyOf(LOOK, begin(LOOK, 0))).toEqual([]);
  });
  it('a saved position says where it is from', () => {
    expect(saveWords(item(lichess))).toBe('A puzzle: Checkmate in one move');
    expect(saveWords(item(own))).toBe('A mistake from your game: Moving a piece where it gets taken');
    expect(saveWords(item(LOSES))).toBe('Safe or not?: Knight to d4');
    expect(saveWords(LOOK)).toBe('Board vision: Bishop to c5');
  });
  it('whose turn it is', () => {
    expect(turnWords(START)).toBe('White to move');
    expect(turnWords(START.replace(' w ', ' b '))).toBe('Black to move');
  });
  it('an item in the summary: its kind, and what it was about', () => {
    expect(itemWords(item(lichess))).toEqual({ kind: 'Find the move', about: 'Checkmate in one move' });
    expect(itemWords(item(own))).toEqual({ kind: 'Find the move', about: 'Moving a piece where it gets taken' });
    expect(itemWords(item(LOSES))).toEqual({ kind: 'Safe or not?', about: 'Knight to d4' });
    expect(itemWords(LOOK)).toEqual({ kind: 'Board vision', about: 'Bishop to c5' });
  });
});
