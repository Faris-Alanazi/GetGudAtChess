// A lesson about one game, step by step: hello, then for each moment "What did you have in mind?", "Show me", "Find it",
// "Why" (and "Test me", when he likes), and at the end what he can take with him. Pure: state + event = new state. The page
// (coach/lesson) asks the engine and hands the checked answers in; the words come from the talker, so one lesson never says
// the same thing twice in a row. He answers with a button, on the board, or in his own words (hear/respond.ts): an answer
// closes the open question, everything else leaves it open and the coach comes back to it.
import type { Color, SpotId } from '../../contracts/types';
import { load, playUci } from '../../core/board';
import { groupOfSpot, type LineId } from '../../framework/lines';
import type { Maybe } from './hear/types';
import { askBoard, fearBoard, hintSquare, planBoard, writeMove, type Answered, type Found, type ShownVerdict, type Thinking } from './judge';
import type { GoodMoment, LessonMoment, MomentKind } from './moments';
import { roastKey, roastsFor } from './roast';
import { NAME, standing } from './scene';
import { hasteOf, MIND_SAYS, type GameStory, type HabitFacts, type Mind, type OpenKind, type Style, type Talker } from './talk';
import { TEST_ANSWERS, testQuestion, testWords, type WhatIf } from './whatIf';

export type Stage = 'hello' | 'mind' | 'show' | 'find' | 'why' | 'test' | 'end';

export interface SayItem { id: number; who: 'coach' | 'you'; text: string; tone?: 'good' | 'bad' }

/** How one moment went. */
export interface Run {
  mind?: Mind;
  /** The same in his own words, when he said it. */
  words?: string;
  /** Their move that he says he had not seen. */
  missed?: string;
  thinking?: Thinking;
  /** The moves he tried while he looked for the answer. */
  tries: string[];
  hint: boolean;
  /** first: at the first try, without a hint. later: with more tries or a hint. shown: the coach showed it. */
  found?: 'first' | 'later' | 'shown';
  /** "One more like it": a position from another game, on top of the lesson. */
  extra?: true;
  /** "Test me": how many of the changed positions he judged right. */
  tests?: { right: number; of: number };
  /** In a game that is stopped: he has asked for the better move once, and the second time the coach has named it. */
  wants?: true;
  named?: true;
}

/** A move he showed or tried, on the board with what answers it. */
export interface Demo { start: string; uci: string; reply?: Answered; good: boolean }

export interface Lesson {
  stage: Stage;
  /** The moment on the board. */
  i: number;
  moments: LessonMoment[];
  runs: Run[];
  /** What was said about this moment so far. A new moment starts with an empty page. */
  says: SayItem[];
  /** The number of the last line, counted through the whole lesson. */
  last?: number;
  /** The last line when the reason (or the end) came: what is said later stands below it. */
  told?: number;
  /** After the answer: the joke (only in the roast), and how often this happens to him. */
  joke?: string;
  habit?: string;
  /** The engine is looking at his move, and the move: it stays on the board meanwhile. */
  busy: boolean;
  sent?: string;
  /** That move came in words, and they stand there already. */
  spoken?: true;
  demo: Demo | null;
  /** The open question in the words on the page. */
  asked?: string;
  /** He said the answer before the question on the board came: it is checked, and the question is not asked. */
  silent?: true;
  /** The move he named with his answer to the question before: whoever runs the lesson has it checked at once. */
  ahead?: string;
  /** What the coach asked on top of its question ("Which one?"), and the line it stands under. */
  maybe?: Maybe & { at: number };
  /** The lesson before his last answer in words: "that's not what I meant" leads back there. */
  was?: Lesson;
  /** How many times in a row the coach did not get what he said. */
  lost?: number;
  /** "Test me": the changed positions, the one on the board, his answer to it, and how many he had right so far. */
  test?: { list: WhatIf[]; k: number; said?: boolean; right: number };
  /** The end was reached once: "next" leads back there. */
  over: boolean;
  /** Not a lesson: a game that is being played (ui/play), stopped at the one moment, or going on without any. His colour. */
  live?: Color;
}

