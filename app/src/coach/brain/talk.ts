// How the coach talks: every sentence of a lesson that is not about the position itself (those come from judge.ts, scene.ts
// and core/why.ts), in three styles. The facts are the same in all three; only the tone changes. Plain English, short
// sentences. A line is never said twice in a row (`talker` remembers the last one of each kind).
import type { LineId } from '../../framework/lines';
import type { Thinking } from './judge';
import type { GoodMoment, MomentKind } from './moments';
import { clockWords, seconds } from './scene';

export type Style = 'gentle' | 'straight' | 'roast';
export const STYLES: { id: Style; name: string; what: string }[] = [
  { id: 'gentle', name: 'Gentle', what: 'Patient and kind.' },
  { id: 'straight', name: 'Straight', what: 'Short and direct.' },
  { id: 'roast', name: 'Roast me', what: 'The same facts, with jokes about your moves.' },
];
export const isStyle = (s: unknown): s is Style => STYLES.some((x) => x.id === s);

/** How the game went, for the first sentence. */
export type GameStory = 'slip' | 'blow' | 'slide' | 'time' | 'draw_slip' | 'draw' | 'win' | 'clean';
/** What he said he had in mind. The first six are his buttons; the last two he can only say in his own words. */
export type Mind = 'win' | 'fear' | 'safe' | 'fast' | 'none' | 'forgot' | 'unseen' | 'plan';
export const MINDS: { id: Mind; say: string }[] = [
  { id: 'win', say: 'I wanted to win something' },
  { id: 'fear', say: 'I was worried about something' },
  { id: 'safe', say: 'I thought it was safe' },
  { id: 'fast', say: 'I played fast' },
  { id: 'none', say: 'I had no plan' },
  { id: 'forgot', say: 'I don\'t remember' },
];

/** The same as something he says: a button's words, or what the coach thinks he heard. */
export const MIND_SAYS: Record<Mind, string> = {
  ...(Object.fromEntries(MINDS.map((x) => [x.id, x.say])) as Record<Mind, string>),
  unseen: 'I didn\'t see something', plan: 'I had a calm plan of my own',
};

type Say<F> = (f: F) => string | null;
type Lines<F> = Record<Style, (string | Say<F>)[]>;
/** The same words in every style. */
const all = <F>(...x: (string | Say<F>)[]): Lines<F> => ({ gentle: x, straight: x, roast: x });

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five'];
export const count = (n: number): string => COUNT[n] ?? String(n);
const every = (n: number): string => (n === 2 ? 'both' : `all ${count(n)}`);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the start ----------

const HELLO: Record<GameStory, Lines<object>> = {
  slip: {
    gentle: ['This one hurts, because you played well enough to win it.', 'You had a winning game here. Let\'s find out where it went.'],
    straight: ['You were winning this one, and it got away.', 'This was a won game. Let\'s see where you lost it.'],
    roast: ['You had this game in your pocket. There was a hole in the pocket.', 'You were winning. Don\'t worry, you fixed that.', 'You did the hard part and got the winning position. Then came the easy part.'],
  },
  blow: {
    gentle: ['You were in this game the whole time, until one move changed it.', 'Most of this game was fine. One move made the difference.'],
    straight: ['One move decided this game.', 'You were still in this game. Then came one move.'],
    roast: ['You played a whole game of chess, and then you played that one move.', 'One move. That\'s all it took.', 'It was going so well. And then you had an idea.'],
  },
  slide: {
    gentle: ['Nothing terrible happened here. A few small things added up.', 'You lost this one slowly, and slow things are easy to fix.'],
    straight: ['No single disaster here, just a few small leaks.', 'This one went away little by little.'],
    roast: ['You didn\'t lose this game. You leaked it.', 'Nobody beat you here. It was more like slowly falling asleep.'],
  },
  time: {
    gentle: ['Your position was fine. Only the clock beat you.', 'You didn\'t lose this one on the board. The time ran out.'],
    straight: ['The position was fine. You lost on time.', 'The clock lost you this game, not the board.'],
    roast: ['You lost to a clock. It doesn\'t even know how to play.', 'Good position, no time. Like a nice car without petrol.'],
  },
  draw_slip: {
    gentle: ['A draw, and you were winning. We can see where the other half point went.', 'You were winning this one. Let\'s find the half point.'],
    straight: ['You were winning and got a draw.', 'Half a point got away here. Let\'s see where.'],
    roast: ['You were winning, and then you said: let\'s call it even. Very generous.', 'You had the whole cake and gave half of it away.'],
  },
  draw: {
    gentle: ['A fair draw. There is still something to learn in it.'],
    straight: ['A draw. Here is what could have been more.'],
    roast: ['A draw. Nobody won, and you can both be a little sorry.'],
  },
  win: {
    gentle: ['Well played, you won! Even a won game has something to teach.', 'You won this one. Let\'s make the next win easier.'],
    straight: ['You won. They still had their chances, and you gave them.', 'A win. These are the moments where it could have turned.'],
    roast: ['You won. Your opponent helped, and you helped them right back.', 'You won! Let\'s look at the moments where you tried not to.'],
  },
  clean: {
    gentle: ['You kept this game clean. I have nothing to correct.'],
    straight: ['No big mistakes in this game. Nothing to correct.'],
    roast: ['I looked for something to complain about. I found nothing, and I looked twice.'],
  },
};

