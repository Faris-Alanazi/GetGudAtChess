// What he wants to hear about his next move, in the words people use while they play: typed fast, or spoken.
import { describe, expect, it } from 'vitest';
import { asksBetter, wantsOf } from './playWants';

const all = (what: ReturnType<typeof wantsOf>, words: string[]) =>
  it.each(words.map((w) => [w]))('%s', (w) => expect(wantsOf(w)).toBe(what));

describe('he asks for the move', () => {
  all('move', [
    'what should I play?', 'what should i do', 'what do i do now', 'What now?', 'so now what', 'ok and what do I play here', 'what shall we play',
    'What would you play here?', 'what would you do if you were me', 'uh what would you play coach', 'whats the best move', 'best move?', 'What\'s my best move here',
    'which move is best', 'what is the right move', 'Which move should I make', 'what should my next move be', 'give me a move', 'just give me the move', 'tell me the best move',
    'can you just tell me what to play', 'tell me what to do', 'show me the best move', 'What do you recommend?', 'what do you suggest', 'any suggestions', 'What does the engine want me to play?',
    'what would stockfish play', 'what to play', 'what to do here', 'where should I put my knight', 'where does my bishop go', 'What can I do here?', 'is there a better move', 'whats better here',
    'i dont know what to play, what would you do', 'whats the move', 'say the move', 'pls just the answer', 'give me the answer', 'show me the solution', 'do you know the best move here',
    'how should I continue', 'I have been staring at this for ages and honestly what am I supposed to play here', 'my queen is attacked what do i do', 'what does theory say here',
    'hmm okay so he just took my pawn, what do you think I should do', 'what would be a good move here', 'any good moves', 'pick one for me', 'choose a move for me', 'please the best move only', 'i want the best move',
    'ok coach serious question, whats my best option here', 'whats my next move', 'my next move?', 'the move please', 'can i get the move', 'can you give me the best continuation', 'so what is the right thing to do', 'how would you play this position',
    'got a move for me', 'something better?', 'he attacks my rook, what should i do', 'what should i do about his attack', 'if he takes what do i do', 'you still havent told me what to play', 'just the move', 'move?',
    'i need the move now', 'stop teasing and tell me the move', 'dont give me hints, just tell me the move', 'i dont want hints i want the move', 'what do people play here', 'what do grandmasters play here', 'what do i do against that knight', 'what should i do with my rook',
    'I thought about the knight but no, what is the best one', 'which one is better, or is there something even better?', 'what else can I play', 'what would magnus play',
    'can you find me a move', 'what do i do in this opening', 'what comes next in this opening', 'what is the next move in this opening', 'what does my course say', 'where does the knight belong',
    'what would a strong player do here', 'how would magnus continue', 'my position is a mess what now', 'no seriously whats the move', 'he is attacking me what do i do',
  ]);
});

describe('he wants help, not the move', () => {
  all('help', [
    'help', 'Help me', 'can you help me here', 'hint?', 'give me a hint', 'a little hint please', 'i need a clue', 'I\'m stuck', 'no idea', 'I don\'t know', 'i have no clue what is going on',
    'i dont see anything', 'I don\'t see it', 'what should I look at?', 'what do i have to watch out for', 'what am I missing', 'am i missing something', 'is there something here', 'do I have a tactic here',
    'do i have something', 'is there anything for me', 'how do I defend this', 'how can i stop that', 'How do I save my knight?', 'which piece should I move', 'what is important here',
    'where should i look', 'where to look', 'tell me what to look for', 'point me in the right direction', 'im blank', 'my mind is blank', 'i got nothing', 'do you see something', 'what do you see here', 'is something hanging', 'is there anything hanging',
    'my rook is attacked, help', 'still no idea', 'nope i dont see it', 'any move ideas', 'what matters now', 'still nothing', 'which of my pieces is bad', 'where is my worst piece',
    'got any ideas for me', 'don\'t tell me the move, just a hint', 'how do i attack his king',
    'whats a good plan', 'what does a good player look at here', 'any thoughts', 'what are my options', 'which options do i have', 'help me choose', 'i cant decide', 'too vague', 'that doesnt help', 'another hint', 'what am i trying to do here', 'how can i save this', 'is there a way out',
    'what\'s the plan', 'whats my plan here', 'what is the idea in this position', 'any ideas', 'and now?', 'ok and now', 'what should I think about here', 'nothing comes to mind',
  ]);
});