export type LessonEvent =
  | { type: 'start' }
  /**
   * What he had in mind: a button, or his own words (`words`; `said`: they stand on the page already). ahead: the move he
   * would show next. missed: their move that he says he did not see. show: he wants to see the answer right away, so the
   * question on the board is not asked, and the page shows it (showMe).
   */
  | { type: 'mind'; mind: Mind; words?: string; said?: true; ahead?: string; missed?: string; show?: true }
  /** He played a move, and the engine is looking at it. words: he said it. ahead: he named it with his answer to the question before. */
  | { type: 'checking'; uci?: string; by?: 'words' | 'ahead' }
  /** The move he had in mind, checked. Null: it cannot be played there. */
  | { type: 'shown'; verdict: ShownVerdict | null }
  /** "I'm not sure": no move to show. `said`: in his own words, here and below. */
  | { type: 'notSure'; said?: true }
  /** His answer to the question, checked. */
  | { type: 'tried'; found: Found | null }
  /** The engine did not answer: his move could not be checked. */
  | { type: 'failed' }
  /** The board goes back to the question after a try. */
  | { type: 'again' }
  | { type: 'hint' }
  /** He asked for the answer, or used up his tries. */
  | { type: 'showMe'; answer: string | null }
  /** quiet: he has said something already that belongs to the question that comes, so it is asked after he has heard about that (asked). */
  | { type: 'next'; quiet?: true }
  | { type: 'asked' }
  /** "Test me", and his answer to a test: does the move work there? */
  | { type: 'test'; tests: WhatIf[] }
  | { type: 'guess'; yes: boolean; said?: true }
  | { type: 'more'; moment: LessonMoment }
  | { type: 'goto'; i: number }
  /** He said something: it stands on the page. What it does comes next (hear/respond.ts). */
  | { type: 'said'; text: string }
  /** The coach answers something that is no answer to its question. back: and comes back to the question. */
  | { type: 'reply'; text: string; tone?: SayItem['tone']; back?: true }
  /** The coach asks back: "Which one?", "Do you mean this?", "Do you want a hint?" */
  | { type: 'maybe'; text: string; maybe: Maybe }
  /** The coach did not get it. */
  | { type: 'lost' }
  /** "That's not what I meant": back to the question before. more: he says at once what he meant. */
  | { type: 'notThat'; more?: true }
  /** He does not want to say what he had in mind. show: he wants to see the answer. */
  | { type: 'on'; show?: true }
  /** Not this one: the next moment. */
  | { type: 'skip' }
  /** In a game that is stopped, he asks for the better move: he is to look for it himself first, the second time he hears it. */
  | { type: 'better' };

export interface LessonWords {
  talk: Talker;
  story: GameStory;
  good: GoodMoment | null;
  /** How often this kind of mistake happens to him; `again`: how many times it came up earlier in this lesson. */
  habit: (m: LessonMoment, again: number) => HabitFacts | null;
}

/** After this many wrong tries the coach shows it himself; after HINT_AFTER he gives a hint. */
export const MAX_TRIES = 3;
export const HINT_AFTER = 2;
/** A move played with less than this on the clock was no decision. */
const SCRAMBLE = 10;

const blank = (): Run => ({ tries: [], hint: false });
const joined = (...x: (string | undefined | null | false)[]): string => x.filter(Boolean).join(' ');

function said(l: Lesson, ...items: Omit<SayItem, 'id'>[]): Lesson {
  let last = l.last ?? 0;
  return { ...l, says: [...l.says, ...items.filter((x) => x.text).map((x) => ({ ...x, id: ++last }))], last };
}
/** The coach asks: the words of the question that is open now. */
const asks = (l: Lesson, text: string): Lesson => ({ ...said(l, coach(text)), asked: text });
/** So much of his own words is kept. */
const WORDS = 300;
const coach = (text: string, tone?: SayItem['tone']): Omit<SayItem, 'id'> => ({ who: 'coach', text, ...(tone ? { tone } : {}) });
const you = (text: string): Omit<SayItem, 'id'> => ({ who: 'you', text });
const run = (l: Lesson, change: Partial<Run>): Lesson => ({ ...l, runs: l.runs.map((r, k) => (k === l.i ? { ...r, ...change } : r)) });

