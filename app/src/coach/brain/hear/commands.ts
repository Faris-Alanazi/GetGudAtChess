// What his buttons do, said in words: "give me a hint", "show me", "skip it", "say that again", "wait". And how he wants to
// be talked to, and small talk. All of it reads `plain` words (words.ts).
import type { Style } from '../talk';
import { opensAsking } from './words';
import type { Do, Ear, GameDo, Part, Social } from './types';

const OK = '(ok|okay|alright|all right|yes|yeah|yep|sure|fine|good|great|cool|right|well|so|and|now|no|nope|please|coach|sorry|then|hmm+|um|uh|oh|ah|hey|come on|just|maybe|can you|could you|can we|could we|lets|i want to|i want you to|i would like to|id like to|im ready|ready)';
const TAIL = '(now|please|then|coach|for me|again|already|pls|plz|thanks|thank you|to me|me|today|here|ok|okay|yes)';
/** All of it is this, with only polite words around it. */
const whole = (core: string): RegExp => new RegExp(`^(${OK} )*(${core})( ${TAIL})*$`);
/** It begins with this, whatever comes after. */
const opens = (core: string): RegExp => new RegExp(`^(${OK} )*(${core})\\b`);

const WHOLE: [Do, RegExp][] = [
  ['hint', whole('(give me )?(a |another |some |one |the )?(more )?(little |small |tiny )?(hint|clue|tip)s?|help( me)?( a (bit|little))?|i need (a |some )?(hint|help|clue|tip)|(tell me )?which piece( is it)?|i could use a hint|a hint would (be nice|help)|whats the hint')],
  ['wait', whole('(wait )*wait( (a|one) (second|sec|moment|minute|bit))?|hold on|(give me |just )?(a|one|1) (second|sec|moment|minute|min)|give me (some )?time|let me (think|see|look|check)( about (it|this|that))?( (for )?(a|one) (second|sec|moment|minute))?|i want to see this first|im (still )?thinking|thinking|(hold on )?i need (a|one|some|more) (second|moment|minute|time)( to think)?|h+m+|u+h*m*|e+h+m*|mmm*|not yet|im not ready|let me have a look|patience')],
  ['show', whole('(show|tell|give) (it|me|me it|it to me|me the (answer|move|solution)|the (answer|move|solution))|play it( for me)?|(just )?tell me yes or no|show me( the)?( right)?( (answer|move|solution))?|(the |whats the |what is the )?(answer|solution)|i give up|give up|i surrender|i resign|put it (there|on the board|up)|say it|you (say|tell|show)( it| me)?|what (is|was) it|do it for me|you do it|i dont see it (show|tell) me|spoil it|reveal( it)?')],
  ['skip', whole('skip( (it|this|that|this one|that one|this question|the question))?|pass|not (this|that) one|leave (it|this|that)( (one|out|one out))?|((show|give) me |go to |on to |lets (see|do|have) |take me to )?(the |my )?next (one|question|moment|position|mistake|error|blunder)|i dont want to (talk about|say|answer|do) (it|this|that)( one)?|(another|different|other) one|i dont want to talk about (it|this)( one)?|boring( (one|position|question))?')],
  ['next', whole('next|go on|continue|carry on|keep going|move on|go ahead|proceed|forward|whatever( go on)?|lets go( on)?|go|onwards?|next step|what(s| is)? next|and then|next please|(go|move) (on )?to the next( one| moment| question| position)?|(thats )?enough (for|of|with|about) (this|that)( one)?')],
  ['repeat', whole('(can you |could you )?(repeat|say)( (it|that|this|the question|the last thing))?( again| once more| one more time)?|again|once more|one more time|come again|pardon( me)?|sorry( what)?|excuse me|what|huh|what did you (say|ask)|what (was|is) (the|your) question|what do you (mean|want( from me)?|want to know( exactly)?)|i dont get it|i (dont|didnt) (understand|get|hear)( (it|that|you|the question))?|(in|with) other words|say it differently|slower|more slowly|explain the question|rephrase( it| that)?')],
];
/** Said at the start of a longer sentence, it is still that. */
const OPENS: [Do, RegExp][] = [
  ['hint', opens('(give me|i need|i want|i could use|can i (have|get)|do you have) (just |only )?(a |another |some |one |the )?(more )?(little |small |tiny )?(hint|clue|tip)|is it a (take|check|capture|quiet move|pawn move|attack|threat)')],
  ['repeat', opens('(repeat|say) (it|that|this|the question|the last thing)( again| once more| one more time)?|what do you want to know|(do )?you mean (the|my|after|before|now|here|what)|who is they|they who|(in|with) other words|what was (the|your) question|say (it|that) (slower|differently)|i didnt (hear|understand|get) (you|that|it|the question)|you lost me')],
  ['skip', opens('skip|leave (this|that|it) (one )?(out|alone)|leave it|leave the rest|no energy|i (dont|do not) want to (see|talk about|do) (this|it|that)( one)?( again)?')],
  ['show', opens('(show|tell) me( already)? (what|how|the (answer|move|right|best|solution)|it|on the board|where)|show me|i give up')],
];
/** Any stretch of it may say this. */
const INSIDE: [Do, RegExp][] = [
  ['hint', /\b(give me|i need|only|just) (a|another|some|one)( more)?( little| small| tiny)? (hint|clue|tip)\b|\btell me which piece\b/],
  ['skip', /\b(leave (this|it|that) (one )?(out|alone)|lets (leave|skip) (it|this)|(dont|do not) want to (talk about|see|do) (this|it|that)|no energy|another time|maybe tomorrow|not today|boring position|(take|show me|do) a (different|another|new) one)\b/],
  ['repeat', /\b(repeat (that|it|the question)|say (that|it) again|(in|with) other words|what was the question|you lost me|(didnt|dont) (hear|understand) (you|that|the question)|now im confused)\b/],
  ['show', /\b(just tell me (what|the|how)|put it (there|on the board)|i give up|show me)\b/],
  ['wait', /\b(hold on|wait a (second|minute|moment|sec)|wait wait|one (second|moment|minute)|(a|one) sec|let me (think|find|look|check)|i need a (second|minute|moment)|i want to see this first)\b|^(so |oh |ok |no )*wait i (have|need|want) to\b/],
];