const nr = (g: GoodMoment): string => `move ${g.moveNumber}`;
const GOOD: Record<GoodMoment['what'], Lines<GoodMoment>> = {
  brilliant: {
    gentle: [(g) => `First the good: ${g.san} at ${nr(g)} was brilliant.`],
    straight: [(g) => `First the good: ${g.san} at ${nr(g)} was brilliant.`],
    roast: [(g) => `First the good, and I mean it: ${g.san} at ${nr(g)} was brilliant. Who was that?`],
  },
  great: {
    gentle: [(g) => `First the good: ${g.san} at ${nr(g)} was a great move.`],
    straight: [(g) => `First the good: ${g.san} at ${nr(g)} was a great move.`],
    roast: [(g) => `First the good: ${g.san} at ${nr(g)} was a great move. Yes, I noticed.`, (g) => `I'll say something nice first: ${g.san} at ${nr(g)}. Great move. Enjoy it.`],
  },
  mate: {
    gentle: [(g) => `First the good: you saw the checkmate, ${g.san}.`],
    straight: [(g) => `First the good: you saw ${g.san} and ended it.`],
    roast: [(g) => `First the good: ${g.san}. You finished it, so I can't be too hard on you.`],
  },
  found: {
    gentle: [(g) => `First the good: at ${nr(g)} one move was clearly the best, and you found it: ${g.san}.`],
    straight: [(g) => `First the good: at ${nr(g)} there was one clearly best move, and you found it: ${g.san}.`],
    roast: [(g) => `First the good: at ${nr(g)} there was one clearly best move, ${g.san}, and you found it. I was surprised too.`],
  },
  stopped: {
    gentle: [(g) => `First the good: at ${nr(g)} they threatened ${g.about}, and you stopped it with ${g.san}.`],
    straight: [(g) => `First the good: at ${nr(g)} they threatened ${g.about}, and ${g.san} stopped it.`],
    roast: [(g) => `First the good: at ${nr(g)} they threatened ${g.about}, and you stopped it with ${g.san}. So you do know how.`],
  },
  steady: {
    gentle: [(g) => `First the good: you played ${g.n} moves in a row without a mistake.`],
    straight: [(g) => `First the good: ${g.n} moves in a row without a mistake.`],
    roast: [(g) => `First the good: ${g.n} moves in a row without a mistake. I counted twice.`],
  },
};

const AGENDA: Lines<{ n: number }> = {
  gentle: [({ n }) => (n === 1 ? 'There is one moment I\'d like to look at with you. You do the thinking, I check it.' : `Let's look at ${count(n)} moments together. You do the thinking, I check it.`)],
  straight: [({ n }) => (n === 1 ? 'One moment is worth your time. You do the thinking, I check it.' : `${capital(count(n))} moments. You do the thinking, I check it.`)],
  roast: [({ n }) => (n === 1 ? 'There is one moment we need to talk about. You think, I check.' : `${capital(count(n))} moments we need to talk about. You think, I check.`)],
};

/** A game he lost without one costly move: there is nothing to stop at. */
const NOTHING: Lines<object> = {
  gentle: ['There isn\'t one move I could point at. Every step was small.'],
  straight: ['There is no single move worth stopping at.'],
  roast: ['I can\'t even point at one move. That\'s almost an art.'],
};

// ---------- what he had in mind ----------

const ASK_MIND: Lines<{ san: string }> = {
  gentle: [({ san }) => `What did you have in mind with ${san}?`, ({ san }) => `What was your idea with ${san}?`],
  straight: [({ san }) => `What did you have in mind with ${san}?`, ({ san }) => `Why ${san}?`],
  roast: [({ san }) => `${san}. Explain yourself.`, ({ san }) => `${san}. Walk me through it, slowly.`, ({ san }) => `So. ${san}. What was the idea?`],
};
/** No time on the clock: nobody had a plan there. */
const SCRAMBLE: Lines<{ clock: number }> = all(({ clock }) => `You had ${clockWords(clock)} left here, so I won't ask what you were thinking. Now you have all the time you need.`);

const SHOW_PLAN = all<object>('Show me. Your move is on the board, and let\'s say they do nothing. What did you want to play next?');
const SHOW_FEAR = all<object>('Show me on the board: which move of theirs were you worried about?');

const SAID_SAFE: Lines<{ kind: MomentKind }> = {
  gentle: [({ kind }) => (open(kind) ? 'Let\'s check that together.' : 'It was safe. There was just something better to do.')],
  straight: [({ kind }) => (open(kind) ? 'Let\'s test that.' : 'It was safe. But you could have done more.')],
  roast: [({ kind }) => (open(kind) ? 'Safe. Interesting word. Let\'s test it.' : 'It was safe. So is staying in bed.'), ({ kind }) => (open(kind) ? 'Your piece would like to see the paperwork on that.' : 'Safe, yes. Useful, less so.')],
};
/** The move itself let something happen, or left something standing. */
const open = (kind: MomentKind): boolean => kind === 'unsafe' || kind === 'threat';

export interface Haste { spent?: number; clock?: number }
/** Was it really fast, and was there time? */
export function hasteOf({ spent, clock }: Haste): 'rushed' | 'clock' | 'slow' | 'unknown' {
  if (clock !== undefined && clock < 30) return 'clock';
  if (spent === undefined) return 'unknown';
  if (spent > 12) return 'slow';
  return clock === undefined ? 'unknown' : 'rushed';
}
const SAID_FAST: Record<ReturnType<typeof hasteOf>, Lines<Haste>> = {
  rushed: {
    gentle: [(h) => `${capital(seconds(h.spent!))}, with ${clockWords(h.clock!)} still on your clock. You had time for one more look, so let's take it now.`],
    straight: [(h) => `${capital(seconds(h.spent!))}, with ${clockWords(h.clock!)} left. You had the time. Take it now.`],
    roast: [(h) => `${capital(seconds(h.spent!))}. You had ${clockWords(h.clock!)} left. What were you saving it for?`, (h) => `${capital(seconds(h.spent!))}, with ${clockWords(h.clock!)} in the bank. They don't let you take it home.`],
  },
  clock: {
    gentle: [(h) => `You had only ${clockWords(h.clock!)} left, so that's the clock's mistake as much as yours. Now take your time.`],
    straight: [(h) => `You had ${clockWords(h.clock!)} left. That was the clock. Look at it now without one.`],
    roast: [(h) => `With ${clockWords(h.clock!)} left I'd panic too. No clock now, so no excuses.`],
  },
  slow: {
    gentle: [(h) => `You took ${seconds(h.spent!)} for it, so it wasn't the speed. Let's see what it was.`],
    straight: [(h) => `You took ${seconds(h.spent!)}. That isn't fast. Something else went wrong.`],
    roast: [(h) => `You took ${seconds(h.spent!)}. That isn't fast. Try another excuse.`],
  },
  unknown: all('Then take your time now.'),
};
const SAID_NONE: Lines<object> = {
  gentle: ['Good that you say it. Then let\'s see what the position was asking for.'],
  straight: ['Honest answer. Then the position has to tell you what to do.'],
  roast: ['No plan. At least you\'re honest.', 'No plan. I could tell.'],
};
const SAID_FORGOT: Lines<object> = {
  gentle: ['No problem. Look at it with fresh eyes.'],
  straight: ['Then look at it fresh.'],
  roast: ['I wouldn\'t want to remember it either.', 'Convenient. Let\'s look at it again.'],
};
/** He can't show the move he meant. */
const NOT_SURE = all<object>('That\'s fine. Let\'s look at the position.');
/** The move he showed cannot be played there. `why`: what forbids it, when the board shows it (core/cantPlay.ts). */
const CANT_PLAY: Lines<{ why?: string }> = all(({ why }) => (why ? `${why} Try another one.` : 'That move isn\'t possible here. Try another one.'));
/** The engine did not answer: nothing is said about his move. */
const NO_ENGINE = all<object>('I couldn\'t check that one, the engine didn\'t answer. Play it again.');
/** The same for "what if I play…?". */
const NO_LOOK = all<object>('I couldn\'t look at that one, the engine didn\'t answer. Ask me again.');