export const momentNow = (l: Lesson): LessonMoment | undefined => l.moments[l.i];
/** The changed position on the board, while the coach tests him. */
export const testNow = (l: Lesson): WhatIf | undefined => (l.stage === 'test' ? l.test?.list[l.test.k] : undefined);

/** The question that waits for his answer, by its kind; null when nothing is asked just now. */
export function openKind(l: Lesson): OpenKind | 'test' | null {
  if (l.stage === 'mind') return 'mind';
  if (l.stage === 'show') return l.demo ? null : l.runs[l.i].mind === 'fear' ? 'fear' : 'plan';
  if (l.stage === 'find') return momentNow(l)?.ask ?? null;
  return l.stage === 'test' && l.test?.said === undefined ? 'test' : null;
}
/** The answer to this moment is not out yet: the coach gives nothing away. */
export const hiddenIn = (l: Lesson): boolean => l.stage === 'hello' || l.stage === 'mind' || l.stage === 'show' || l.stage === 'find' || (l.stage === 'test' && l.test?.said === undefined);

const itOf = (m: LessonMoment): string => writeMove(m.fenBefore, m.uci);
/** The open question again, in short: after something else was said. Nothing when none is open. */
export function questionAgain(l: Lesson, w: LessonWords): string {
  const kind = openKind(l), m = momentNow(l);
  if (!kind || !m) return '';
  return kind === 'test' ? testQuestion(testNow(l)!) : w.talk.back(kind, itOf(m));
}
/** The open question in other words: he did not get it. */
export function questionExplained(l: Lesson, w: LessonWords): string {
  const kind = openKind(l), m = momentNow(l);
  if (!kind || !m) return '';
  return kind === 'test' ? testWords(testNow(l)!) : w.talk.explain(kind, itOf(m));
}

/** The question that catches a kind of mistake: its line, and whether it is asked about his own move ("Safe?"). */
export function questionOf(m: { spot?: SpotId; kind: MomentKind }): { line: LineId; safe: boolean } {
  if (m.spot) { const g = groupOfSpot(m.spot); return { line: g.line, safe: g.shield }; }
  return m.kind === 'chance' ? { line: 'chance', safe: false } : m.kind === 'better' ? { line: 'better', safe: false } : { line: 'threat', safe: m.kind === 'unsafe' };
}

export function begin(moments: LessonMoment[], w: LessonWords): Lesson {
  const l: Lesson = { stage: 'hello', i: 0, moments, runs: moments.map(blank), says: [], busy: false, demo: null, over: false };
  const clean = !moments.length && (w.story === 'win' || w.story === 'draw');
  const last = moments.length ? w.talk.agenda(moments.length) : clean ? '' : w.talk.nothing();
  return said(l, coach(w.talk.hello(clean ? 'clean' : w.story)), ...(w.good ? [coach(w.talk.good(w.good))] : []), coach(last));
}

/** "Move 23, the move that decided the game. It's about even. They just played ...Re8. You played Nd5." */
export function sceneWords(m: LessonMoment, extra = false): string {
  return joined(
    extra && 'One more like it, from another of your games.',
    `Move ${m.moveNumber}${m.decided && !extra ? ', the move that decided the game' : ''}.`,
    standing(m.fenBefore, m.color, m.winBefore),
    m.prev && `They just played ${writeMove(m.prev.fen, m.prev.uci)}.`,
    `You played ${writeMove(m.fenBefore, m.uci)}.`,
  );
}

function open(l: Lesson, i: number, w: LessonWords): Lesson {
  const { joke: _, habit: __, told: ___, ...rest } = l;
  const at: Lesson = { ...rest, i, says: [], demo: null, busy: false };
  const m = at.moments[i];
  const extra = !!at.runs[i].extra;
  const scene = said(at, coach(sceneWords(m, extra)));
  if (extra) return ask(scene, w);
  const had = m.clock === undefined ? undefined : m.clock + (m.spent ?? 0);
  if (had !== undefined && had < SCRAMBLE) return ask(run(said(scene, coach(w.talk.scramble(had))), { thinking: 'clock' }), w);
  return { ...asks(scene, w.talk.askMind(itOf(m))), stage: 'mind' };
}

