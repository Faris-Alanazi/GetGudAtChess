// While a question of the lesson is open, the coach may talk, but never answer it. Every sentence is read by code before he
// sees it. It is stopped when it names something on the board that neither he nor the page has named, and when it says
// whether he is right: only the app, which has checked his move, says that.
import type { LessonOpen } from '../../src/coach/protocol';
import { bySound, plain } from '../../src/coach/brain/hear/words';

/** `soon`: nothing is asked just now, but the question about this moment is still to come. */
export type Asked = Exclude<LessonOpen, null> | 'soon';

export interface Heard {
  open: Asked;
  /** The open question in the words of the page. */
  asked?: string;
  /** What the page has named so far, and what he has: no secret any more. */
  page: ReadonlySet<string>;
  his: ReadonlySet<string>;
}

const low = (s: string): string => s.toLowerCase().replace(/[’‘´`]/g, '\'');

/** What a sentence can point at: pieces, squares, and what happens to them. */
const THINGS: [string, RegExp][] = [
  ['knight', /\b(k?nights?|horses?)\b/], ['bishop', /\bbishops?\b/], ['rook', /\b(rooks?|rocks?|brooks?)\b/], ['queen', /\bqueens?\b(?!'?s?[- ]?side)/], ['king', /\bkings?\b(?!'?s?[- ]?side)/], ['pawn', /\b(pawns?|ponds?)\b/],
  ['fork', /\bfork\w*|\bdouble attack/], ['pin', /\bpin(s|ned|ning)?\b/], ['skewer', /\bskewer\w*/], ['mate', /\b(check)?mat(e|es|ed|ing)\b/], ['check', /\bcheck(s|ed|ing)?\b/],
  ['hang', /\bhang(s|ing)?\b|\bhung\b|\ben prise\b/], ['trap', /\btrap(s|ped|ping)?\b/], ['guard', /\b(un)?(guard|protect|defend)\w*|\bloose\b|\balone\b/], ['threat', /\bthreat\w*/], ['attack', /\battack\w*/],
  ['danger', /\bdanger\w*|\bunsafe\b|\brisk\w*/], ['safe', /\bsafe(ly|ty)?\b/], ['take', /\b(tak(e|es|en|ing)|took|captur\w*|grab\w*|eat(s|en|ing)?)\b/], ['win', /\bw(in|ins|on|inning)\b/],
  ['lose', /\blos(e|es|ing|t|s)\b|\bdrop(s|ped)?\b/], ['sacrifice', /\bsacrific\w*/], ['discover', /\bdiscover\w*/], ['promote', /\bpromot\w*/], ['castle', /\bcastl\w*/], ['trade', /\b(trad|swap|exchang)\w*/],
  ['line', /\b(files?|columns?|diagonals?|back (rank|row))\b/], ['side', /\b(left|right|king'?s?|queen'?s?)[- ]?(hand )?side\b|\bcorner\b|\bcent(er|re)\b/], ['leave', /\bleft (it|them|something|a piece|your)\b|\bleave behind\b|\bleft behind\b/],
];
/** "Nxe5", "dxe5", "f3", "O-O": the squares and the piece in a move as it is written. */
const WRITTEN = /(?<![A-Za-z0-9])([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=?[QRBN])?(?![A-Za-z0-9])/g;
const LETTER: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

export function thingsIn(text: string): string[] {
  const out = THINGS.filter(([, re]) => re.test(low(text))).map(([name]) => name);
  // his own typing has small letters: "nxe5". A small b is the b pawn ("bxc6"); in his words it may be the bishop (thingsHeard)
  const t = text.replace(/\b([kqrn])(?=x?[a-h][1-8]\b)/g, (x) => x.toUpperCase());
  for (const m of t.matchAll(WRITTEN)) {
    out.push(m[5]);
    if (m[1]) out.push(LETTER[m[1]]);
    if (m[4]) out.push('take', ...(m[1] ? [] : ['pawn']));   // "bxc6": the b pawn takes
  }
  if (/\bO-O|\b0-0/.test(text)) out.push('castle');
  return [...new Set(out)];
}

/** The same for his own words, which often come through speech to text: "F seven", "have seven", "see three". */
export function thingsHeard(his: string): string[] {
  const t = plain(his);
  return [...new Set([his, his.replace(/\bb(?=x?[a-h][1-8]\b)/g, 'B'), t, bySound(t.split(' '))?.join(' ') ?? ''].flatMap(thingsIn))];
}

/** The six answers to "What did you have in mind?" stand on the buttons. */
const ON_BUTTONS = ['win', 'safe', 'danger'];
export const heardSoFar = (open: Asked, asked: string | undefined, page: readonly string[], his: readonly string[]): Heard => ({
  open, asked,
  page: new Set([...(asked ? thingsIn(asked) : []), ...page.flatMap(thingsIn), ...(open === 'mind' ? ON_BUTTONS : [])]),
  his: new Set(his.flatMap(thingsHeard)),
});
/** What a guess of his can be about. Said back to him as a fact, it would tell him that he is right. */
const GUESSED = new Set(['fork', 'pin', 'skewer', 'mate', 'check', 'hang', 'trap', 'guard', 'threat', 'attack', 'danger', 'safe', 'sacrifice', 'discover', 'line']);

// ---------- sentences that say nothing about the board ----------

/** Everyday words that only look like chess, or like a verdict. */
const HARMLESS: RegExp[] = [
  /\b(that|this)('s| is) (exactly |just )?(what|the thing|the question) (i|you|we)('m|'d|'ll|'re)?( want| would like| have| need| should| am asking)?\b/g,
  /\btake (your|all the) time\b/g, /\btak(e|ing) (it|that|this|one|your answer) back\b/g, /\btake (a|another|one more) (good |quick |close |closer )?(look|guess|moment|second|breath|shot|try)\b/g,
  /\ball right\b/g, /\bright (now|here|there|away|after|before)\b/g, /\bgive (it|that|this|anything|nothing|something) away\b/g,
  /\b(the app|the engine|it|i)('ll| will| can| has to)? checks?( (it|that|this|every move|your move|the move|your answer))?\b/g,
  /\bmy (mistake|fault|bad)\b/g, /\bgood (question|point|that you \w+)\b/g, /\bfair (question|point|enough)\b/g, /\b(you|i)('ve)? lost (me|you)\b/g,
  /\bno (problem|hurry|rush|worries|worry|shame|stress|pressure|need)\b/g, /\bto be safe\b/g,
];
const plainOf = (sentence: string): string => HARMLESS.reduce((s, re) => s.replace(re, ' '), low(sentence)).replace(/\s+/g, ' ').trim();

// ---------- a verdict ----------

const GOOD_OR_BAD = '(good|bad|strong|weak|great|nice|fine|clever|smart|right|wrong|better|best|stronger|correct|real|interesting|terrible|excellent|perfect)';
const VERDICT: RegExp[] = [
  new RegExp(`\\b${GOOD_OR_BAD} (move|idea|answer|guess|choice|plan|track|direction|square|thought|instinct|eye|try|spot|catch|thinking|one)s?\\b`),
  /\b(that|this|it|you|he|they)('s| is|'re| are| was| were|'d be| would be| sounds?| looks?)( not| n't)?( quite| almost| nearly| very| really| exactly| just| pretty| so)* (it|right|wrong|correct|close|true|false|good|bad|fine|better|best|strong|weak|warm|cold|getting there|on to something|the (one|move|answer|right \w+))(?=[.,!?;: ]|$)/,
  /\b(that|it|this|he|you) (isn't|wasn't|aren't|weren't|doesn't|didn't|won't|wouldn't) (quite |really )?(it|that|this|right|the|work|good|be)\b/,
  /\b(that|it|this)('s| is) not (it|that|this|the|quite|right)\b/, /\bit('s| is) (the|a) (knight|bishop|rook|queen|king|pawn)\b/,
  /\b(that|it|this)('s| is| was|'d be| would be) (a|an|another|the) (\w+ )?(mistake|blunder)\b/,
  /\byou('ve| have)? (got|found|nailed|spotted|saw|see) (it|that)\b/, /\bwell (done|seen|spotted|played)\b/, /\b(warmer|colder)\b/,
];
/** The first word alone is a verdict when there is a right and a wrong answer. */
const FIRST_WORD = /^(yes|yeah|yep|yup|no|nope|nah|exactly|precisely|correct|right|wrong|indeed|true|false|close|almost|nearly|perfect|great|bravo|excellent|warm|cold|nice|good|sure|of course|absolutely|bingo|spot on|not (quite|that|this|it|bad|really|exactly))\b/;

/** "What is a fork?" may be answered while a question is open, as long as the answer stays off this board. */
const DEFINES = /^(an?|the) (\w+ )?\w+ (is|means|happens when)\b/;
const HERE = /\b(here|this|your|their|his|you|they)\b/;

/** Why a sentence may not be said now, or null when it may. */
export function guard(sentence: string, h: Heard): string | null {
  const s = plainOf(sentence);
  const asked = h.open === 'find' || h.open === 'test' || h.open === 'show_plan' || h.open === 'show_fear';
  const verdict = (asked ? FIRST_WORD.exec(s) : null) ?? VERDICT.map((re) => re.exec(s)).find(Boolean);
  if (verdict) return `"${verdict[0]}" sounds like a verdict. Only the app says whether the player is right.`;
  const names = thingsIn(plainKeepingMoves(sentence));
  const his = (x: string) => h.his.has(x);
  if (DEFINES.test(s) && !HERE.test(s) && names.some(his) && !names.some((x) => /^[a-h][1-8]$/.test(x))) return null;
  const news = names.find((x) => !h.page.has(x) && !his(x));
  if (news) return `It names "${news}", which the player has not named: that gives something away.`;
  const guess = asked && !/\?\s*$/.test(sentence) ? names.find((x) => GUESSED.has(x) && !h.page.has(x)) : undefined;
  return guess ? `It says the player's guess ("${guess}") back as a fact: that tells them they are right.` : null;
}

/** The harmless words taken out, with the moves as they were written. */
function plainKeepingMoves(sentence: string): string {
  let s = sentence.replace(/[’‘´`]/g, '\'');
  for (const re of HARMLESS) s = s.replace(new RegExp(re.source, 'gi'), ' ');
  return s;
}

// ---------- the open question once more ----------

const AGAIN: Record<Asked, RegExp> = {
  mind: /\b(what|why)\b.*\b(idea|in mind|thinking|thought|plan|point|play(ed)? (it|that))\b/,
  show_plan: /\b(what|which)\b.*\b(play next|do next|want(ed)? to (play|do)|next move|in mind)\b/,
  show_fear: /\b(what|which)\b.*\b(worried|afraid|scared|fear)\b/,
  find: /\bwhat (do|would|could|can|will|might|should|are) (they|you|he)\b.*\b(play|do|threaten\w*|find)\b|\bwhat('s| is| was) (their|the|your) (\w+ )?(threat|move|answer|chance)\b/,
  test: /\b(is|does|do|would|can) (it|that|the|this|[a-z]?x?[a-h][1-8])\b.*\b(safe|work|win|mate|checkmate)\b/,
  soon: /$^/,
};
const FILLER = /^(so|and|now|then|ok|okay|well|but|again|tell|me|let's|see)$/;
const wordsOf = (s: string): string[] => low(s).replace(/[^a-z0-9' ]+/g, ' ').split(' ').filter((w) => w && !FILLER.test(w));

/** The app brings its question back by itself: the coach does not ask it a second time. */
export function repeats(sentence: string, h: Heard): boolean {
  if (!/\?\s*$/.test(sentence)) return false;
  if (AGAIN[h.open].test(low(sentence))) return true;
  const asked = new Set(wordsOf(h.asked ?? ''));
  const own = wordsOf(sentence);
  return own.length >= 3 && own.filter((w) => asked.has(w)).length / own.length >= 0.75;
}