/** Once the reason is on the table. */
const DONE: [Do, RegExp][] = [
  ['test', whole('test( me)?|quiz( me)?|ask me (something|a question)|give me a (test|quiz|question)|(can you )?test (if|whether) i (got|get|understood) it|lets test( it| that)?|i want a test')],
  ['better', opens('what (should|could|would) i have (played|done)|what (should|do) i (play|do) (here|there) instead')],
  ['better', whole('(show me |play |whats |what is |what was |tell me )?the (better|best|right|correct|good) (move|one)|what (should|could) i have (played|done)( instead)?|what (should|do) i (play|do)( there| here| instead)*|what would you (play|have played|do)( here| there| instead)*|(what|which)( move)? (is|was|would be|would have been) (better|best|right|correct)( here| there| instead)*|what (else )?(could|can) i (play|do)( instead)?|and what is better')],
  ['tell', whole('tell me more|more (about (it|that|this)|details?|please)|explain( it)?( to me)?( (more|better|in detail))?|go deeper|how do i stop doing (this|that)|what (is|was) the (idea|lesson|point)|what (do|can|should) i learn( from (it|this|that))?')],
  ['tell', opens('how (do|can|could|should|would) i (see|spot|find|avoid|notice|remember|stop|catch|know) (it|this|that|these|such)|tell me how (i can|to) (see|spot|avoid|find)')],
  ['practise', /\b(practi[sc]e|train|drill)\b.*\b(this|that|it|these|somewhere|more)\b|\bpuzzles? (for|about|like|of|with) (this|that)\b/],
  ['more', whole('(give me |show me )?(one more|another( one)?|a similar one|something similar|more)( (like (it|that|this)|of (those|these|that)|position|example))?|(one more|another) (example|position)|same kind again|more (like (it|this|that)|examples?)')],
  ['more', /\bgive me (another|one more)( one)?\b/],
];
/** In a game that is being played: his move goes back, it stays, or he has had enough. The first two are the buttons of a stop. */
const TAKE = "(i |ill |i will |i want to |i would like to |id like to |lets |let me |can i |could i |may i |please )*";
/** "Give me my knight back", "can I have my queen back": the move goes back, and the piece with it. */
const PIECE = '(pawn|knight|bishop|rook|queen|king|piece|move)';
const RETURN = `(${TAKE}(have|get)|give me|gimme|i want|i need|put) ((my|the|that) ${PIECE} back|back (my|the|that) ${PIECE})( again)?|(give|put) (it|that) back`;
const GAME: [GameDo, RegExp][] = [
  ['takeBack', whole(`${TAKE}take (it|that|this|the move|that move|this move|my (last )?move) back|${TAKE}take back( (it|that|this|the move|that move|this move|my (last )?move|one( move)?))?|${TAKE}undo( (it|that|this|the move|that move|my (last )?move))?|(go |one move |a move )?back|go back one( move)?|${TAKE}(try|play|do|find) ((it|that) again|another( (one|move))?|something else|a (different|better|new)( (one|move))?)|another move|${TAKE}(redo|change|rethink) (it|that|my move)|take ?back|${RETURN}`)],
  ['keep', whole(`${TAKE}keep (it|that|this|my move|the move|that move|this move)( like (that|this)| as it is| anyway)?|keep|${TAKE}(play|move) on( anyway)?|${TAKE}play (it|that) anyway|${TAKE}(stay|stick) with (it|that|my move)|${TAKE}(leave|let) it( (be|stand|like (that|this)|there|as it is))?|(i )?(dont|do not) (want to )?take it back|no take ?back|let (the bot|him|it|them) play|its (fine|ok|okay) (like that|like this|as it is)`)],
  ['resign', whole(`${TAKE}resign( (the|this|my) game| now)?|${TAKE}(give up|quit|end|stop) (the|this|my) game`)],
];
/** Between two stops these mean the game too; at a question of the coach they ask for its answer. */
const ENOUGH = whole(`${TAKE}(give up|surrender)`);
export function gameCommandIn(t: string, stopped: boolean): GameDo | null {
  for (const [what, re] of GAME) if (re.test(t)) return what;
  return !stopped && ENOUGH.test(t) ? 'resign' : null;
}