/** The question he answers on the board; a slip that only shows many moves later is explained at once. `show`: he wants to see the answer, so it is not asked. */
function ask(l: Lesson, w: LessonWords, show?: boolean): Lesson {
  const m = momentNow(l)!;
  const at = { ...l, demo: null, busy: false };
  if (!m.ask) return why(said(at, coach(w.talk.tooDeep())), w);
  if (show) return { ...at, stage: 'find', silent: true };
  // he has just said what they play: asking him would be asking twice
  const missed = m.ask !== 'move' && at.runs[at.i].missed;
  if (missed && can(askBoard(m), missed)) return { ...at, stage: 'find', silent: true, ahead: missed };
  return { ...asks(at, findWords(m, w)), stage: 'find' };
}
const findWords = (m: LessonMoment, w: LessonWords): string =>
  w.talk.find(m.ask === 'move' ? (m.kind === 'chance' ? 'chance' : 'better') : m.ask ?? 'reply', m.prev && writeMove(m.prev.fen, m.prev.uci));
const can = (fen: string | null, uci: string): boolean => { const c = fen && load(fen); return !!c && !!playUci(c, uci); };

/**
 * The coach stops a game he watches (ui/play): one moment, and the question at once. His own better move is not asked on
 * this board: he takes his move back and finds it in the game. What nobody can see at the board is told at once.
 */
export function stopAt(m: LessonMoment, w: LessonWords): Lesson {
  const l: Lesson = { stage: 'find', i: 0, moments: [m], runs: [blank()], says: [], busy: false, demo: null, over: false, live: m.color };
  if (m.ask === 'move') return said(l, coach(w.talk.stop(m.kind === 'chance' ? 'chance' : 'quiet')));
  if (!m.ask) return why(said(l, coach(w.talk.stop('deep'))), w);
  return ask(said(l, coach(w.talk.stop(m.kind === 'threat' ? 'threat' : 'unsafe'))), w);
}

/** The game goes on, nothing is stopped: he can still talk to the coach. `first`: what the coach says to begin with. */
export const playing = (me: Color, first = '', tone?: SayItem['tone']): Lesson =>
  said({ stage: 'end', i: 0, moments: [], runs: [], says: [], busy: false, demo: null, over: false, live: me }, coach(first, tone));
/** The same with its lines counted on from `n`: a game is one long talk, and every line in it has a number of its own. */
export const countedFrom = (n: number, l: Lesson): Lesson =>
  ({ ...l, says: l.says.map((s) => ({ ...s, id: s.id + n })), last: (l.last ?? 0) + n, ...(l.told !== undefined ? { told: l.told + n } : {}) });

/** The coach has told him the better move of a stopped game: finding it is not his any more. */
export function moveTold(l: Lesson): boolean {
  const r = l.runs[l.i];
  return !!l.live && !!r && (!!r.named || (momentNow(l)?.ask === 'move' && r.found === 'shown'));
}

function why(l: Lesson, w: LessonWords): Lesson {
  const m = momentNow(l)!;
  const again = m.spot ? l.moments.slice(0, l.i).filter((x, k) => x.spot === m.spot && !l.runs[k].extra).length : 0;
  const facts = l.runs[l.i].extra ? null : w.habit(m, again);
  const habit = facts ? w.talk.habit(facts) : '';
  const joke = w.talk.style === 'roast' ? w.talk.joke(roastsFor(m), roastKey(m)) : null;
  return { ...l, stage: 'why', busy: false, demo: null, told: l.last ?? 0, ...(joke ? { joke } : {}), ...(habit ? { habit } : {}) };
}

/** What his own move took: "a pawn". Null: nothing. */
function tookWith(m: LessonMoment): string | null {
  const c = load(m.fenBefore);
  const took = c && playUci(c, m.uci)?.captured;
  return took ? `a ${NAME[took]}` : null;
}