describe('"tell me" belongs to what was said before', () => {
  all('tell', ['tell me', 'just tell me', 'show me', 'ok show me then', 'say it', 'come on, tell me', 'just say it', 'please tell me', 'spoil it', 'give it to me', 'what is it then', 'so what is it',
    'i give up tell me', 'no really tell me', 'just tell me man', 'you play it', 'can you play for me',
    'answer me', 'stop talking and tell me', 'why wont you tell me', 'can you tell me now', 'i already asked', 'you didnt answer my question', 'show me on the board', 'show me the arrow', 'draw it', 'draw an arrow']);
});

describe('anything else is not about his next move', () => {
  all(null, [
    'hi', 'thanks', 'What is a pin?', 'what does he want', 'What did his last move do?', 'why did he do that', 'what should they play', 'what would he do then', 'what can they do to me',
    'what is he up to', 'whats his plan', 'whats his idea', 'what is he threatening', 'help me understand what he wants', 'what does that bishop do', 'what is that knight doing there', 'what move did he just play',
    'im thinking about bishop g5, is that the best move', 'is that the best move?', 'was that the best move', 'was there something better before', 'what was my mistake', 'did i miss something',
    'dont tell me the move', 'dont tell me yet', 'I don\'t want to hear the answer', 'no hints please', 'i dont want a hint', 'i dont need help', 'is the plan to castle', 'should i trade queens', 'how do i play the caro kann', 'what do i normally play here',
    'can you help me with my openings', 'which one', 'what should white play', 'should my knight go to d5', 'can he take something', 'what are my chances', 'i want to resign', 'why did you stop me before', 'you are wrong', 'explain the last move',
    'why is the knight good there', 'should i move the rook or protect it', 'what happens if i take', 'and?', 'so?', 'what else', 'am I winning?', 'who is better', 'How do I stand?', 'can I take on e5?', 'what if I play knight to d5', 'should I castle', 'should i take or push', 'is my king safe', 'is e5 protected',
    'What should I have played?', 'what was better there', 'was that move ok', 'what did I do wrong', 'my last move was bad right', 'what opening is this', 'whats the name of this opening',
    'what should I train', 'what should i do to get better', 'what can I do against my time trouble next time', 'how do I get better at tactics in general', 'what should I learn next', 'how do i win more games',
    'why do I lose so much', 'this bot is annoying', 'I played this against Rook on Monday', 'what do you mean', 'what did you say', 'tell me about pins', 'tell me why', 'tell me more', 'show me why',
    'tell me what he wants', 'show me what he threatens', 'what do you think of my position', 'do you like my knight', 'what is my goal again', 'what time is it', 'which piece attacks my queen', 'what would you do without me',
    'i cant decide between rook e1 and queen d2', 'rook or queen', 'rook e1 or queen d2 which is better', 'which one would you pick', 'would you take', 'take or not', 'what if he takes', 'oh no', 'wait what', 'what just happened',
    'whats next in my course', 'dont help me', 'let me do it alone', 'no wait i want to find it', 'i want to find it myself', 'let me think', 'am i losing the rook', 'can i still win', 'do i attack or defend',
    'i thought that was the best move', 'thats the right move for him', 'whats the best way to learn this', 'what is the best move for him', 'show me his answer', 'say it again', 'tell me that again', 'i know the best move already',
    'should i play knight f3', 'is knight f3 good', 'knight f3', 'i want to castle', 'explain the position to me', 'what is the threat', 'whats the threat here', 'is my queen safe', 'what is hanging', 'ok then what', 'your turn', 'this is hard',
  ]);
});