const START = whole('start|begin|lets (start|begin|do (it|this)|go|see)|im ready|ready|go|show me|shoot|yes|ok(ay)?|sure|first (one|moment)');

/** "Got it, next", "makes sense, go on", "thanks, test me": he has understood it, and says what he wants now. */
const SEEN = /^((ah+|oh+|ok|okay|yes|yeah|and|so|great|perfect|nice|cool|wow|damn|lol|haha|thanks|thank you|clear|understood|noted|got it|i (now )?(see|get|understand|got)( (it|that|this))?|(that|it) helps|(that |it )?makes sense|fair enough|good to know|interesting|good point|true|right)( (coach|now))* )+/;

/** All of what he said is one of these. */
export function commandIn(t: string, stage: Ear['stage']): Do | null {
  if (/^no (clue|idea|hint)$/.test(t)) return null;
  if (stage === 'why' || stage === 'end') for (const [what, re] of DONE) if (re.test(t)) return what;
  if (stage === 'hello' && START.test(t)) return 'start';
  for (const [what, re] of WHOLE) if (re.test(t)) return what;
  const rest = t.replace(SEEN, '');
  const then = rest && rest !== t ? commandIn(rest, stage) : null;
  return then === 'repeat' || then === 'start' ? null : then;
}

/** A longer sentence that begins or ends with one: "I don't see it, put it on the board", "…, hmm, wait a second". */
export function commandBeside(parts: Part[]): { what: Do; first: boolean } | null {
  const first = parts[0], last = parts.at(-1);
  if (!first || !last) return null;
  const wait = WHOLE.find(([w]) => w === 'wait')![1];
  if (wait.test(last.t)) return { what: 'wait', first: false };
  for (const [what, re] of OPENS) if (re.test(first.t)) return { what, first: true };
  if (parts.length > 1) for (const p of [first, last]) for (const [what, re] of WHOLE) if (/^(hint|show|skip)$/.test(what) && p.t.includes(' ') && re.test(p.t)) return { what, first: p === first };
  return null;
}