function onMind(l: Lesson, e: Extract<LessonEvent, { type: 'mind' }>, w: LessonWords): Lesson {
  const m = momentNow(l)!;
  const { mind, words, missed, show } = e;
  const at = run(e.said ? l : said(l, you(MIND_SAYS[mind])), { mind, ...(words ? { words: words.slice(0, WORDS) } : {}), ...(missed ? { missed } : {}) });
  const { talk } = w;
  if (mind === 'win') {
    const plan = planBoard(m);
    // he has named his next move: it goes on the board at once
    if (plan && !show && e.ahead && can(plan, e.ahead)) return { ...at, stage: 'show', ahead: e.ahead };
    // he wanted to win something, and his move did: there is no next move to show
    const took = tookWith(m);
    if (took) return ask(said(at, coach(talk.tookIt(took, m.kind === 'unsafe' || m.kind === 'threat'))), w, show);
    if (show) return ask(at, w, show);
    if (plan) return { ...asks(at, talk.showPlan()), stage: 'show' };
    return ask(said(at, coach('Your move gave check, so they have to answer it first.')), w);
  }
  if (mind === 'fear') {
    const before = fearBoard(m);
    if (show) return ask(at, w, show);
    if (before && e.ahead && can(before, e.ahead)) return { ...at, stage: 'show', ahead: e.ahead };
    if (before) return { ...asks(at, talk.showFear()), stage: 'show' };
    return ask(said(at, coach('You were in check, so there was a reason.')), w);
  }
  if (mind === 'unseen') return ask(run(said(at, coach(talk.saidUnseen())), { thinking: 'not_seen' }), w, show);
  if (mind === 'plan') return ask(said(at, coach(talk.saidPlan())), w, show);
  if (mind === 'safe') {
    const wrong = m.kind === 'unsafe' || m.kind === 'threat';
    return ask(run(said(at, coach(talk.saidSafe(m.kind))), wrong ? { thinking: 'not_checked' } : {}), w, show);
  }
  if (mind === 'fast') {
    const how = hasteOf(m);
    return ask(run(said(at, coach(talk.saidFast(m))), how === 'rushed' ? { thinking: 'rushed' } : how === 'clock' ? { thinking: 'clock' } : {}), w, show);
  }
  if (mind === 'none') return ask(run(said(at, coach(talk.saidNone())), { thinking: 'no_plan' }), w, show);
  return ask(said(at, coach(talk.saidForgot())), w, show);
}

function hintOf(l: Lesson, w: LessonWords): Lesson {
  const m = momentNow(l)!;
  const square = hintSquare(m);
  if (!square || l.runs[l.i].hint) return l;
  const piece = load(askBoard(m))?.get(square as never);
  const mine = m.color === 'white' ? 'w' : 'b';
  return run(said(l, coach(w.talk.hint({ square, moves: m.ask === 'move', whose: piece && piece.color !== mine ? 'theirs' : 'mine', ...(piece ? { piece: NAME[piece.type] } : {}) }))), { hint: true });
}

/** The question he had answered before it came: now it is asked after all. */
function askNow(l: Lesson, w: LessonWords): Lesson {
  if (!l.silent) return l;
  const { silent: _, ...at } = l;
  return asks(at, findWords(momentNow(l)!, w));
}

function onTried(l: Lesson, f: Found | null, w: LessonWords): Lesson {
  const at = { ...l, busy: false };
  if (!f) return askNow(said(at, coach(w.talk.cantPlay())), w);
  const r = l.runs[l.i];
  const mine = l.spoken ? at : said(at, you(writeMove(f.start, f.uci)));
  if (f.how === 'yes') {
    const first = r.tries.length === 0 && !r.hint;
    const { silent, ...rest } = mine;
    return why(run(said(rest, coach(joined(silent ? w.talk.sawIt() : w.talk.right(first), f.say), 'good')), { tries: [...r.tries, f.uci], found: first ? 'first' : 'later' }), w);
  }
  // what he had not seen is something else than what hurts most: he was not asked yet, so it is no wrong try
  if (l.silent) {
    const told = askNow(said(mine, coach(f.say)), w);
    return { ...told, demo: { start: f.start, uci: f.uci, good: false, ...(f.reply ? { reply: f.reply } : {}) } };
  }
  const next = run(said(mine, coach(joined(f.how === 'near' ? w.talk.near() : w.talk.wrong(), f.say), f.how === 'near' ? undefined : 'bad')), { tries: [...r.tries, f.uci] });
  const shown = { ...next, demo: { start: f.start, uci: f.uci, good: false, ...(f.reply ? { reply: f.reply } : {}) } };
  return shown.runs[l.i].tries.length === HINT_AFTER ? hintOf(shown, w) : shown;
}

