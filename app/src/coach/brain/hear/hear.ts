// What he means when he talks to the coach in a lesson: the answer to the open question, one of the things his buttons do, a
// question of his own, or nothing the rules can read. Rules only, no AI. `sure` is told apart from a guess: what is not
// sure goes to the coach's AI when there is a key, and else he is asked, never guessed for (docs, coach/talking.md).
import type { PieceSymbol } from 'chess.js';
import { legalMoves, load } from '../../../core/board';
import { whyNot } from '../../../core/cantPlay';
import { askBoard, fearBoard, planBoard } from '../judge';
import { NAME } from '../scene';
import type { TestAsk } from '../whatIf';
import { askedBeside, commandBeside, commandIn, commandInside, gameCommandIn, hadNone, notThat, socialIn, styleIn, unsure } from './commands';
import { BUTTONS, mindIn, numberIn } from './minds';
import { readMove, type MoveBoard, type Reading } from './moves';
import { asking, isTrying, trying } from './questions';
import { count, guess, sure, type Ear, type Heard, type Hearing, type Maybe, type Part } from './types';
import { asks, bySound, clausesOf, opensAsking, plain } from './words';

export type { About, Do, Ear, Heard, Hearing, Maybe } from './types';

/** "…, game over, no": a little question at the end, not a no. */
const TAG = /(?<=\S+ \S+ \S.*) (no|right|yes|huh|or not|or|you know|okay|ok)$/;
function partsOf(text: string): Part[] {
  const out: Part[] = [];
  for (const c of clausesOf(text)) {
    let t = c.words.join(' ').replace(TAG, '');
    // "bishop no no with the knight": the no begins something new
    for (let x = /^(.*\S) ((?:ah |oh )?(?:no no|no wait|wait no|no sorry|sorry no)(?: no| wait)*)(?: (.*))?$/.exec(t); x; x = null) { out.push({ t: x[1], lead: c.lead }, { t: x[2], lead: '' }); t = x[3] ?? ''; }
    if (t) out.push({ t, lead: c.lead });
  }
  return out;
}

// ---------- the answer to a question on the board ----------

const only = (r: Reading): string | undefined => (r.what === 'move' && !r.other && r.moves.length === 1 ? r.moves[0] : undefined);
/** He takes back what he said: what counts comes after it. */
const BACK = /^((ah|oh|hmm+|okay|ok|uh|um|but) )*(no+|nope|wait|sorry|forget it|not that one|not that|scratch that|actually|i mean|or rather|or no)\b/;
/** He weighs things up: the first move he names is not yet his answer. */
const WEIGHS = /\b(or|hmm+|not sure|nothing)\b/;
/** He wants to know something about a piece. "What about the knight?" names one, though, and "which knight" may do so. */
const WONDERS = /^((so|and|but|or|ok|okay|hmm+|well|oh|wait|no|yes|yeah|coach) )*(why|whats?|how|when|where|who|whos)\b(?! (about|if|is it)\b)/;
/** He wants to hear what the coach thinks of a move. */
const WANTS_WORD = /\b(should i|shall i|do you think|what do you|your opinion|(is|was|would) (it|that|this|[kqrnb]?[a-h]?x?[a-h][1-8]) (be )?(a |any )?(good|bad|better|ok|okay|safe|fine|possible|smart|stupid|dumb|idea|mistake|blunder)|good idea|bad idea|any good|which (one )?(is )?better)\b/;
/** Up to this many words the rules read a move for sure; what is longer has more in it than one move. */
const LONG = 20;
const THEN = /^(then|and then|because|cause|cuz|since|so|so that|and after|after that|but then|but)$|^and /;