// ---------- he finds it himself ----------

const FIND_REPLY: Lines<object> = {
  gentle: ['Now it\'s their turn. What do they play?', 'You let go of the piece. What do they play now?'],
  straight: ['It\'s their turn. What do they play?', 'You let go of the piece. Now find their move.'],
  roast: ['You let go of the piece. Now be your opponent, and be mean: what do you play?', 'Now it\'s their turn, and they\'re smiling. What do they play?'],
};
const FIND_THREAT: Lines<{ prev?: string }> = all(
  ({ prev }) => `Go back one move${prev ? `. They just played ${prev}` : ''}. What are they threatening?`,
  ({ prev }) => `One move back${prev ? `, right after ${prev}` : ''}. If it was their turn again, what would they play?`,
);
const FIND_CHANCE: Lines<object> = {
  gentle: ['There was something here for you. Can you find it?', 'This position had a present for you. What would you play?'],
  straight: ['There was something here for you. Find it.', 'You had a chance here. What is it?'],
  roast: ['There was something here for you. It was practically waving. Find it.', 'You walked past something. Go back and pick it up.'],
};
const FIND_BETTER: Lines<object> = all('There was a better move. What would you play now?', 'Look again: what would you play here?');
const TOO_DEEP = all<object>('Nobody finds this one at the board, so I won\'t ask. Here is what happened.');

const RIGHT_FIRST: Lines<object> = {
  gentle: ['Yes, that\'s it!', 'Very good. You see it.', 'Exactly.'],
  straight: ['Yes.', 'That\'s it.', 'Right.'],
  roast: ['There it is! Now do that during the game.', 'Look at you. Where was this during the game?', 'Correct. So your eyes do work.'],
};
const RIGHT_LATER: Lines<object> = {
  gentle: ['That\'s it. You got there.', 'Yes! Good that you kept looking.'],
  straight: ['Now you have it.', 'Yes, that one.'],
  roast: ['There we go. The game gives you only one try, though.', 'Found it. The search party can go home.'],
};
const WRONG: Lines<object> = {
  gentle: ['Not this one.', 'Not quite.', 'Close, but no.'],
  straight: ['No.', 'Not that one.', 'Look again.'],
  roast: ['No. But I like the confidence.', 'Bold. Wrong, but bold.', 'That\'s a move. It isn\'t the move.'],
};
const NEAR: Lines<object> = { gentle: ['Good idea.'], straight: ['Nearly.'], roast: ['Warm. Not hot.'] };
const SHOWN: Lines<object> = {
  gentle: ['Here it is.', 'No shame in that. Look.'],
  straight: ['This is it.', 'Here.'],
  roast: ['Fine, I\'ll do it.', 'Here. Put it on your fridge.'],
};
const ENOUGH: Lines<object> = all('Three tries are enough. Look.');

interface Hint { piece?: string; square: string; whose: 'mine' | 'theirs'; moves: boolean }
const HINT: Lines<Hint> = all(
  ({ piece, square, whose, moves }) => (moves ? `A hint: ${piece ? `your ${piece}` : 'the piece'} on ${square} moves.` : `A hint: look at ${whose === 'mine' ? 'your' : 'their'} ${piece ?? 'piece'} on ${square}.`),
);

// ---------- how often ----------

/** `again`: how many times it came up before in this same game. */
export interface HabitFacts { n: number; games: number; first: boolean; again: number }
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const nth = (n: number): string => ORDER[n - 1] ?? 'umpteenth';
const HABIT: Lines<HabitFacts> = {
  gentle: [(h) => habitWords(h) ?? null],
  straight: [(h) => habitWords(h) ?? null],
  roast: [
    (h) => (h.again ? `${capital(nth(h.again + 1))} time in one game. You're consistent, I'll give you that.` : h.n >= 10 ? `${h.n} times in your last ${h.games} games. At this point it's an opening.` : habitWords(h)),
    (h) => (h.again ? `The ${nth(h.again + 1)} one of these in one game. Do they come in a box?` : h.n >= 10 ? `${h.n} times in your last ${h.games} games. Other people collect stamps.` : null),
    (h) => (h.again ? `That's the ${nth(h.again + 1)} time in this game. Your opponent sends flowers.` : h.n >= 10 ? `${h.n} of these in your last ${h.games} games.${h.first ? ' Nothing costs you more, not even your internet.' : ' I stopped being surprised.'}` : null),
  ],
};
function habitWords(h: HabitFacts): string | null {
  if (h.again) return `That's the ${nth(h.again + 1)} time in this game.`;
  if (h.first) return `This happened ${h.n} times in your last ${h.games} games. Nothing costs you more right now.`;
  if (h.n >= 3) return `This happened ${h.n} times in your last ${h.games} games.`;
  if (h.games >= 30) return 'This one is rare for you.';
  return null;
}

// ---------- he talks back: his own words, small talk, and the way back to the question ----------

/** He says what he did not see. */
const SAID_UNSEEN: Lines<object> = {
  gentle: ['Good that you tell me. Seeing it is a habit, and you can learn it.', 'That helps me. We can train that.'],
  straight: ['Good to know. Then the look was missing, not the idea.', 'Clear. That can be trained.'],
  roast: ['You didn\'t see it. It saw you.', 'It wasn\'t hiding, you know.'],
};
/** What he had not seen is the answer to the next question: that one is not asked any more. */
const SAW_IT: Lines<object> = { gentle: ['And that was exactly it.'], straight: ['That was it.'], roast: ['That was it. Now you see it.'] };
/** A quiet plan: a piece out, the king to safety. */
const SAID_PLAN: Lines<object> = {
  gentle: ['That\'s a sensible thing to want. Let\'s see if there was time for it.'],
  straight: ['A normal plan. Let\'s see if there was time for it.'],
  roast: ['Very sensible. The board had other plans.', 'A calm plan. Let\'s see how calm it was here.'],
};
/** He wanted to win something, and his move did take something. */
const TOOK_IT: Lines<{ what: string; cost: boolean }> = {
  gentle: [({ what, cost }) => (cost ? `And you did get ${what}. Let's see what it cost.` : `And you did get ${what}. There was more to get.`)],
  straight: [({ what, cost }) => (cost ? `You got ${what}. Now look at the price.` : `You got ${what}. There was more to get.`)],
  roast: [({ what, cost }) => (cost ? `You got ${what}. You didn't ask about the price.` : `You got ${what} and stopped looking.`)],
};