/** One of these somewhere in it: only worth something when he says nothing else. */
export function commandInside(t: string): Do | null {
  for (const [what, re] of INSIDE) if (re.test(t)) return what;
  return null;
}

const STYLES: [Style, RegExp][] = [
  ['gentle', /^(?!.*\b(dont|do not|stop|too|not) (be |being )?(so )?(nice|kind|soft|gentle|friendly)\b).*\b(be|talk|speak|say it|a (bit|little)|can you be|could you be|please)\b.*\b(nicer|nice|gentler?|softer|kinder|kind|friendlier|friendly|more patient|less (mean|harsh|rude|hard|strict))\b|\b(dont be (so |that )?(mean|harsh|rude|hard|strict)|stop (roasting|insulting|making fun)|easy (on me|easy)|go easy|(dont|do not) (have to |need to )?(kill|roast|insult) me|thats (so |too |a bit )?(mean|harsh|rude))\b|^(gentle|gently|nicer|softer|be nice|kinder)$/],
  ['roast', /^(?!.*\b(dont|do not|stop)\b.*\broast)(?!.*\broast\b.*\b(later|tomorrow)\b).*\b(roast( me)?|no mercy|(dont|do not|stop) (be |being )(so )?(nice|kind|soft|gentle)|make fun of me|insult me|be (a bit |a little |really |more )?(mean|meaner|brutal|savage|rude|ruder|nasty|harsher|harsh)|(youre|you are|be) (too|so) (soft|nice|kind|gentle)|destroy me|give it to me hard|(be|you can be) (a bit |a little )?(harder|tougher|stricter)|not made of (sugar|glass))\b/],
  ['straight', /\b((be|talk|speak) (more )?(honest|direct|directly|straight|serious|shorter|short|normal|normally)|(say|tell) (it|me) (directly|straight)|no (more )?jokes|stop (the )?jok(es|ing)|just the facts|get to the point|less talking|keep it short|without (the )?jokes|straight please)\b|^(straight|direct|directly|shorter|serious|seriously)$/],
];
export const styleIn = (t: string): Style | null => STYLES.find(([, re]) => re.test(t))?.[0] ?? null;
/** "Be honest, how bad was it?" asks for the truth, not for another tone. */
const HONEST = /^((so|and|but|ok|okay|please|just|now|coach) )*(be|tell me) (really |completely |totally |brutally )?(honest|honestly)( with me)?( (please|coach|now))*$/;
/** "Roast me, how am I doing?", "how was that, no jokes": what he asks beside the tone he wants. `only`: the question alone counts. */
export function askedBeside(t: string): { rest: string; only: boolean } | null {
  const words = t.split(' ');
  const cut = (k: number): [string, string] => [words.slice(0, k).join(' '), words.slice(k).join(' ')];
  for (let k = 2; k <= words.length - 2; k++) {
    const [a, b] = cut(k);
    if (styleIn(a) && !styleIn(b) && opensAsking(b)) return { rest: b, only: HONEST.test(a) };
  }
  for (let k = words.length - 2; k >= 2; k--) {
    const [a, b] = cut(k);
    if (styleIn(b) && !styleIn(a) && opensAsking(a)) return { rest: a, only: HONEST.test(b) };
  }
  return null;
}