function moveIn(text: string, t: string, parts: Part[], b: MoveBoard): Hearing | null {
  const n = count(t);
  // "not the one on h7, the other one"
  const out = new Set([...t.matchAll(/\bnot (?:the )?(?:other )?(?:one |pawn |knight |that one )?(?:on |to |at |from )([a-h][1-8])\b/g)].map((x) => x[1]));
  if (out.size) {
    const rest = readMove(t.replace(/\bnot (the )?(other )?(one |pawn |knight |that one )?(on |to |at |from )[a-h][1-8]\b/g, ', '), b);
    const left = rest.moves.filter((u) => !out.has(u.slice(2, 4)));
    if (left.length === 1) return sure({ kind: 'move', uci: left[0] });
  }

  // what he takes back does not count, when something comes after it
  let from = 0;
  parts.forEach((p, k) => { if (k > 0 && BACK.test(p.t)) from = k; });
  const said = (ps: Part[]): string => ps.map((p, k) => (k === 0 ? p.t.replace(BACK, '').trim() : p.t)).filter(Boolean).join(', ');
  const tail = from ? said(parts.slice(from)) : '';
  if (from && tail) {
    const last = readMove(tail, b);
    const head = readMove(parts.slice(0, from).map((p) => p.t).join(', '), b);
    if (only(last) && count(tail) <= 14 && n <= LONG && !WEIGHS.test(tail)) return sure({ kind: 'move', uci: only(last)! });
    // "…takes on f7 with the bishop, no, with the knight"
    if (last.what === 'piece' && head.what === 'move' && head.moves.length) {
      const to = new Set(head.moves.map((u) => u.slice(2, 4)));
      const c = load(b.fen);
      const hits = c ? c.moves({ verbose: true }).filter((m) => m.piece === last.piece && to.has(m.to)) : [];
      if (hits.length === 1) return n <= LONG ? sure({ kind: 'move', uci: hits[0].from + hits[0].to + (hits[0].promotion ?? '') }) : guess({ kind: 'move', uci: hits[0].from + hits[0].to + (hits[0].promotion ?? '') });
    }
    if (last.what === 'move' && last.moves.length) return guess(only(last) ? { kind: 'move', uci: only(last)! } : { kind: 'which', moves: last.moves });
  }

  const r = readMove(text, b);
  if (r.what === 'none' || r.what === 'idea') return null;
  if (r.what === 'piece') {
    // "my knight" is what they take, unless a move of his own is wanted. "What does the king do there?" is a question of his
    const his = (b.fen.split(' ')[1] === 'b' ? 'black' : 'white') === b.me;
    return n <= 14 && (his || !/\b(my|mine)\b/.test(t)) && !from && !WONDERS.test(t) ? sure({ kind: 'piece', piece: r.piece! }) : null;
  }
  if (r.other) return null;
  if (!r.moves.length) {
    const what = /[a-h][1-8]/.test(t) ? undefined : /\b(mate|checkmate|mates)\b/.test(t) ? 'mate' as const : /\bcheck\b/.test(t) ? 'check' as const : undefined;
    const why = !what && r.named ? whyNot(b.fen, r.named, b.me) : null;
    const none: Heard = { kind: 'impossible', ...(what ? { what } : {}), ...(why ? { why } : {}) };
    // "what if my knight takes on f7?", while it is their turn: a plan of his, not a slip of the tongue
    return n <= 14 && !from && !opensAsking(t) ? sure(none) : guess(none);
  }
  // every move he names, stretch by stretch, and whether it only tells what comes next
  const named: { uci: string; k: number }[] = [];
  parts.forEach((p, k) => { const u = only(readMove(p.t, b)); if (u && !named.some((x) => x.uci === u)) named.push({ uci: u, k }); });
  const follow = named.length > 1 && named.slice(1).every((x) => THEN.test(parts[x.k].lead));
  if (named.length > 1 && !follow) {
    const which: Heard = { kind: 'which', moves: named.map((x) => x.uci).slice(0, 4) };
    return named.slice(1).every((x) => parts[x.k].lead.startsWith('or')) && n <= LONG ? sure(which) : guess(which);
  }
  const uci = named[0]?.uci ?? only(r);
  const weighs = from > 0 || WEIGHS.test(parts.slice(0, (named[0]?.k ?? 0) + 1).map((p) => p.t).join(' ').replace(/^(hmm+|not sure|i dont know|no|or) /, ''));
  if (uci && (r.moves.length === 1 || follow)) return !weighs && n <= LONG ? sure({ kind: 'move', uci }) : guess({ kind: 'move', uci });
  return !from && n <= LONG ? sure({ kind: 'which', moves: r.moves }) : guess({ kind: 'which', moves: r.moves });
}

// ---------- "Is it safe now?" ----------