/** The question that is open: asked again in short after something else, and explained when he did not get it. */
export type OpenKind = 'mind' | 'plan' | 'fear' | 'reply' | 'threat' | 'move';
interface OpenFacts { it: string }
const BACK: Record<OpenKind, Lines<OpenFacts>> = {
  mind: all(({ it }) => `So, what did you have in mind with ${it}?`, ({ it }) => `Now you: what was your idea with ${it}?`, ({ it }) => `Back to ${it}. What were you thinking?`),
  plan: all('So show me: what did you want to play next?', 'Now your move: what did you want to play next?'),
  fear: all('So show me: which move of theirs were you worried about?', 'Back to it: which move of theirs worried you?'),
  reply: all('So, what do they play now?', 'Back to the board: what do they play?'),
  threat: all('So, if it was their turn again, what would they play?', 'Back to the board: what are they threatening?'),
  move: all('So, what would you play here?', 'Back to the board: what would you play?'),
};
const EXPLAIN: Record<OpenKind, Lines<OpenFacts>> = {
  mind: all(({ it }) => `I want to know what you were thinking when you played ${it}. There is no wrong answer, and it's the part we can change.`),
  plan: all('Your move is on the board. Now I give you one more move, as if they did nothing. What did you want to do with it?'),
  fear: all('Look at the board as if it was their turn. Which move of theirs were you afraid of? Play it, or say it.'),
  reply: all('Your move is on the board, and now they may answer. Find their best move. Play it, or say it.'),
  threat: all('This is the board before your move. Look at it as if it was their turn: what would they do to you? Play it, or say it.'),
  move: all('This is the board before your move. Find a better one. Play it, or say it.'),
};

/** What he said makes no sense to the rules: first in other words, then with what always works. */
const LOST: Lines<object> = {
  gentle: ['I\'m sorry, I didn\'t get that. Can you say it in other words?', 'I\'m not sure what you mean. Can you say it differently?'],
  straight: ['I didn\'t get that. Say it in other words.', 'I didn\'t catch that. Once more?'],
  roast: ['I heard words. I didn\'t hear an answer. Try it in other words.', 'That went over my head, and I\'m the coach. Once more?'],
};
const LOST_AGAIN: Record<'mind' | 'board' | 'test' | 'talk' | 'game', Lines<object>> = {
  game: all('I still don\'t get it. Ask me about the board, or just play on.'),
  mind: all('I still don\'t get it. Press one of the answers below, that always works.'),
  board: all('I still don\'t get it. Just play the move on the board.'),
  test: all('I still don\'t get it. Press one of the two buttons.'),
  talk: all('I still don\'t get it. You can ask me about a move, or just go on.'),
};
/** His words fit more than one move, or too many. */
const WHICH: Lines<object> = all('That fits more than one move. Which one do you mean?', 'There are a few of those. Which one?');
const WHICH_PIECE: Lines<object> = all('That could be many moves. Which piece, and where to?');
/** What the coach thinks he heard, on a button below. */
const MEAN: Lines<object> = all('Let me check that I got you. Do you mean this?', 'Do you mean this?');
/** Only the piece, not where it goes. `is`: whether it is the one that moves in the answer. `square`: where it stands, when he named one of several. */
const PIECE: Lines<{ piece: string; is: 'yes' | 'no' | 'open'; square?: string }> = all(({ piece, is, square }) =>
  (is === 'no' ? `Not the ${piece}${square ? ` on ${square}. I have another one in mind.` : '. I have another piece in mind.'}` : `The ${piece}${is === 'yes' ? ', yes' : ''}. Where does it go?`));
const NO_SUCH: Record<'check' | 'mate', Lines<object>> = {
  mate: all('There is no checkmate in one move here.'),
  check: all('There is no such check here.'),
};