describe('at a stop, when his move is a mistake: does he ask for the better one?', () => {
  it.each([
    'What should I have played?', 'what should i have played instead', 'what should I have done', 'What could I have done instead?', 'so what could i have played there', 'what would you have played', 'what would you have done here',
    'what was better', 'what was better there', 'What was the better move?', 'what was the best move', 'what was the right move then', 'whats the better move', 'what is the best move here', 'which move was better', 'which one was better there',
    'what would have been better', 'What would be better?', 'was there something better', 'was there a better move', 'is there something better', 'were there any better moves',
    'what should I play instead', 'so what do I play instead', 'what else could i play', 'what do you want me to play', 'what did you want me to play', 'what was i supposed to play', 'what did i have to play there',
    'show me the better move', 'tell me the right move', 'and the better move?', 'just tell me', 'tell me', 'i give up, tell me', 'say it', 'what is it then', 'whats the move', 'give me the answer', 'how should I have played that',
    'ok my knight is gone, what should i have played', 'I dont see it, what was the best move', 'what does the engine say', 'any better ideas? what would stockfish have played', 'what is the correct move here coach', 'what should my move have been',
    'alright what was the move then', 'so knight takes is bad, what else is there', 'what would magnus have played', 'which square should the knight have gone to', 'where should my knight have gone', 'what else was there', 'how could i have played it better',
    'what is the engine move', 'what was the engine move', 'what would a good player have done here', 'ok tell me what i should have played', 'i have looked and i cant find it, tell me', 'and instead?', 'instead what', 'what did i miss there, what was the move',
    'what does stockfish want', 'whats stockfish say', 'what did you expect me to play', 'where should i have moved the knight', 'where should i have put it', 'which piece should i have moved', 'what move did you want', 'okay you win, what was it',
    'whats the alternative', 'any alternatives', 'and whats the right way to play it', 'what was your move', 'what was your idea', 'just give it to me', 'what did i have to do instead', 'the answer?', 'what would you play instead',
    'please the move', 'better?', 'something better?', 'what is it you want me to play', 'what would you have gone for', 'hit me with the best move', 'can i see the better move', 'i want to know the better move', 'no idea just say it', 'i give up',
    'then what do i play', 'can you tell me what was better', 'could you show me the better one', 'I want to see the best move', 'any better move', 'was there anything better than that', 'what do you suggest instead', 'so whats the solution', 'I tried, now tell me', 'the best move please',
  ].map((w) => [w]))('yes: %s', (w) => expect(asksBetter(w)).toBe(true));

  it.each([
    'oh no my knight', 'why', 'why is that bad', 'Why was that a mistake?', 'what happens now', 'what does he play', 'tell me why', 'show me why', 'explain', 'can I just take back', 'can i take it back', 'but then i take his knight',
    'was that the best move', 'was that really bad', 'is that the best move?', 'was my move bad', 'what was my mistake', 'what did I do wrong', 'what was wrong with it', 'did i miss something', 'how bad is it', 'am I losing now',
    'was bishop c4 better', 'would bishop c4 have been better', 'is knight d4 better', 'should I have played bishop c4', 'what if i play bishop c4 instead', 'what was better about it', 'why is that better', 'ok', 'damn', 'i didnt see that',
    'what should I look at', 'give me a hint', 'i dont know', 'dont tell me the better move', 'let me find it', 'i want to find the better move myself', 'take it back', 'keep it', 'what did he threaten', 'what was his threat', 'what was his idea', 'what was the point of his move',
    'what is the lesson here', 'how often do I do this', 'who is better now', 'what was better for him', 'what should he have played',
    'i thought that was the best move', 'i thought taking was better', 'what would you do, take it back or keep it', 'thats the right move for him', 'nice, whats the best way to learn this', 'not my best move', 'that wasnt my best move',
    'what is his best move', 'whats his best move now', 'what is the best move for him', 'is there something better for him', 'does he have something better', 'i know the better move', 'i saw the better move', 'show me his answer', 'say it again', 'say that again',
    'was there a way to avoid it', 'how do i avoid this', 'i dont find it', 'was it a blunder', 'can i trick him', 'that was a good move from him', 'he played better', 'the bishop move was better i think', 'knight d4 is better right', 'should i give up',
    'can you show me what he does', 'show me how he takes', 'show me what happens', 'tell me what happens next', 'what was that', 'what is he doing', 'and now what does he do', 'what do i lose', 'whats wrong with that', 'what if he doesnt take', 'should i keep it', 'is there a way to still win', 'and if my queen takes back', 'can my queen take back', 'yeah i see it now', 'how do i get better at this', 'better for who',
  ].map((w) => [w]))('no: %s', (w) => expect(asksBetter(w)).toBe(false));
});