const YES = /^(yes|yep|yeah|yup|sure|of course|correct|true|definitely|absolutely|i think so|probably( yes)?|it is|it does|it works|works|safe|now it|ok now|still works|i think (yes|its safe|it is|it works|it does)|y)\b/;
const NO = /^(no|nope|nah|never|it isnt|it doesnt|not (really|safe|now|any ?more|yet)|same (thing|shit|problem|story|again)|still (the same|not|bad|loses|losing|hanging)|doesnt work|it still|i dont think so|i think (not|no|it isnt|it doesnt|its not)|n)\b/;
function guessIn(t: string, parts: Part[], ask: TestAsk): Hearing | null {
  // "yes, wait, no, … final answer no": the last one counts
  const said = parts.map((p) => /^(?:(?:so|ok|okay|then|well|final answer|my answer is|i say|lets say|say|its|its a|and|i think|yes|no|ah|oh|hmm+|definitely|probably) )*(yes|yep|yeah|no|nope|nah)$/.exec(p.t)?.[1]).filter((x): x is string => !!x);
  if (said.length > 1 || (said.length === 1 && parts.length > 1 && /^(yes|yep|yeah|no|nope|nah)\b/.exec(t)?.[0] !== said[0])) return sure({ kind: 'guess', yes: /^y/.test(said.at(-1)!) });
  const good = /\b(works? now|its (now )?(safe|fine|good|ok|okay)( now)?|is (safe|fine|good)( now)?|now its? (is )?(good|safe|fine|ok)|(cant|cannot|can not|couldnt) (just |really )?(take|be taken|punish|do anything|win|come in)|say yes|no (more )?(problem|danger))\b/.test(t);
  const bad = /\b((still|again) (loses?|losing|bad|wins? (the|my|a)|takes|hangs|hanging|not)|doesnt work|not safe|isnt safe|not good|isnt good|(he|they) (still |can still |can |just )?(wins?|takes?|captures?) (it|my|the|a)|say no|i (still )?lose)\b/.test(t);
  const flip = ask !== 'safe';
  const y = YES.test(t), n = NO.test(t);
  if (/\b(only if|unless|maybe|depends|fifty|coin|not sure|dont know|idk|no idea)\b/.test(t) && !/\bsay (yes|no)\b/.test(t)) return count(t) <= 10 && !y && !n ? sure({ kind: 'unsure' }) : null;
  if (y !== n && !(y && bad && !flip) && !(n && good && !flip)) return count(t) <= 18 ? sure({ kind: 'guess', yes: y }) : guess({ kind: 'guess', yes: y });
  if (y === n && good !== bad && !flip) return count(t) <= 26 ? sure({ kind: 'guess', yes: good }) : guess({ kind: 'guess', yes: good });
  return null;
}

// ---------- all of it ----------

/** "No, he …", after something was understood: he may be putting it right, and only somebody who knows what it was can tell. */
const AGAINST = /^((no+|nope|nah|wait|sorry|actually) )+(no+ )*(i|im|its|it|that|thats|the|my|he|she|they|what|you|not)\b/;

/** What he said, read at the place where the lesson stands. */
export function hear(text: string, e: Ear): Hearing {
  const h = listen(text, e);
  return h.sure && e.undo && /^(mind|move|which|piece|guess)$/.test(h.heard.kind) && AGAINST.test(plain(text)) ? { ...h, sure: false } : h;
}

const KIND: Record<string, PieceSymbol> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q' };
/** What "it" is after "I was worried about my knight on c6" (or "I wanted his pawn"): the one piece he spoke of that can be taken on this board. */
function itIn(said: string, fen: string, fear?: boolean): string | undefined {
  const c = load(fen);
  if (!c) return undefined;
  const t = plain(said), all = `${t} ${bySound(t.split(' '))?.join(' ') ?? ''}`;
  const one = (xs: string[]) => (xs.length === 1 ? xs[0] : undefined);
  const taken = [...new Set(legalMoves(c).filter((x) => x.captured).map((x) => x.to))];
  if (/\b[a-h][1-8]\b/.test(all)) return one(taken.filter((sq) => all.includes(sq)));
  const kinds = new Set([...t.matchAll(fear ? /\b(?:my|the|that|this) (pawn|knight|bishop|rook|queen)\b/g : /\b(?:his|her|their|the|that|this) (pawn|knight|bishop|rook|queen)\b/g)].map((x) => KIND[x[1]]));
  return one(taken.filter((sq) => kinds.has(c.get(sq)!.type)));
}