/** His newest words are the answer that was taken: right under them he can say that he meant something else. */
export function justSaid(l: Lesson): boolean {
  const his = (x: Lesson) => x.says.filter((s) => s.who === 'you').at(-1)?.id;
  return !!l.was && his(l) === his(l.was);
}

/** He has used up his tries: the page fetches the answer and shows it. */
export const triesUsed = (l: Lesson): boolean => l.stage === 'find' && l.runs[l.i].tries.length >= MAX_TRIES;

/** "Test me": one changed position on an empty page. */
function testAt(l: Lesson, list: WhatIf[], k: number, right: number, w: LessonWords): Lesson {
  const { told: _, ...rest } = l;
  return asks(said({ ...rest, stage: 'test', says: [], busy: false, demo: null, test: { list, k, right } }, ...(k ? [] : [coach(w.talk.testStart())])), testWords(list[k]));
}

function onGuess(l: Lesson, yes: boolean, w: LessonWords, spoken?: true): Lesson {
  const t = testNow(l);
  if (!t || !l.test || l.test.said !== undefined) return l;
  const ok = yes === t.yes;
  const { list, k } = l.test;
  const right = l.test.right + (ok ? 1 : 0);
  const at = said({ ...l, test: { list, k, right, said: yes } }, ...(spoken ? [] : [you(TEST_ANSWERS[t.ask][yes ? 'yes' : 'no'])]), coach(joined(w.talk.testSaid(ok), t.why), ok ? 'good' : 'bad'));
  if (k + 1 < list.length) return at;
  return run(list.length > 1 ? said(at, coach(w.talk.testDone(right, list.length))) : at, { tests: { right, of: list.length } });
}

function finish(l: Lesson, w: LessonWords): Lesson {
  const { joke: _, habit: __, ...rest } = l;
  const at: Lesson = { ...rest, stage: 'end', says: [], demo: null, busy: false, over: true };
  const e = ending(at);
  const all = said(at,
    ...(e.asked ? [coach(w.talk.result(e.found, e.asked))] : []),
    ...(e.thinking ? [coach(w.talk.times(e.thinking.kind, e.thinking.n))] : []),
    ...(e.question ? [coach(w.talk.oneQuestion({ ...e.question, of: e.of }))] : []));
  return { ...all, told: all.last ?? 0 };
}
const onward = (l: Lesson, w: LessonWords): Lesson => (l.over || l.i + 1 >= l.moments.length ? finish(l, w) : open(l, l.i + 1, w));

export interface Ending {
  /** Moments he was asked about, and how many he found without the coach showing it. */
  asked: number;
  found: number;
  /** How many moments the lesson had (without the extra ones). */
  of: number;
  /** The question that would have caught the most of them. */
  question: { line: LineId; safe: boolean; n: number } | null;
  /** How he was thinking, when his answers say so: the most frequent one. */
  thinking: { kind: Thinking; n: number } | null;
  /** The kind of mistake to practise: the one that came up most, the costliest on a tie. */
  practise: SpotId | null;
}