/** He asks what he is to find out himself: before he has told his side, with the offer of a hint, and when he has had it. */
const FIRST_YOU: Lines<object> = {
  gentle: ['We\'ll get to that in a moment. First I\'d like to hear your side.'],
  straight: ['In a moment. First your side.'],
  roast: ['Patience. First your side of the story.', 'I\'ll tell you mine when you\'ve told me yours.'],
};
const NOT_YET: Lines<object> = {
  gentle: ['That\'s the right question, and I think you can answer it yourself. Would a hint help?'],
  straight: ['That\'s for you to find out. Do you want a hint?'],
  roast: ['Nice try. You find it, I check it. Or do you need a hint?', 'If I tell you, only I get better. A hint, maybe?'],
};
const YOU_FIND: Lines<{ square: string }> = all(({ square }) => `That's what I want you to find. Look at ${square} again. If you'd rather see it, say "show me".`);
/** Something he will hear when this one is done. */
const LATER: Lines<object> = all('I\'ll tell you when we\'re through with this one.');
/** "A hint" where there is none to give. */
const NO_HINT: Record<'mind' | 'show' | 'test', Lines<object>> = {
  mind: all('You don\'t need one here, there is no wrong answer. Just tell me what you were thinking.'),
  show: all('Only you can know this one. If you don\'t remember, just say so.'),
  test: all('Look at the lit squares: something is different there.'),
};
const GUESS: Lines<object> = all('Take a guess. Yes or no?');
/** Something he asks for that is not there. */
// ---------- he talks while he plays ----------
/** The game is stopped, and he says "go on": that may mean both. */
const TAKE_OR_KEEP: Lines<object> = {
  gentle: ['What would you like: take your move back, or keep it?'],
  straight: ['Take your move back, or keep it?', 'You decide: take your move back, or keep it.'],
  roast: ['So? Take it back, or live with it?', 'Take it back or keep it. One of the two is smart.'],
};
/** The game is stopped, and he wants to hear the better move: he looks for it once himself. */
const SEEK_FIRST: Lines<object> = {
  gentle: ['Take your move back and look for it in peace. Ask me once more, and I tell you.'],
  straight: ['Take your move back and look for it yourself first. Ask me once more, and I tell you.'],
  roast: ['Take your move back and look for it. You have eyes. Ask me once more, and I tell you, with a sigh.'],
};
/** He asks a second time, or he has found it: the better move, by its name. */
const BETTER_NOW: Lines<{ it: string }> = {
  gentle: [({ it }) => `The better move was ${it}. Take yours back and play it.`],
  straight: [({ it }) => `The better move was ${it}. Take yours back and play it.`],
  roast: [({ it }) => `Fine: ${it}. Take your move back and play it, and we never talk about this.`],
};
/** He said "take it back", and it is back. */
const ITS_BACK: Lines<object> = {
  gentle: ['It\'s back. Take your time.'],
  straight: ['It\'s back. Look again.'],
  roast: ['It\'s back. I saw nothing.'],
};
/** He names a move of his in a game that goes on: "yes", or the button under it, plays it. */
const PLAY_IT: Lines<{ it: string }> = {
  gentle: [({ it }) => `Shall I play ${it} for you? If something is wrong with it, I tell you at once, and you can take it back.`],
  straight: [({ it }) => `Shall I play ${it}? If something is wrong with it, I tell you at once.`],
  roast: [({ it }) => `Shall I play ${it}? Say yes, and we both find out.`],
};
/** "Test me", "one more like it", "I want to practise this", while he is playing. */
const AFTER_GAME: Lines<object> = all('That\'s for after the game. Now we play.');
/** He names a move, and it is not his turn. */
const THEIR_TURN: Lines<object> = all('It\'s their turn now. Let\'s see what they do first.');
/** "Go on", in a game that goes on. */
const PLAY_ON: Lines<object> = {
  gentle: ['Play on whenever you like. I\'m watching with you.'],
  straight: ['Play on. I watch every move.'],
  roast: ['Play on. I watch every move, with one hand over my eyes.'],
};
/** He wants to hear the move, or a hint, and there is no key: the three questions, as they stand beside the board. */
const LOOK_FIRST: Lines<object> = {
  gentle: ['You find it, one question at a time. What can they do to you? What can you do to them? Is there a better move?'],
  straight: ['You find it. What can they do to you? What can you do to them? Is there a better move?'],
  roast: ['Nice try. What can they do to you? What can you do to them? Is there a better move? Three questions, no secrets.'],
};

const NONE_THERE: Record<'test' | 'more' | 'end' | 'hint' | 'takeBack', Lines<object>> = {
  takeBack: all('There is no move to take back now.'),
  hint: all('You don\'t need a hint now: the answer is out. Ask me about a move, or go on.'),
  test: all('I have no test for this one.'),
  more: all('I found no other one like it in your games.'),
  end: all('That was the whole lesson.'),
};

const WAIT: Lines<object> = {
  gentle: ['Of course. Take all the time you need.'],
  straight: ['Take your time.'],
  roast: ['Take your time. For once there is no clock.', 'I\'ll wait. I\'m good at that.'],
};
/** He goes on without an answer to the first question. */
const GO_ON: Lines<object> = {
  gentle: ['That\'s fine. Then let\'s look at the position.'],
  straight: ['Fine. Then the position.'],
  roast: ['No comment? Then the board has to talk.'],
};
/** "That's not what I meant." */
const TAKEN_BACK: Lines<object> = {
  gentle: ['I\'m sorry, then I misunderstood you.'],
  straight: ['My mistake.'],
  roast: ['My mistake. Enjoy it, it doesn\'t happen often.'],
};
const STYLE_NOW: Lines<object> = {
  gentle: ['Of course. I\'ll be gentle from now on.'],
  straight: ['Good. Short and direct from now on.'],
  roast: ['You asked for it.', 'No mercy from now on. Your words.'],
};
/** "What should I have played?", once the answer is out. */
const BETTER: Lines<{ it: string }> = all(({ it }) => `${it} was better. It's on the board now, with what comes after it.`);
const REALLY: Lines<object> = all('Yes. The engine has checked it, many moves deep.');
/** A question only the coach's AI could answer, and there is no key for it. */
/** What only the coach's AI could answer: there is no key, he has switched it off, or it cannot be reached just now. */
export type NoMind = 'none' | 'off' | 'down';
const TOO_HARD: Record<NoMind, Lines<object>> = {
  none: all('That one is too hard for me without a Claude key. You can add one in Settings.'),
  off: all('That one is too hard for me while Claude is switched off. You can switch it on in Settings.'),
  down: all('I can\'t answer that one right now.'),
};

export type SmallTalk = 'thanks' | 'hello' | 'ok' | 'sorry' | 'laugh' | 'bye';
const SMALL_TALK: Record<SmallTalk, Lines<object>> = {
  thanks: { gentle: ['You\'re very welcome.'], straight: ['You\'re welcome.'], roast: ['Don\'t thank me. Thank your mistakes, they keep me busy.'] },
  hello: { gentle: ['Hello! Good to see you.'], straight: ['Hello.'], roast: ['Hello. Your pieces told me about you.'] },
  ok: { gentle: ['Good.'], straight: ['Good.'], roast: ['Good. I\'m glad we agree on something.'] },
  sorry: { gentle: ['Nothing to be sorry about.'], straight: ['Nothing to be sorry about.'], roast: ['Say sorry to your pieces, not to me.'] },
  laugh: { gentle: ['Good, we can still laugh about it.'], straight: ['Good that you can laugh about it.'], roast: ['I\'m here all week.'] },
  bye: { gentle: ['See you soon.'], straight: ['See you next time.'], roast: ['Leaving already? The good part was just coming.'] },
};

// ---------- a game he plays with the coach beside him (ui/play) ----------