/** The board of the open question, and how his words are read on it. */
function boardOf(e: Ear): MoveBoard | null {
  const m = e.m;
  if (!m || (e.stage !== 'show' && e.stage !== 'find')) return null;
  const fen = e.stage === 'find' ? askBoard(m) : e.fear ? fearBoard(m) : planBoard(m);
  const move = e.stage === 'find' && m.ask === 'reply' ? m.uci : e.stage === 'show' && !e.fear ? m.uci : m.prev?.uci;
  const last = (fen && e.stage === 'show' && e.said && itIn(e.said, fen, e.fear)) || move?.slice(2, 4);
  return fen ? { fen, me: e.me, ...(last ? { last } : {}), threats: e.stage === 'show' || m.ask === 'threat', bothSides: e.stage === 'find' && m.ask !== 'move' } : null;
}

/** "The king. Where does it go?" "Next to the bishop, f7." Null: he speaks of something else, or of another piece. */
function thatPiece(text: string, b: MoveBoard | null, piece: PieceSymbol): Hearing | null {
  if (!b) return null;
  const alone = readMove(text, b);
  if (alone.what === 'none' || (alone.piece && alone.piece !== piece)) return null;
  // "next to the bishop, f7" is about where it goes, "takes the pawn" about what it does
  const read = [`${NAME[piece]}, ${text}`, `${NAME[piece]} ${text}`].map((all) => moveIn(all, plain(all), partsOf(all), b)).filter((x) => x && /^(move|which|impossible)$/.test(x.heard.kind));
  return read.find((x) => x!.sure && x!.heard.kind === 'move') ?? read[0] ?? null;
}

/** A question of the coach may be open here. */
const OPEN = new Set<Ear['stage']>(['mind', 'show', 'find', 'test']);