/** What the lesson comes down to. */
export function ending(l: Pick<Lesson, 'moments' | 'runs'>): Ending {
  const own = l.moments.map((m, k) => ({ m, r: l.runs[k] })).filter((x) => !x.r.extra);
  const asked = own.filter((x) => x.r.found);
  const top = <T extends string>(xs: { key: T; cost: number }[]): { key: T; n: number } | null => {
    const by = new Map<T, { n: number; cost: number }>();
    for (const x of xs) { const b = by.get(x.key) ?? { n: 0, cost: 0 }; by.set(x.key, { n: b.n + 1, cost: b.cost + x.cost }); }
    const best = [...by].sort((a, b) => b[1].n - a[1].n || b[1].cost - a[1].cost)[0];
    return best ? { key: best[0], n: best[1].n } : null;
  };
  const question = top(own.map(({ m }) => { const q = questionOf(m); return { key: `${q.line}|${q.safe}`, cost: m.cost }; }));
  const [line, safe] = (question?.key ?? '').split('|');
  const thinking = top(own.flatMap(({ m, r }) => (r.thinking ? [{ key: r.thinking, cost: m.cost }] : [])));
  const practise = top(own.flatMap(({ m }) => (m.spot ? [{ key: m.spot, cost: m.cost }] : [])));
  return {
    asked: asked.length, found: asked.filter((x) => x.r.found !== 'shown').length, of: own.length,
    question: question && (question.n > 1 || own.length === 1) ? { line: line as LineId, safe: safe === 'true', n: question.n } : null,
    thinking: thinking ? { kind: thinking.key, n: thinking.n } : null,
    practise: practise?.key ?? null,
  };
}

/** He has answered in his own words: he may have been misunderstood. */
const inWords = (e: LessonEvent): boolean => (e.type === 'mind' && !!e.said) || (e.type === 'checking' && e.by === 'words') || ((e.type === 'notSure' || e.type === 'guess') && !!e.said);
/** After these he can still take it back. */
const STILL = new Set<LessonEvent['type']>(['said', 'reply', 'maybe', 'lost', 'shown', 'tried', 'failed', 'again', 'hint']);

export function step(l: Lesson, e: LessonEvent, w: LessonWords): Lesson {
  const next = stepOf(l, e, w);
  if (next === l) return l;
  const out: Lesson = { ...next };
  if (!out.busy) { delete out.sent; delete out.spoken; }
  if (!openKind(out)) { delete out.asked; delete out.silent; }
  if (e.type === 'checking' || !openKind(out)) delete out.ahead;
  if (e.type !== 'said' && e.type !== 'reply' && e.type !== 'maybe') delete out.maybe;
  if (e.type !== 'said' && e.type !== 'lost') delete out.lost;
  if (inWords(e)) { const { was: _, maybe: __, lost: ___, ...before } = l; out.was = before; }
  // the answer is out, or the talk has gone on after it: there is nothing left to take back
  else if ((e.type === 'tried' && out.stage === 'why') || (e.type === 'reply' && l.stage === 'why') || !(STILL.has(e.type) || (e.type === 'checking' && e.by === 'ahead'))) delete out.was;
  return out;
}

