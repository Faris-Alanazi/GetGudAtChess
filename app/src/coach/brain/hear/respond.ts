// What the lesson does with what he said (hear.ts, or a step of the coach's AI). An answer closes the open question. Everything
// else leaves it open: the coach replies in a sentence and comes back to it. Two rules hold everywhere: what he is still to
// find out himself is not told, and what is not sure is never taken for his answer: the AI reads it, or he is asked.
// Pure: what was heard + where the lesson stands = things to do, one after another (coach/lesson/useTalk.ts does them).
import type { PieceSymbol, Square } from 'chess.js';
import type { LessonStep } from '../../protocol';
import { load, playUci } from '../../../core/board';
import { answerOf, askBoard, fearBoard, hintSquare, planBoard, writeMove } from '../judge';
import { hiddenIn, momentNow, openKind, questionExplained, testNow, type Lesson, type LessonEvent, type LessonWords } from '../lesson';
import { NAME } from '../scene';
import type { Style } from '../talk';
import { hear } from './hear';
import type { Lead } from './line';
import { pieceIn, replyTo, tooEarly, type Facts } from './replies';
import type { Do, Ear, Heard, Hearing } from './types';

/** Buttons of the page. gold: the big one. The last three: in a game that is being played, where the first two are no buttons. */
export type PageButton = 'gold' | 'better' | 'tell' | 'practise' | 'more' | 'test' | 'takeBack' | 'keep' | 'resign';

export type Doing =
  | { act: LessonEvent }
  /** A move he named: his answer to the question on the board, or his next move in a game that goes on. */
  | { answer: string }
  /** The coach shows the answer. */
  | { showMe: true }
  | { page: PageButton }
  | { style: Style }
  /** "What if…?": the engine looks, and the board shows it. */
  | { look: { fen: string; uci: string; lead?: Lead } }
  /** These words once more, now that the question before is open again. */
  | { again: string }
  /** The coach's AI reads it. */
  | { ai: true };

export interface Page {
  /** There is a Claude key, and the coach may use it. */
  ai: boolean;
  /** Why he may not, though there is one: it is switched off, or the AI cannot be reached. */
  silent?: 'off' | 'down';
  /** What the page has once the reason is out. */
  can: Partial<Record<PageButton, boolean>>;
  /** The newest thing the coach said, for "say that again". */
  last?: string;
  facts: Facts;
  /** The board he sees. */
  fen: string;
}

const canPlay = (fen: string | null, uci: string): boolean => { const c = fen && load(fen); return !!c && !!playUci(c, uci); };

/** Where the lesson stands, for the ears. `sees`: the board he looks at once the answer is out. */
export function earOf(l: Lesson, sees?: Ear['sees']): Ear {
  const m = momentNow(l), test = testNow(l);
  const told = l.stage === 'test' && l.test?.said !== undefined;
  return {
    stage: told ? 'why' : l.stage, me: m?.color ?? l.live ?? 'white', ...(m ? { m } : {}), ...(l.live ? { live: true } : {}),
    ...(l.stage === 'show' && l.runs[l.i].mind === 'fear' ? { fear: true } : {}), ...(l.stage === 'show' && l.runs[l.i].words ? { said: l.runs[l.i].words } : {}), ...(test && !told ? { ask: test.ask } : {}),
    ...(l.maybe ? { maybe: l.maybe } : {}), ...(l.was ? { undo: true } : {}), ...(sees && !hiddenIn(l) ? { sees } : {}),
  };
}