function listen(text: string, e: Ear): Hearing {
  const t = plain(text);
  if (!t) return /\?/.test(text) ? sure({ kind: 'do', what: 'repeat' }) : guess({ kind: 'lost' });
  const n = count(t);
  const parts = partsOf(text);

  // something the coach asked on top: "Which one?", "Did you mean…?", "A hint?"
  if (e.maybe) { const x = e.maybe.piece ? thatPiece(text, boardOf(e), e.maybe.piece) : maybeIn(text, t, e, e.maybe); if (x) return x; }
  // in a game "take it back" is about his move, not about what he said
  const game = e.live ? gameCommandIn(t, !!e.m) : null;
  if (game) return sure({ kind: 'do', what: game });
  if (e.undo) {
    const un = notThat(t);
    if (un) return sure({ kind: 'notThat', rest: restAfter(text, un) });
    if (e.stage !== 'test' && /^(no+|nope)( no+)*$/.test(t)) return sure({ kind: 'notThat', rest: '' });
  }
  const style = styleIn(t);
  if (style) {
    const more = askedBeside(t);
    if (more?.only) return listen(more.rest, e);
    return (n <= 24 ? sure : guess)({ kind: 'style', style, ...(more ? { rest: more.rest } : {}) });
  }

  const done = commandIn(t, e.stage);
  if (e.stage === 'test' && done !== 'next') { const x = guessIn(t, parts, e.ask ?? 'safe'); if (x?.sure) return x; }
  if (done) return sure({ kind: 'do', what: done });
  // "what is the best move?", while he is to find it out himself: a question, and the coach knows what to say to it
  const later = OPEN.has(e.stage) ? commandIn(t, 'why') : null;
  if (later === 'better') return sure({ kind: 'ask', about: 'better' });
  // "test me", "another one": what comes when this one is done
  if ((later === 'test' || later === 'more') && n <= 6) return sure({ kind: 'do', what: later });
  const social = socialIn(t);
  if (social) {
    // "ok" goes on once everything is said; at an open question it is no answer
    if (social === 'ok' && (e.stage === 'why' || e.stage === 'end')) return sure({ kind: 'do', what: 'next' });
    if (social === 'ok' && e.stage === 'hello') return sure({ kind: 'do', what: 'start' });
    if (social === 'ok' && e.stage === 'mind') return sure({ kind: 'lost' });
    return sure({ kind: 'social', what: social });
  }
  const beside = commandBeside(parts);

  if (e.stage === 'mind' && e.m) {
    const k = numberIn(t, BUTTONS.length);
    if (k !== null) return sure({ kind: 'mind', mind: BUTTONS[k] });
    if (unsure(t) && !/^(no|none|nothing)\b/.test(t)) return sure({ kind: 'unsure' });
    const got = mindIn(text, t, parts, e);
    if (beside && (beside.first || beside.what === 'wait' || !got?.sure)) return sure({ kind: 'do', what: beside.what });
    // "no idea, just show me the move": he did answer, and that is what he wants next
    const then = beside?.what === 'show' || beside?.what === 'hint' || beside?.what === 'skip' ? { then: beside.what } : {};
    const q = asking(text, t, parts, e, !got?.sure);
    if (q?.sure) return q;
    const own = opensAsking(parts[0]?.t ?? t) && isTrying(parts[0]?.t ?? t) ? trying(parts[0].t, e, n <= 14) : null;
    if (own) return own;
    // "…, is that bad?" after an answer leaves it an answer
    const open = opensAsking(parts[0]?.t ?? t) || (asks(text) && parts.length < 2);
    if (got && !(open && !got.sure)) return { heard: { kind: 'mind', mind: got.mind, ...(got.uci ? { uci: got.uci } : {}), ...(got.reply ? { reply: got.reply } : {}), ...then }, sure: got.sure && !open };
    return q ?? inside(t) ?? (got ? guess({ kind: 'mind', mind: got.mind, ...(got.uci ? { uci: got.uci } : {}), ...(got.reply ? { reply: got.reply } : {}) }) : guess(asks(text) ? { kind: 'ask', about: 'other' } : { kind: 'lost' }));
  }

  if ((e.stage === 'show' || e.stage === 'find') && e.m) {
    const m = e.m;
    const b = boardOf(e);
    if (beside) return sure({ kind: 'do', what: beside.what });
    // "would g6 be good for me there?": he asks about a move of his own while theirs is wanted
    const mine = e.stage === 'find' && m.ask !== 'move' && asks(text) && /\b(for me|(can|could|should|would|may|cant|couldnt|shouldnt|if|when) i|i (play|played|do|go|move|put|block|defend))\b/.test(t);
    if (mine) { const own = trying(text, { ...e, sees: undefined }, n <= 16); if (own) return own; }
    let move = b && moveIn(text, t, parts, b);
    // his own move from the game, while a better one is wanted: "castling looked like the best move in the world"
    if (e.stage === 'find' && m.ask === 'move' && move?.heard.kind === 'move' && move.heard.uci === m.uci && n > 3) move = null;
    const q = asking(text, t, parts, e, !(move?.sure && move.heard.kind === 'move'));
    if (q?.sure) return q;
    if (move?.sure) return move;
    if (unsure(t) || (!move && unsure(parts[0]?.t ?? '') && !asks(text)) || (hadNone(t) && !(move && move.heard.kind === 'move'))) return n <= 30 ? sure({ kind: 'unsure' }) : guess({ kind: 'unsure' });
    const loose = inside(t);
    if (loose && !(move && move.heard.kind === 'move')) return loose;
    return move ?? q ?? loose ?? guess(asks(text) ? { kind: 'ask', about: 'other' } : { kind: 'lost' });
  }

  if (beside) return sure({ kind: 'do', what: beside.what });
  if (e.stage === 'test') {
    if (unsure(t) || (hadNone(t) && n <= 12)) return sure({ kind: 'unsure' });
    const x = guessIn(t, parts, e.ask ?? 'safe');
    const q = asking(text, t, parts, e, !x);
    if (q?.sure) return q;
    return x ?? q ?? inside(t) ?? guess(asks(text) ? { kind: 'ask', about: 'other' } : { kind: 'lost' });
  }

  // nothing is open: everything may be asked
  const q = asking(text, t, parts, e, true);
  if (q?.sure) return q;
  // a game goes on, and he names a move of his: "knight to d2" with two knights, "queen takes f7" that can't be played. With a
  // question around it ("where should it go, g5 or e5?", "why not d4?") he wants to hear what the coach thinks, not to play it
  const his = e.live && !e.m && e.sees ? moveIn(text, t, parts, { fen: e.sees.fen, me: e.me, ...(e.sees.last ? { last: e.sees.last } : {}) }) : null;
  if (his?.sure && (his.heard.kind === 'move' || his.heard.kind === 'which' || (his.heard.kind === 'impossible' && !asks(text) && n <= 8))) return parts.some((p) => opensAsking(p.t)) || WANTS_WORD.test(t) ? guess(his.heard) : his;
  if (unsure(t) && !/^(no|none|nothing)$/.test(t)) return sure({ kind: 'unsure' });
  if (e.stage === 'why' && (isTrying(t) || n <= 6)) { const x = trying(text, e, n <= 16); if (x) return x; }
  // "what about knight to f4?", and it is pinned: with a reason at hand that is an answer too
  if (!q && his?.heard.kind === 'impossible' && his.heard.why) return guess(his.heard);
  return q ?? inside(t) ?? guess(asks(text) ? { kind: 'ask', about: 'other' } : { kind: 'lost' });
}