function stepOf(l: Lesson, e: LessonEvent, w: LessonWords): Lesson {
  switch (e.type) {
    case 'start': return l.stage === 'hello' && l.moments.length ? open(l, 0, w) : l;
    case 'mind': return l.stage === 'mind' ? onMind(l, e, w) : l;
    case 'checking': return l.stage === 'show' || l.stage === 'find'
      ? { ...l, busy: true, demo: null, ...(e.uci ? { sent: e.uci } : {}), ...(e.by === 'words' || (e.by === 'ahead' && (l.silent || l.runs[l.i].words)) ? { spoken: true as const } : {}) } : l;
    case 'shown': {
      if (l.stage !== 'show') return l;
      if (!e.verdict) return { ...said(l, coach(w.talk.cantPlay())), busy: false };
      const v = e.verdict;
      const at = run(said({ ...l, busy: false }, ...(l.spoken ? [] : [you(writeMove(v.start, v.uci))]), coach(v.say)), v.thinking ? { thinking: v.thinking } : {});
      return { ...at, demo: { start: v.start, uci: v.uci, good: v.thinking === 'hope' || v.thinking === 'late', ...(v.reply ? { reply: v.reply } : {}) } };
    }
    case 'notSure': return l.stage === 'show' ? ask(said(l, ...(e.said ? [] : [you('I\'m not sure')]), coach(w.talk.notSure())), w) : l;
    case 'tried': return l.stage === 'find' ? onTried(l, e.found, w) : l;
    case 'failed': return l.busy ? askNow({ ...said(l, coach(w.talk.noEngine())), busy: false }, w) : l;
    case 'again': return l.demo && (l.stage === 'find' || l.stage === 'show') ? { ...l, demo: null } : l;
    case 'hint': return l.stage === 'find' ? hintOf({ ...l, demo: null }, w) : l;
    case 'showMe': {
      if (l.stage !== 'find') return l;
      const m = momentNow(l)!;
      const lead = l.runs[l.i].tries.length >= MAX_TRIES ? w.talk.enough() : w.talk.shown();
      return why(run(said(l, coach(joined(lead, e.answer && `${writeMove(askBoard(m), e.answer)}.`))), { found: 'shown' }), w);
    }
    case 'next': {
      if (l.stage === 'show' && l.demo) return ask(l, w, e.quiet);
      if (l.stage === 'test' && l.test?.said !== undefined) {
        const { list, k, right } = l.test;
        if (k + 1 < list.length) return testAt(l, list, k + 1, right, w);
        return backToWhy(l);
      }
      return l.stage === 'why' ? onward(l, w) : l;
    }
    // the coach has asked something back ("The pawn, yes. Where does it go?"), or the engine is looking at his move: that comes first
    case 'asked': return l.stage === 'find' && !l.busy && !l.maybe ? askNow(l, w) : l;
    case 'test': return l.stage === 'why' && e.tests.length ? testAt(l, e.tests, 0, 0, w) : l;
    case 'guess': return onGuess(l, e.yes, w, e.said);
    case 'more': {
      if (l.stage !== 'why') return l;
      const put = <T,>(xs: T[], x: T): T[] => [...xs.slice(0, l.i + 1), x, ...xs.slice(l.i + 1)];
      return open({ ...l, moments: put(l.moments, e.moment), runs: put(l.runs, { ...blank(), extra: true as const }) }, l.i + 1, w);
    }
    case 'goto': return l.over && l.moments[e.i] ? why({ ...l, i: e.i, says: [], demo: null }, w) : l;

    // ----- his own words -----
    case 'said': return e.text.trim() ? said(l, you(e.text.trim())) : l;
    case 'reply': return said(l, coach(joined(e.text, e.back && questionAgain(l, w)), e.tone));
    case 'maybe': { const at = said(l, coach(e.text)); return { ...at, maybe: { ...e.maybe, at: at.last ?? 0 } }; }
    case 'lost': {
      const kind = openKind(l), n = (l.lost ?? 0) + 1;
      return { ...said(l, coach(n === 1 ? w.talk.lost() : w.talk.lostAgain(kind === 'mind' || kind === 'test' ? kind : kind ? 'board' : l.live ? 'game' : 'talk'))), lost: n };
    }
    case 'better': {
      const m = momentNow(l);
      if (!l.live || !m) return l;
      // asked twice, or it is out already: the move was the question itself
      const now = l.runs[l.i].wants || (m.ask === 'move' && l.stage === 'why');
      return now ? run(said(l, coach(w.talk.betterNow(writeMove(m.fenBefore, m.best.uci)))), { named: true }) : run(said(l, coach(w.talk.seekFirst())), { wants: true });
    }
    case 'notThat': {
      if (!l.was) return l;
      const back: Lesson = { ...l.was, says: l.says, last: l.last };
      return said(back, coach(joined(w.talk.takenBack(), !e.more && questionAgain(back, w))));
    }
    case 'on': return l.stage === 'mind' ? ask(said(l, coach(w.talk.goOn())), w, e.show) : l;
    case 'skip':
      if (l.stage === 'test' && l.test?.said === undefined) return backToWhy(l);
      return l.stage === 'hello' || l.stage === 'end' ? l : onward(l, w);
  }
}

/** From a test back to the reason: all of it is there at once. */
function backToWhy(l: Lesson): Lesson {
  const { test: _, ...rest } = l;
  return { ...rest, stage: 'why', says: [], busy: false, demo: null, told: l.last ?? 0 };
}

/** Which style of words a lesson is told in can be changed on the way: only what is said next changes. */
export type { Style };

/** The dots at the top: one per moment, in order. */
export function dotsOf(l: Lesson): ('done' | 'now' | 'open')[] {
  return l.moments.map((_, k) => (l.over || k < l.i ? 'done' : k === l.i && l.stage !== 'hello' ? 'now' : 'open'));
}
