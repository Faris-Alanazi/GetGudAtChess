// While a question of the lesson is open, nothing the coach says may answer it. What passes and what is stopped.
import { describe, expect, it } from 'vitest';
import { guard, heardSoFar, repeats, type Heard } from './lessonGuard';

const heard = (open: Heard['open'], asked: string, ...his: string[]): Heard => heardSoFar(open, asked, ['Move 21. It\'s about even. You played Ne5.'], his);
/** "What do they play?" is open. */
const find = (...his: string[]) => heard('find', 'It\'s their turn. What do they play?', ...his);
const ok = (x: string, h: Heard) => expect([x, guard(x, h)]).toEqual([x, null]);
const stopped = (x: string, h: Heard) => expect([x, typeof guard(x, h)]).toEqual([x, 'string']);

describe('what a coach may say while a question is open', () => {
  it('turns a question back, waits, comforts and jokes', () => {
    for (const x of [
      'That\'s exactly what I want you to find.', 'Do you want a hint?', 'Good question, and it\'s yours to answer.', 'Take your time.', 'No hurry.',
      'Fair question.', 'It\'s their move here, not yours.', 'You tried that one already.', 'I\'d give it away if I said that.', 'The app checks every move for you.',
      'My mistake, say it again.', 'You lost me there.', 'Happens to everyone.', 'That\'s what they all say.', 'Name the piece and its square, or play it on the board.',
      'All right, one more look.', 'Take a guess, it costs nothing.', 'I can\'t tell you that yet.', 'You have White here.', 'We\'ll get to that right after this.',
    ]) ok(x, find());
  });

  it('may use what he has named himself, and what the page has said', () => {
    ok('Which bishop move do you mean?', find('is it the bishop?'));
    ok('The queen can\'t get to f7 from there.', find('queen f7'));
    ok('Your knight on e5 is still waiting for an answer.', find());
    stopped('Which bishop move do you mean?', find());
    ok('A fork is one piece attacking two at once.', find('what is a fork'));
    stopped('A fork is what you missed here.', find('what is a fork'));
    // a guess of his, said back as a fact, tells him that he is right
    stopped('There is a fork, as you say.', find('is there a fork?'));
    ok('Which fork do you see?', find('is there a fork?'));
  });

  it('a move he has tried is no secret: what came of it may be said', () => {
    const tried = heardSoFar('find', 'It\'s their turn. What do they play?', ['Move 17. You played ...Qxc6.', 'Not that one. After Qxc6+ you play ...bxc6 and nothing is lost.'],
      ['the queen takes my queen', 'what is wrong with that, he is just trading']);
    ok('Nothing is wrong with that trade: queen takes on c6, your pawn takes back, and you lost nothing.', tried);
    ok('The queen trade on c6 costs you nothing, so I am after something else.', tried);
    stopped('That trade is fine, but look at your bishop.', tried);
  });

  it('names nothing he has not named', () => {
    for (const x of ['Look at the bishop.', 'Something on f3 is alone.', 'Look at Bxf3.', 'There is a fork.', 'Look at the kingside.', 'What did you leave unprotected?', 'Your king is in danger.',
      'Can they check you?', 'Think about what they can take.', 'It was hanging.', 'Watch the diagonal.', 'They want to win a piece.', 'Look at the left side.', 'It loses something.']) stopped(x, find());
  });

  it('never says whether he is right', () => {
    const h = find('is it the bishop?', 'knight takes');
    for (const x of ['Yes.', 'Yes, the bishop.', 'No, not the bishop.', 'Right, which bishop move?', 'That\'s right.', 'Close.', 'Not quite.', 'You\'re close.', 'Good idea.', 'Exactly.', 'You\'ve got it.',
      'That\'s it.', 'Nice try.', 'You\'re on the right track.', 'It\'s not the knight.', 'That would be a mistake.', 'That is a good move.', 'Interesting idea.', 'Warm.', 'It isn\'t that one.']) stopped(x, h);
  });

  it('is easier when he is only asked what he was thinking: nothing is right or wrong there', () => {
    const mind = heard('mind', 'What did you have in mind with Ne5?');
    for (const x of ['Right, the knight.', 'Good, that helps.', 'I see.', 'Did you want to win something, or were you worried about something?', 'Fair enough.', 'Every mistake has a reason.']) ok(x, mind);
    for (const x of ['Good idea.', 'That was a bad plan.', 'Did you see the pawn?', 'You left it unprotected.', 'It just loses a piece.']) stopped(x, mind);
  });
});

describe('the open question, asked again', () => {
  it('is the page\'s job: such a sentence is left out', () => {
    expect(repeats('So, what do they play?', find())).toBe(true);
    expect(repeats('What would they play now?', find())).toBe(true);
    expect(repeats('What was the idea?', heard('mind', 'What did you have in mind with Ne5?'))).toBe(true);
    expect(repeats('So what were you thinking?', heard('mind', 'Why Ne5?'))).toBe(true);
    expect(repeats('Is it safe now?', heard('test', 'I took their bishop off the board. Is Ne5 safe now?'))).toBe(true);
    expect(repeats('Which move did you want to play next?', heard('show_plan', 'Show me. What did you want to play next?'))).toBe(true);
  });
  it('other questions stay', () => {
    expect(repeats('Do you want a hint?', find())).toBe(false);
    expect(repeats('Which rook do you mean?', find('the rook'))).toBe(false);
    expect(repeats('Shall I show you?', find())).toBe(false);
    expect(repeats('That\'s what I want to know from you.', find())).toBe(false);
  });
});