const SOCIAL: [Social, RegExp][] = [
  ['thanks', /^(ok |okay |great |wow |nice |good |perfect |cool )*(thanks?|thank you|thx|ty|cheers|much appreciated|appreciate it)( (you|coach|man|mate|a lot|so much|very much|for (that|this|the help)|that( one)? (helped|helps)))*$/],
  ['hello', /^(hi|hello|hey|yo|good (morning|evening|afternoon)|salam|hallo|hey coach|hi coach|hello coach|whats up|how are you)( (coach|there|man|how are you|today))*$/],
  ['sorry', /^(im |i am |oh |oops )*(sorry|my (bad|mistake|fault)|oops)( (coach|man|about that))*$/],
  ['laugh', /^((ha){2,}h?|lol|lmao|rofl|haha.*|hehe.*|(thats|that is|very|so) funny|good one|nice one)$/],
  ['bye', /^(bye|goodbye|good night|see you( (later|tomorrow|soon))?|later|im done( for today)?|thats (it|all|enough)( for today)?|stop( here| now)?|enough( for today)?|i have to go|gotta go)( (coach|now))*$/],
  ['ok', /^(ok(ay)?|i see|got it|i get it|makes sense|that makes sense|understood|i understand|right|true|yes|yeah|yep|fair( enough)?|aha+|ah+|oh+|interesting|good|nice|wow|cool|alright|all right|fine|of course|exactly|sure|no way|really|damn|ouch|oh no|youre right|you are right|good point|clear)( (ok(ay)?|i see|got it|i get it|now|that makes sense|makes sense|coach|thats true|youre right|right|yes|yeah|true|i know|clear|understood))*$/],
];
export const socialIn = (t: string): Social | null => SOCIAL.find(([, re]) => re.test(t))?.[0] ?? null;

/** He has no answer. */
const UNSURE = whole('i (really |honestly )?(dont|do not) (know|see (it|anything|a thing)|see( it)?)( (it|that|anymore|any more|yet))?|idk|dunno|(honestly |really |absolutely )?no (idea|clue)|(im )?(really |honestly )?not sure|i (really |honestly )?have (honestly |really |absolutely )?no (idea|clue)|how (the (hell|heck|fuck) )?should i know|i cant (see|find)( (it|anything))?|(i see |i find )?nothing( special| really| i can see)?|no|none|cant see (it|anything)|i (cant|dont) find (it|anything)|beats me|hard to say|good question|who knows|whatever');
export const unsure = (t: string): boolean => UNSURE.test(t);
/** Asked for a move: he had none, or knows none. */
export const hadNone = (t: string): boolean => /\b(there was no (next|plan|idea|move)|i (dont|cant) see (it|anything|him) (anymore|any more)|i see nothing|everything looks (fine|good|normal|okay|ok)|seeing ghosts|(didnt|did not) (really )?think( (one|a) move)?( any)? (further|ahead|that far|so far)|nothing (concrete|special|specific|real)|(just|only) a feeling|no (concrete|real|special) (move|idea|plan)|i (dont|cant) remember|fifty fifty|throw a coin)\b/.test(t);

const NOTTHAT = /^(no+ |nope |wait |sorry |ah |oh |hey |stop )*((no+|nope|sorry|wait|stop) i mean|(thats|this is|it was|that was) the wrong (button|one|answer)|(i )?pressed (it|that|this|the wrong (one|button)) by (accident|mistake)|(delete|cancel|forget|scratch|undo) (that|it|this)|i (didnt|dont) want to say( that| this| \w+)?|(thats|this is|that is|that was) not (what|how) i (meant?|said|mean|asked|say|wanted)|not what i (meant?|said|asked|wanted)|i (didnt|dont) (say|mean|ask) (that|it|this|\w+)|i (didnt|never) (said|say) \w+|i said it wrong|(that|this|it) was (the )?wrong( one)?|you (got|understood|heard) (me|it|that) wrong|you (dont|didnt) understand( me)?|you misunderstood( me)?|(thats|that is|that was) wrong i meant|i meant|i wanted to say|i pressed the wrong( one| button)?|undo( that)?|take (that|it) back|go back|let me (say|try) (it|that) again|i take (it|that) back|correction)\b/;
/** "That's not what I meant": the words that say it, or null. */
export const notThat = (t: string): string | null => NOTTHAT.exec(t)?.[0] ?? null;