/** An answer outside a lesson, to a question that stands beside a board: a move on that board, or yes or no. `piece`: he named it just before. */
export function hearAnswer(text: string, ask: MoveBoard | 'yesno', piece?: PieceSymbol): Hearing {
  const t = plain(text);
  if (!t) return guess({ kind: 'lost' });
  const its = piece && ask !== 'yesno' ? thatPiece(text, ask, piece) : null;
  if (its) return its;
  const parts = partsOf(text);
  const x = ask === 'yesno' ? guessIn(t, parts, 'safe') : null;
  if (x?.sure) return x;
  const done = commandIn(t, ask === 'yesno' ? 'test' : 'find') ?? commandBeside(parts)?.what;
  if (done) return sure({ kind: 'do', what: done });
  if (unsure(t)) return sure({ kind: 'unsure' });
  const move = ask === 'yesno' ? null : moveIn(text, t, parts, ask);
  // "why not knight f3?", "what if I take?": he wants to talk about it first
  if (opensAsking(parts[0]?.t ?? t)) return guess(move?.heard ?? { kind: 'ask', about: 'other' });
  return move ?? x ?? guess({ kind: 'lost' });
}

/** Buried in a longer sentence that says nothing else. A wait or a hint does no harm, so it may be acted on. */
function inside(t: string): Hearing | null {
  const what = commandInside(t);
  return what ? { heard: { kind: 'do', what }, sure: what !== 'show' || count(t) <= 24 } : null;
}

/** His words after "no, I meant": said in the same breath, they are the new answer. */
function restAfter(text: string, said: string): string {
  const words = text.trim().split(/\s+/);
  return words.slice(said.trim().split(' ').length).join(' ').replace(/^[\s,.;:!?-]+/, '');
}

function maybeIn(text: string, t: string, e: Ear, maybe: Maybe): Hearing | null {
  const yes = /^(yes|yep|yeah|yup|ok|okay|sure|please|yes please|right|exactly|correct|of course|go on|do it)( (please|that one|i did|coach|yes))*$/.test(t);
  if (maybe.hint) {
    if (yes) return sure({ kind: 'do', what: 'hint' });
    if (/^(no|nope|nah|not yet|no thanks|no thank you|without)( .*)?$/.test(t) && count(t) <= 5) return sure({ kind: 'do', what: 'wait' });
    return null;
  }
  if (maybe.minds?.length) {
    const n = numberIn(t, maybe.minds.length);
    if (n !== null) return sure({ kind: 'mind', mind: maybe.minds[n] });
    if (yes && maybe.minds.length === 1) return sure({ kind: 'mind', mind: maybe.minds[0] });
    return null;
  }
  if (maybe.moves?.length && (e.m || maybe.fen)) {
    const n = numberIn(t, maybe.moves.length);
    if (n !== null) return sure({ kind: 'move', uci: maybe.moves[n] });
    if ((yes || /^(yes )?play it$/.test(t)) && maybe.moves.length === 1) return sure({ kind: 'move', uci: maybe.moves[0] });
    // "Shall I play it?" "No."
    if (maybe.fen && /^(no|nope|nah|not yet|no thanks|no thank you)$/.test(t)) return sure({ kind: 'do', what: 'wait' });
    // "the pawn", "with the knight", "the one on c3": read among those that fit
    const fen = maybe.fen ?? (e.stage === 'find' ? askBoard(e.m!) : e.fear ? fearBoard(e.m!) : planBoard(e.m!));
    const c = fen && load(fen);
    if (!fen || !c) return null;
    const r = readMove(text, { fen, me: e.me, bothSides: true });
    const among = r.moves.filter((u) => maybe.moves!.includes(u));
    if (among.length === 1) return sure({ kind: 'move', uci: among[0] });
    // a square stands alone ("the one on c3") or inside a move ("Bxc4"): a move that is none of them must not become one
    const squares = t.match(/[a-h][1-8](?!\d)/g) ?? [];
    const left = maybe.moves.filter((u) => (r.piece ? c.get(u.slice(0, 2) as never)?.type === r.piece : true) && squares.every((s) => u.includes(s)));
    if (left.length === 1 && left.length < maybe.moves.length) return sure({ kind: 'move', uci: left[0] });
  }
  return null;
}