/** The coach stops the game: his move let something happen, their threat still stands, he had a chance, it gives away a lot, or it is too deep to ask. */
export type StopKind = 'unsafe' | 'threat' | 'chance' | 'quiet' | 'deep';
const STOP: Record<StopKind, Lines<object>> = {
  unsafe: {
    gentle: ['Wait a moment. Look at the board once more before they answer.', 'Hold on. Let\'s look at this move together first.'],
    straight: ['Stop. Look again before they answer.', 'Wait. That move has a problem.'],
    roast: ['Stop right there. I haven\'t let them see it yet.', 'Hold it. You get one free look, because I\'m in a good mood.', 'Wait. Step away from the piece.'],
  },
  threat: {
    gentle: ['Wait a moment. They have something in mind, and it\'s still there.'],
    straight: ['Stop. They have a threat, and it\'s still there.', 'Wait. You didn\'t deal with their threat.'],
    roast: ['Stop. They knocked on the door, and you didn\'t hear it.', 'Hold it. They told you what they want, and you said: sure.'],
  },
  chance: {
    gentle: ['Wait a moment. This position had a present for you. Take your move back and look for it.'],
    straight: ['Stop. You had something better here. Take it back and find it.', 'Wait. There was a chance here. Take your move back and look for it.'],
    roast: ['Stop. You walked past money on the street. Take it back and pick it up.', 'Hold it. There was a present on the table, and you ate the wrapping paper. Take it back and look again.'],
  },
  quiet: {
    gentle: ['Wait a moment. This move gives away a lot. Take it back and look for a better one.'],
    straight: ['Stop. This gives away a lot. Look for a better move.'],
    roast: ['Stop. That move helps somebody, and it isn\'t you. Take it back and look again.'],
  },
  deep: {
    gentle: ['Wait a moment. This one is hard to see, so I\'ll show you.'],
    straight: ['Stop. This one is hard to see, so I\'ll show you.'],
    roast: ['Stop. This one is hard to see, so I\'ll be nice and show you.'],
  },
};
/** At the start of the game. */
const WATCHING: Lines<object> = {
  gentle: ['I\'m right here. Play your game. I only speak when it matters.'],
  straight: ['Play. I only speak when a move is a mistake.'],
  roast: ['Play your game. I\'ll stay quiet until you give me a reason.', 'I\'m watching. Try to bore me.'],
};
/** After a stop he found a move that holds. */
const HOLDS: Lines<object> = {
  gentle: ['Good. That holds.', 'Yes, that\'s better. Well looked.'],
  straight: ['Good. That holds.', 'That holds. Go on.'],
  roast: ['That holds. See, you can do it when somebody complains.', 'Better. I can breathe again.'],
};
const PRAISE: Record<'great' | 'brilliant', Lines<object>> = {
  great: {
    gentle: ['Great move! It was the only good move here.'],
    straight: ['Great move. It was the only good one here.'],
    roast: ['Great move, and the only good one here. I\'m not even going to make a joke.'],
  },
  brilliant: {
    gentle: ['Brilliant! You gave up material, and it works.'],
    straight: ['Brilliant. You gave up material, and it works.'],
    roast: ['Brilliant! You gave up material, and it works. I need to sit down.'],
  },
};
/** The second try has a problem too: he shows the move. */
const SECOND: Lines<object> = {
  gentle: ['That one doesn\'t hold either, and that\'s fine. Here is the move.'],
  straight: ['That doesn\'t hold either. Here is the move.'],
  roast: ['That doesn\'t hold either. Fine, take mine.', 'Two tries, two holes. Here, I\'ll do it.'],
};
/** "Keep my move". */
const KEPT: Lines<object> = {
  gentle: ['All right, your move stays.'],
  straight: ['Your move stays.'],
  roast: ['Your call. I\'ll bring popcorn.', 'Bold. I like watching bold.'],
};

// ---------- "Test me": the board with one thing changed ----------

const TEST_START: Lines<object> = {
  gentle: ['Let\'s see if the idea stays with you. I change one thing on the board.'],
  straight: ['I change one thing on the board. Look again.'],
  roast: ['Let\'s see if you got it, or if you were only nodding. I change one thing.', 'Same idea, new board. I change one thing. No phoning a friend.'],
};
const TEST_RIGHT: Lines<object> = {
  gentle: ['Right.', 'Exactly.', 'Yes, well seen.'],
  straight: ['Right.', 'Correct.'],
  roast: ['Right. I\'m almost proud.', 'Correct. Who are you, and what did you do with the other one?', 'Right. Write down the date.'],
};
const TEST_WRONG: Lines<object> = {
  gentle: ['Not this time.', 'That one is easy to miss.'],
  straight: ['Wrong.', 'Look again.'],
  roast: ['Wrong. And you looked so sure.', 'Wrong. It was a fifty-fifty question, too.'],
};
const rightOf = (right: number, of: number): string => (right ? `${capital(count(right))} of ${count(of)} right.` : 'Not one right this time.');
const TEST_DONE: Lines<{ right: number; of: number }> = {
  gentle: [({ right, of }) => (right === of ? `You had ${every(of)} right. Now it isn't a rule any more, you understand it.` : `${rightOf(right, of)} Look at the reason once more, then it stays with you.`)],
  straight: [({ right, of }) => (right === of ? `${capital(every(of))} right. You have it.` : `${rightOf(right, of)} Look at the reason once more.`)],
  roast: [({ right, of }) => (right === of ? `${capital(every(of))} right. I have nothing to complain about, and I hate that.` : right === 0 ? `${rightOf(right, of)} A coin would have done better.` : `${capital(count(right))} of ${count(of)}. The coin is catching up with you.`)],
};

// ---------- the end ----------

const RESULT: Lines<{ found: number; asked: number }> = {
  gentle: [({ found, asked }) => (found === asked ? (asked === 1 ? 'You found it yourself. That is the skill. Now bring it into the game.' : `You found ${every(asked)} yourself. That is the skill. Now bring it into the game.`)
    : found === 0 ? `You didn't find ${asked === 1 ? 'it' : 'them'} alone today, and that's exactly why we look.` : `You found ${count(found)} of ${count(asked)} yourself.`)],
  straight: [({ found, asked }) => (found === asked ? (asked === 1 ? 'You found it. So you can see it. You need to look.' : `You found ${every(asked)}. So you can see it. You need to look.`)
    : found === 0 ? `I had to show you ${asked === 1 ? 'this one' : every(asked)}.` : `You found ${count(found)} of ${count(asked)} yourself.`)],
  roast: [({ found, asked }) => (found === asked ? (asked === 1 ? 'You found it. So you can see it. You just prefer not to during games.' : `${capital(every(asked))}. So you can see it. You just prefer not to during games.`)
    : found === 0 ? `${asked === 1 ? 'One try' : `${capital(count(asked))} tries`} at glory, no glory. We'll call it a warm-up.` : `${capital(count(found))} of ${count(asked)}. I've seen worse. From you, in this game.`)],
};