export function respond({ heard, sure }: Hearing, words: string, l: Lesson, w: LessonWords, p: Page): Doing[] {
  const m = momentNow(l);
  const open = openKind(l);
  const talk = w.talk;
  const say = (text: string, back?: true): Doing => ({ act: { type: 'reply', text, ...(back ? { back } : {}) } });
  const lost: Doing = { act: { type: 'lost' } };
  const maybe = (text: string, x: { minds?: Extract<Heard, { kind: 'mind' }>['mind'][]; moves?: string[]; fen?: string; hint?: true; piece?: PieceSymbol }): Doing => ({ act: { type: 'maybe', text, maybe: { ...x, words } } });
  /** A game that goes on: nothing is stopped, and he has the board. */
  const free = !!l.live && !m;
  /** The board shows a try, or his idea with their answer: back to the question first. */
  const clear: Doing[] = l.demo && (l.stage === 'find' || l.stage === 'show') ? [{ act: { type: 'again' } }] : [];

  // what he feared or planned has its verdict, and nothing is asked just now: a move or a piece he names is meant for what comes next
  if (l.stage === 'show' && l.demo && m) {
    const ahead = hear(words, earOf({ ...l, stage: 'find', demo: null }));
    if (ahead.sure && (ahead.heard.kind === 'move' || ahead.heard.kind === 'which' || ahead.heard.kind === 'piece')) {
      return m.ask ? [{ act: { type: 'next', quiet: true } }, { again: words }, { act: { type: 'asked' } }] : [{ act: { type: 'next' } }, ...(p.ai ? [{ again: words }] : [])];
    }
    const here = l.runs[l.i].mind === 'fear' ? fearBoard(m) : planBoard(m);
    if (heard.kind === 'move' && m.ask && !canPlay(here, heard.uci) && canPlay(askBoard(m), heard.uci)) return [{ act: { type: 'next', quiet: true } }, { answer: heard.uci }];
  }

  /** He asks for what he is to find out himself. */
  function notNow(): Doing[] {
    if (l.stage === 'hello') return [p.ai ? { ai: true } : { act: { type: 'start' } }];
    if (open === 'mind' || open === 'plan' || open === 'fear') return [say(talk.firstYou(), true)];
    if (open === 'test') return [say(talk.takeAGuess())];
    if (!open) return [say(talk.later())];
    const square = hintSquare(m!);
    if (!square) return [say('', true)];
    return l.runs[l.i].hint ? [say(talk.youFind(square))] : [maybe(talk.notYet(), { hint: true })];
  }

  /** In a game that goes on he names a move of his. The coach never moves on a guess: "yes", or the same move once more, plays it. */
  function playMove(moves: string[]): Doing[] {
    if ((p.fen.split(' ')[1] === 'b' ? 'black' : 'white') !== l.live) return [p.ai ? { ai: true } : say(talk.theirTurn())];
    if (moves.length > 1) return moves.length <= 4 ? [maybe(talk.which(), { moves, fen: p.fen })] : [say(talk.whichPiece())];
    return l.maybe?.fen === p.fen && l.maybe.moves?.includes(moves[0]) ? [{ answer: moves[0] }] : [maybe(talk.playIt(writeMove(p.fen, moves[0])), { moves, fen: p.fen })];
  }

  /** What is different while a game is being played: his own move is on the board, and only he takes it back or keeps it. */
  function inGame(what: Do): Doing[] | null {
    if (what === 'takeBack') return p.can.takeBack ? [{ page: 'takeBack' }] : [say(talk.noneThere('takeBack'))];
    if (what === 'resign') return [{ page: 'resign' }];
    if (what === 'keep') return p.can.keep ? [{ page: 'keep' }] : [say(talk.playOn())];
    if (what === 'test' || what === 'more' || what === 'practise') return [say(talk.afterGame(), ...(open ? [true as const] : []))];
    if (m) {
      // "go on" may mean both
      if (what === 'next' || what === 'skip') return [say(talk.takeOrKeep())];
      // the move is the question itself, and he wants to know it: the coach shows it, as with the button
      if (what === 'better' && open === 'move' && l.runs[l.i].wants) return [...clear, { showMe: true }];
      if (what === 'better' || (what === 'show' && !open)) return [{ act: { type: 'better' } }];
      return null;
    }
    if (what === 'next' || what === 'skip' || what === 'start') return [say(talk.playOn())];
    if (what === 'wait' || what === 'repeat') return null;
    return [p.ai ? { ai: true } : say(talk.lookFirst())];
  }

  function doIt(what: Do): Doing[] {
    const live = l.live ? inGame(what) : null;
    if (live) return live;
    const out = !hiddenIn(l);
    const has = (x: PageButton): boolean => out && !!p.can[x];
    switch (what) {
      case 'start': return l.stage === 'hello' ? [{ act: { type: 'start' } }] : [say(talk.smallTalk('ok'), true)];
      // a wrong try on the board: the question is back at once, else the next thing happens by itself while he thinks
      case 'wait': return [...(l.stage === 'find' ? clear : []), say(talk.wait())];
      case 'repeat': return [say(questionExplained(l, w) || p.last || talk.smallTalk('hello'))];
      case 'hint':
        if (open === 'mind') return [say(talk.noHint('mind'))];
        if (open === 'plan' || open === 'fear') return [say(talk.noHint('show'))];
        if (open === 'test') return [say(talk.noHint('test'))];
        if (!open) return p.ai ? [{ ai: true }] : [say(talk.noneThere('hint'))];
        return l.runs[l.i].hint || !hintSquare(m!) ? notNow() : [...clear, { act: { type: 'hint' } }];
      case 'show':
        if (l.stage === 'hello') return [{ act: { type: 'start' } }];
        if (open === 'mind') return [{ act: { type: 'on', show: true } }, { showMe: true }];
        if (open === 'plan' || open === 'fear') return [{ act: { type: 'notSure', said: true } }];
        if (open === 'test') return [say(talk.takeAGuess())];
        if (open) return [...clear, { showMe: true }];
        return has('better') ? [{ page: 'better' }] : [{ page: 'gold' }];
      case 'next':
        if (l.stage === 'hello') return [{ act: { type: 'start' } }];
        if (l.stage === 'end') return [say(talk.noneThere('end'))];
        if (open === 'mind') return [{ act: { type: 'on' } }];
        if (open === 'plan' || open === 'fear') return [{ act: { type: 'notSure', said: true } }];
        if (open === 'test') return [say(talk.takeAGuess())];
        if (l.stage === 'find') return l.demo ? clear : [{ showMe: true }];
        return [{ page: 'gold' }];
      case 'skip':
        if (l.stage === 'hello') return [{ act: { type: 'start' } }];
        if (l.stage === 'end') return [say(talk.noneThere('end'))];
        return [{ act: { type: 'skip' } }];
      case 'test': return !out ? [say(talk.later(), true)] : has('test') ? [{ page: 'test' }] : [say(talk.noneThere('test'))];
      case 'more': return !out ? [say(talk.later(), true)] : has('more') ? [{ page: 'more' }] : [say(talk.noneThere('more'))];
      case 'better': return !out ? notNow() : has('better') ? [{ page: 'better' }] : p.ai ? [{ ai: true }] : [say(talk.tooHard(p.silent))];
      case 'tell': return !out ? notNow() : has('tell') ? [{ page: 'tell' }] : p.ai ? [{ ai: true }] : [say(talk.tooHard(p.silent))];
      case 'takeBack': case 'keep': case 'resign': return [lost];
      case 'practise': return !out ? [say(talk.later(), ...(open ? [true as const] : []))] : has('practise') ? [{ page: 'practise' }] : p.ai ? [{ ai: true }] : [say(talk.later())];
    }
  }

  function asked(q: Extract<Heard, { kind: 'ask' }>): Doing[] {
    // in a game he hears the better move when he asks twice, whatever the question on the board is
    if (l.live && q.about === 'better') return doIt('better');
    if (tooEarly(q, l)) return notNow();
    if (q.about === 'better') return doIt('better');
    // every move of a game is looked at once it stands on the board, and it can be taken back
    if (free && q.about === 'try' && q.uci) return playMove([q.uci]);
    if (q.about === 'try' && q.uci && q.fen) return [{ look: { fen: q.fen, uci: q.uci, ...(q.lead ? { lead: q.lead } : {}) } }];
    const known = replyTo(q, l, w, p.facts, p.fen);
    if (known) return [say(known, ...(open ? [true as const] : []))];
    if (p.ai) return [{ ai: true }];
    // the reason stands on the page, and there is more of it
    if (q.about === 'why' && p.can.tell) return [{ page: 'tell' }];
    return l.stage === 'hello' && l.moments.length ? [{ act: { type: 'start' } }] : [say(talk.tooHard(p.silent), ...(open ? [true as const] : []))];
  }

  const onBoard = l.stage === 'show' || l.stage === 'find';
  if (!sure) {
    // a question of his is no answer: a reply that misses it costs nothing
    if (heard.kind === 'ask' && heard.about !== 'other' && heard.about !== 'why' && !tooEarly(heard, l)) {
      const known = replyTo(heard, l, w, p.facts, p.fen);
      if (known && !p.ai) return asked(heard);
    }
    if (p.ai) return [{ ai: true }];
    if (heard.kind === 'mind' && l.stage === 'mind') return [maybe(talk.mean(), { minds: [heard.mind] })];
    if (heard.kind === 'move' && onBoard) return [maybe(talk.mean(), { moves: [heard.uci] })];
    if (heard.kind === 'which' && onBoard) return named(heard.moves);
    if (free && (heard.kind === 'move' || heard.kind === 'which')) return playMove(heard.kind === 'move' ? [heard.uci] : heard.moves);
    if (heard.kind === 'impossible' && (onBoard || free)) return [say(heard.what ? talk.noSuch(heard.what) : talk.cantPlay(heard.why))];
    if (heard.kind === 'guess' && open === 'test') return [say(talk.takeAGuess())];
    if (heard.kind === 'ask') return asked(heard);
    if ((heard.kind === 'unsure' || heard.kind === 'do') && l.stage === 'find') return notNow();
    return [lost];
  }

  function named(moves: string[]): Doing[] {
    if (moves.length === 1) return [maybe(talk.mean(), { moves })];
    // "something with my f pawn", and it is another piece: then it does not matter where that one goes
    const from = [...new Set(moves.map((u) => u.slice(0, 2)))], answer = m && l.stage === 'find' ? answerOf(m) : null;
    const p1 = answer && from.length === 1 && from[0] !== answer.slice(0, 2) ? load(askBoard(m!))?.get(from[0] as Square) : undefined;
    if (p1) return [say(talk.piece(NAME[p1.type], 'no', from[0]))];
    return moves.length <= 4 ? [maybe(talk.which(), { moves })] : [say(talk.whichPiece())];
  }

  switch (heard.kind) {
    case 'mind': {
      if (l.stage !== 'mind') return [p.ai ? { ai: true } : lost];
      // he said yes to "Do you mean this?": what he had said before is his answer
      const own = l.maybe?.minds ? l.maybe.words : words;
      const answer: Doing = { act: { type: 'mind', mind: heard.mind, words: own, said: true, ...(heard.uci ? { ahead: heard.uci } : {}), ...(heard.reply ? { missed: heard.reply } : {}), ...(heard.then === 'show' ? { show: true } : {}) } };
      return [answer, ...(heard.then === 'show' ? [{ showMe: true as const }] : heard.then ? [{ act: { type: heard.then } } as const] : [])];
    }
    case 'move':
      if (free) return playMove([heard.uci]);
      return onBoard ? [...clear, { answer: heard.uci }] : [p.ai ? { ai: true } : lost];
    case 'which': return free ? playMove(heard.moves) : onBoard ? named(heard.moves) : [lost];
    case 'piece': {
      if (!onBoard || !m) return [p.ai ? { ai: true } : lost];
      const is = l.stage === 'find' ? pieceIn(m, heard.piece) : 'open';
      const text = talk.piece(NAME[heard.piece], is);
      return [is === 'no' ? say(text) : maybe(text, { piece: heard.piece })];
    }
    case 'impossible': return [say(heard.what ? talk.noSuch(heard.what) : talk.cantPlay(heard.why))];
    case 'guess': return open === 'test' ? [{ act: { type: 'guess', yes: heard.yes, said: true } }] : [lost];
    case 'unsure':
      if (open === 'mind') return [{ act: { type: 'mind', mind: 'forgot', words, said: true } }];
      if (open === 'plan' || open === 'fear') return [{ act: { type: 'notSure', said: true } }];
      if (open === 'test') return [say(talk.takeAGuess())];
      // "no idea what to do": the three questions
      if (free) return [p.ai ? { ai: true } : say(talk.lookFirst())];
      if (l.stage === 'find') return l.runs[l.i].hint || !hintSquare(m!) ? [...clear, { showMe: true }] : doIt('hint');
      return p.ai && l.stage !== 'show' ? [{ ai: true }] : [say(talk.smallTalk('ok'))];
    case 'do': return doIt(heard.what);
    case 'style': return [{ style: heard.style }, ...(heard.rest ? [{ again: heard.rest }] : [])];
    case 'notThat':
      if (!l.was) return heard.rest ? [{ again: heard.rest }] : open ? [say('', true)] : [p.ai ? { ai: true } : lost];
      return heard.rest ? [{ act: { type: 'notThat', more: true } }, { again: heard.rest }] : [{ act: { type: 'notThat' } }];
    case 'social': return [say(talk.smallTalk(heard.what), ...(open && heard.what !== 'bye' ? [true as const] : []))];
    case 'ask': return asked(heard);
    case 'lost': return [p.ai && words.trim().split(/\s+/).length > 2 ? { ai: true } : lost];
  }
}

/** A step of the coach's AI, in the same words as what the rules hear: one place does what it says. */
export function heardOf(s: LessonStep, l: Lesson): Heard {
  switch (s.do) {
    case 'answer':
      if (l.stage === 'mind') return s.mind ? { kind: 'mind', mind: s.mind, ...(s.uci ? { uci: s.uci } : {}), ...(s.reply ? { reply: s.reply } : {}) } : { kind: 'lost' };
      if (s.yes !== undefined) return { kind: 'guess', yes: s.yes };
      return s.uci ? { kind: 'move', uci: s.uci } : s.mind === 'forgot' ? { kind: 'unsure' } : { kind: 'lost' };
    case 'which': return { kind: 'which', moves: s.moves };
    case 'style': return { kind: 'style', style: s.style };
    case 'back': return { kind: 'notThat', rest: '' };
    default: return { kind: 'do', what: s.do };
  }
}