/** What his answers say about how he thinks at the board, and the habit that helps. */
export const THINKING_WORDS: Record<Thinking, { said: string; advice: string }> = {
  imagined: { said: 'You worried about something that wasn\'t there', advice: 'Before you defend, ask: can they really do it, and what would I lose?' },
  half_stopped: { said: 'You saw the danger, and your move didn\'t stop it', advice: 'After you pick a move, ask once more: is the threat gone now?' },
  other_danger: { said: 'You stopped one threat and opened another door', advice: 'A move that defends must be safe too. Look at what it leaves behind.' },
  hope: { said: 'You had a real idea and forgot that it was their turn', advice: 'Before you play it, ask: what will they do first?' },
  late: { said: 'You had the right idea and wanted to play it one move later', advice: 'If it works now, play it now.' },
  empty: { said: 'You had an idea that doesn\'t work', advice: 'Follow your idea one move further: what do they answer?' },
  not_checked: { said: 'You said it was safe, and it wasn\'t', advice: 'Don\'t feel it, check it: what can they take, and what can they check?' },
  rushed: { said: 'You played fast with time on your clock', advice: 'Five more seconds on a move that takes or gets taken are worth it.' },
  clock: { said: 'You had almost no time left', advice: 'Spend less time on moves where everything is fine, and you have it for these.' },
  no_plan: { said: 'You had no plan', advice: 'No plan? Find your worst piece and give it a better square.' },
  not_seen: { said: 'You didn\'t see it', advice: 'Before every move, look at every check and every capture: theirs first, then yours.' },
};
const TIMES: Lines<{ thinking: Thinking; n: number }> = all(({ thinking, n }) => {
  const w = THINKING_WORDS[thinking];
  return n === 1 ? `${w.said}. ${w.advice}` : `${n === 2 ? 'Twice' : `${capital(count(n))} times`}: ${w.said.charAt(0).toLowerCase()}${w.said.slice(1)}. ${w.advice}`;
});
const ONE_QUESTION: Lines<{ n: number; of: number; safe: boolean; line: LineId }> = all(({ n, of }) => (of === 1 ? 'This question would have caught it:' : n === of ? `One question would have caught ${every(of)}:` : `This question would have caught ${count(n)} of the ${count(of)}:`));

const BOOK = {
  hello: HELLO, good: GOOD, agenda: AGENDA, askMind: ASK_MIND, scramble: SCRAMBLE, showPlan: SHOW_PLAN, showFear: SHOW_FEAR,
  saidSafe: SAID_SAFE, saidFast: SAID_FAST, saidNone: SAID_NONE, saidForgot: SAID_FORGOT, notSure: NOT_SURE, cantPlay: CANT_PLAY, noEngine: NO_ENGINE, noLook: NO_LOOK, nothing: NOTHING,
  findReply: FIND_REPLY, findThreat: FIND_THREAT, findChance: FIND_CHANCE, findBetter: FIND_BETTER, tooDeep: TOO_DEEP,
  rightFirst: RIGHT_FIRST, rightLater: RIGHT_LATER, wrong: WRONG, near: NEAR, shown: SHOWN, enough: ENOUGH, hint: HINT, habit: HABIT,
  result: RESULT, times: TIMES, oneQuestion: ONE_QUESTION,
  stop: STOP, watching: WATCHING, holds: HOLDS, praise: PRAISE, second: SECOND, kept: KEPT,
  testStart: TEST_START, testRight: TEST_RIGHT, testWrong: TEST_WRONG, testDone: TEST_DONE,
  saidUnseen: SAID_UNSEEN, sawIt: SAW_IT, saidPlan: SAID_PLAN, tookIt: TOOK_IT, back: BACK, explain: EXPLAIN, lost: LOST, lostAgain: LOST_AGAIN,
  which: WHICH, whichPiece: WHICH_PIECE, mean: MEAN, piece: PIECE, noSuch: NO_SUCH, firstYou: FIRST_YOU, notYet: NOT_YET, youFind: YOU_FIND, later: LATER,
  noHint: NO_HINT, takeAGuess: GUESS, noneThere: NONE_THERE, wait: WAIT, goOn: GO_ON, takenBack: TAKEN_BACK, styleNow: STYLE_NOW, better: BETTER, really: REALLY, tooHard: TOO_HARD,
  smallTalk: SMALL_TALK, takeOrKeep: TAKE_OR_KEEP, seekFirst: SEEK_FIRST, betterNow: BETTER_NOW, itsBack: ITS_BACK, playIt: PLAY_IT, theirTurn: THEIR_TURN, afterGame: AFTER_GAME, playOn: PLAY_ON, lookFirst: LOOK_FIRST,
} as const;
/** For the tests: every sentence there is. */
export const ALL_LINES = BOOK;

// ---------- never the same twice in a row ----------

/** The last line of each kind (localStorage in the page, a plain object in the tests). */
export interface Memory { read(): Record<string, string>; write(m: Record<string, string>): void }
export const noMemory = (): Memory => { let m: Record<string, string> = {}; return { read: () => m, write: (x) => { m = x; } }; };

/**
 * The next line of a kind: the one after the last one said, never the same twice in a row while there is another. Null: a line
 * that does not fit now. It is remembered by its place ("#2 the words"): with a move or a number in it, its words are new every
 * time, and by them alone the first joke would come again and again.
 */
export function nextLine(lines: readonly (string | null)[], kind: string, memory: Memory): string | null {
  const said = memory.read();
  const known = /^#(\d+) ([^]*)$/.exec(said[kind] ?? '');
  const words = known ? known[2] : said[kind] ?? '';
  const last = known ? Number(known[1]) : lines.indexOf(words);
  const order = lines.map((_, k) => (last + 1 + k) % lines.length).filter((k) => lines[k]);
  const at = order.find((k) => lines[k] !== words) ?? order[0];
  if (at === undefined) return null;
  memory.write({ ...said, [kind]: `#${at} ${lines[at]}` });
  return lines[at];
}

const filled = <F>(lines: Lines<F>, style: Style, facts: F): (string | null)[] => lines[style].map((l) => (typeof l === 'string' ? l : l(facts)));

/** The coach's voice for one style. */
export function talker(style: Style, memory: Memory) {
  const say = <F>(kind: string, lines: Lines<F>, facts: F): string => nextLine(filled(lines, style, facts), `${style}:${kind}`, memory) ?? '';
  return {
    style,
    hello: (story: GameStory) => say(`hello:${story}`, HELLO[story], {}),
    good: (g: GoodMoment) => say(`good:${g.what}`, GOOD[g.what], g),
    agenda: (n: number) => say('agenda', AGENDA, { n }),
    askMind: (san: string) => say('askMind', ASK_MIND, { san }),
    scramble: (clock: number) => say('scramble', SCRAMBLE, { clock }),
    showPlan: () => say('showPlan', SHOW_PLAN, {}),
    showFear: () => say('showFear', SHOW_FEAR, {}),
    saidSafe: (kind: MomentKind) => say(`safe:${open(kind)}`, SAID_SAFE, { kind }),
    saidFast: (h: Haste) => say(`fast:${hasteOf(h)}`, SAID_FAST[hasteOf(h)], h),
    saidNone: () => say('none', SAID_NONE, {}),
    saidForgot: () => say('forgot', SAID_FORGOT, {}),
    notSure: () => say('notSure', NOT_SURE, {}),
    cantPlay: (why?: string) => say('cantPlay', CANT_PLAY, { ...(why ? { why } : {}) }),
    noEngine: () => say('noEngine', NO_ENGINE, {}),
    noLook: () => say('noLook', NO_LOOK, {}),
    nothing: () => say('nothing', NOTHING, {}),
    find: (ask: 'reply' | 'threat' | 'chance' | 'better', prev?: string) => (ask === 'reply' ? say('find:reply', FIND_REPLY, {}) : ask === 'threat' ? say('find:threat', FIND_THREAT, { ...(prev ? { prev } : {}) })
      : ask === 'chance' ? say('find:chance', FIND_CHANCE, {}) : say('find:better', FIND_BETTER, {})),
    tooDeep: () => say('deep', TOO_DEEP, {}),
    right: (first: boolean) => (first ? say('right:first', RIGHT_FIRST, {}) : say('right:later', RIGHT_LATER, {})),
    wrong: () => say('wrong', WRONG, {}),
    near: () => say('near', NEAR, {}),
    shown: () => say('shown', SHOWN, {}),
    enough: () => say('enough', ENOUGH, {}),
    hint: (h: Hint) => say('hint', HINT, h),
    habit: (h: HabitFacts) => say('habit', HABIT, h),
    stop: (kind: StopKind) => say(`stop:${kind}`, STOP[kind], {}),
    watching: () => say('watching', WATCHING, {}),
    holds: () => say('holds', HOLDS, {}),
    praise: (what: 'great' | 'brilliant') => say(`praise:${what}`, PRAISE[what], {}),
    second: () => say('second', SECOND, {}),
    kept: () => say('kept', KEPT, {}),
    testStart: () => say('test:start', TEST_START, {}),
    testSaid: (ok: boolean) => (ok ? say('test:right', TEST_RIGHT, {}) : say('test:wrong', TEST_WRONG, {})),
    testDone: (right: number, of: number) => say('test:done', TEST_DONE, { right, of }),
    result: (found: number, asked: number) => say('result', RESULT, { found, asked }),
    times: (thinking: Thinking, n: number) => say(`times:${thinking}`, TIMES, { thinking, n }),
    oneQuestion: (q: { n: number; of: number; safe: boolean; line: LineId }) => say('oneQuestion', ONE_QUESTION, q),
    saidUnseen: () => say('unseen', SAID_UNSEEN, {}),
    sawIt: () => say('sawIt', SAW_IT, {}),
    saidPlan: () => say('plan', SAID_PLAN, {}),
    tookIt: (what: string, cost: boolean) => say('tookIt', TOOK_IT, { what, cost }),
    back: (open: OpenKind, it: string) => say(`back:${open}`, BACK[open], { it }),
    explain: (open: OpenKind, it: string) => say(`explain:${open}`, EXPLAIN[open], { it }),
    lost: () => say('lost', LOST, {}),
    lostAgain: (at: 'mind' | 'board' | 'test' | 'talk' | 'game') => say(`lostAgain:${at}`, LOST_AGAIN[at], {}),
    which: () => say('which', WHICH, {}),
    whichPiece: () => say('whichPiece', WHICH_PIECE, {}),
    mean: () => say('mean', MEAN, {}),
    piece: (piece: string, is: 'yes' | 'no' | 'open', square?: string) => say('piece', PIECE, { piece, is, ...(square ? { square } : {}) }),
    noSuch: (what: 'check' | 'mate') => say(`noSuch:${what}`, NO_SUCH[what], {}),
    firstYou: () => say('firstYou', FIRST_YOU, {}),
    notYet: () => say('notYet', NOT_YET, {}),
    youFind: (square: string) => say('youFind', YOU_FIND, { square }),
    later: () => say('later', LATER, {}),
    noHint: (at: 'mind' | 'show' | 'test') => say(`noHint:${at}`, NO_HINT[at], {}),
    takeAGuess: () => say('takeAGuess', GUESS, {}),
    noneThere: (what: 'test' | 'more' | 'end' | 'hint' | 'takeBack') => say(`noneThere:${what}`, NONE_THERE[what], {}),
    wait: () => say('wait', WAIT, {}),
    goOn: () => say('goOn', GO_ON, {}),
    takenBack: () => say('takenBack', TAKEN_BACK, {}),
    styleNow: () => say('styleNow', STYLE_NOW, {}),
    better: (it: string) => say('better', BETTER, { it }),
    really: () => say('really', REALLY, {}),
    tooHard: (why: NoMind = 'none') => say(`tooHard:${why}`, TOO_HARD[why], {}),
    takeOrKeep: () => say('takeOrKeep', TAKE_OR_KEEP, {}),
    seekFirst: () => say('seekFirst', SEEK_FIRST, {}),
    betterNow: (it: string) => say('betterNow', BETTER_NOW, { it }),
    itsBack: () => say('itsBack', ITS_BACK, {}),
    playIt: (it: string) => say('playIt', PLAY_IT, { it }),
    theirTurn: () => say('theirTurn', THEIR_TURN, {}),
    afterGame: () => say('afterGame', AFTER_GAME, {}),
    playOn: () => say('playOn', PLAY_ON, {}),
    lookFirst: () => say('lookFirst', LOOK_FIRST, {}),
    smallTalk: (what: SmallTalk) => say(`small:${what}`, SMALL_TALK[what], {}),
    /** One of the lines given (the jokes about a mistake). */
    joke: (lines: readonly string[], kind: string) => nextLine(lines, `joke:${kind}`, memory),
  };
}
export type Talker = ReturnType<typeof talker>;
