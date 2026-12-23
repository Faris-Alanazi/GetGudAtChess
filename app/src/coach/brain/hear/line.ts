// More than one move in what he says: "what if I answer a4 with a6", "if he takes, can I take back?", "after Nd4 exd4". They are
// read one after the other, each on the board the one before it leaves. So a move that comes second is never looked up on a
// board where the first one has not been played yet.
import { load, playUci } from '../../../core/board';
import { after, type PlayedMove } from '../../../why/why';
import { writeMove } from '../judge';
import type { LessonMoment } from '../moments';
import { readMove, type MoveBoard } from './moves';
import { clausesOf } from './words';

/** Moves that come first, and the position they begin in. */
export interface Lead { fen: string; moves: string[] }
/** whole: every move he named was read, and it is plain whose move each one is. */
export interface ToldLine extends Lead { whole: boolean }

type Who = 'me' | 'them' | null;
/** One stretch that may name a move, and who makes it when his words say so. */
interface Step { text: string; who: Who }

/** "Answer a4 with a6": theirs first, then his. */
const ANSWER = /^(.*?)\b(?:answer(?:s|ed|ing)?(?: to)?|meets?|met|meeting|repl(?:y|ies|ied|ying) to|respon(?:d|ds|ded|ding) to|react(?:s|ed|ing)? to|counter(?:s|ed|ing)?) (.+) (?:with|by) (.+)$/;
/** "Answer with a6", "answer that with a6": the move before it is the one they talk about. */
const ANSWERS_IT = /^(.*?)\b(?:answer|reply|respond|react)(?:s|ed|ing)?(?: to)?(?: (?:it|that|this|him|her|them|(?:his|her|their|the|that) move))? (?:with|by) (.+)$/;
/** "A6 after a4", "a6 if he plays a4": what is told last comes first. */
const BEFORE_IT = /^(.+) (?:as (?:an? |the |my )?(?:answer|reply|response) to|in (?:reply|response|answer) to|against|after|when|if|once) (.+)$/;
/** With one of these he tells a line, and does not only describe what stands there. */
const IF = /\b(what if|what about|how about|if|after|when|once|suppose|imagine|lets say)\b/;
/** What he said before this belongs to something else: "he attacks my knight what if I play Nd4". */
const BEGINS = /\b(what if|what about|how about|what happens (if|when|after)|suppose|imagine|lets say)\b/;
const OPENER = /^((so|and|but|or|ok|okay|wait|well|hmm|um|uh|oh|coach|then|now) )*(what if|what about|how about|what happens (if|when|after)|(is|was|would) (it|that) (be )?(ok|okay|good|bad|better|fine|possible) (if|when|after|to)|why not|suppose|imagine|lets say|if|after|when|once) /;
/** A new sentence begins with who does it. */
const SUBJECT = /\s+(?=(?:(?:and|then|can|cant|could|couldnt|should|shouldnt|would|may|do|does|will) )*(?:(?:i|ill|id|we|he|hell|hed|she|they|theyll)\s|(?:white|black) (?:plays?|takes?|goes|moves?|push(?:es)?|answers?|castles?)\b))/;
/** These give a reason or another choice, and nothing that comes next on the board. */
const ASIDE = /^(because|cause|cuz|since|although|though|so that|or|however)$/;
const WRITTEN = /^(?:[kqrnbḃ]?[a-h]?[1-8]?[x-]?[a-h][1-8](?:=?[qrbn])?[+#]*|[o0]-?[o0](?:-?[o0])?)$/, SQUARE = /^[a-h][1-8]$/;

const whoIn = (t: string): Who => {
  const x = /\b(i|ill|id|we|he|hell|hed|she|they|theyll)\b/.exec(t)?.[1];
  return !x ? null : /^(i|ill|id|we)$/.test(x) ? 'me' : 'them';
};
const by = (who: 'me' | 'them', text: string): Step => ({ text: whoIn(text) ? text : `${who === 'me' ? 'i play' : 'he plays'} ${text}`, who: whoIn(text) ?? who });

/** "Nd4 exd4": two moves written one after the other. "Knight g1 f3" is one. */
function written(t: string): string[] {
  const words = t.split(' ');
  const all = words.every((w) => WRITTEN.test(w));
  const out: string[][] = [[]];
  words.forEach((w, i) => {
    const before = words[i - 1] ?? '';
    if (i && WRITTEN.test(w) && WRITTEN.test(before) && (all || !SQUARE.test(w) || !SQUARE.test(before))) out.push([]);
    out.at(-1)!.push(w);
  });
  return out.map((x) => x.join(' '));
}

function stepsIn(t: string): Step[] {
  const a = ANSWER.exec(t);
  if (a) {
    const who = whoIn(a[1]) ?? 'me';
    return [by(who === 'me' ? 'them' : 'me', a[2]), by(who, a[3])];
  }
  const said = t.replace(OPENER, '');
  const b = BEFORE_IT.exec(said);
  if (b) return [...stepsIn(b[2]), ...stepsIn(b[1])];
  return said.split(SUBJECT).flatMap((x) => { const who = whoIn(x); return written(x).map((text) => ({ text, who })); });
}

/** The stretches that may name a move, in the order they are played. Only from where he begins to think ahead. */
function stepsOf(text: string): Step[] {
  const all = clausesOf(text).map((c) => ({ t: c.words.join(' '), lead: c.lead }));
  const k = all.findIndex((c) => IF.test(c.t) || ANSWER.test(c.t));
  if (k < 0) {
    // "can I play Nd4 and he takes it?"
    const asked = all.findIndex((c) => /\b((can|could|cant|couldnt|should|shouldnt|may|would) (i|we)|why (not|dont i|didnt i|cant i))\b/.test(c.t));
    return asked < 0 ? [] : upTo(all.slice(asked)).map((c) => ({ text: c.t, who: whoIn(c.t) }));
  }
  const [first, ...rest] = upTo(all.slice(k));
  return [first.t.slice(Math.max(0, first.t.search(BEGINS))), ...rest.map((c) => c.t)].flatMap(stepsIn);
}
function upTo<T extends { lead: string }>(cs: T[]): T[] {
  const end = cs.findIndex((c, i) => i > 0 && ASIDE.test(c.lead));
  return end < 0 ? cs : cs.slice(0, end);
}

const key = (fen: string): string => fen.split(' ', 2).join(' ');
/** What comes next in the lines that the lesson is about: "he takes" is the capture they are talking about. */
function expected(m: LessonMoment): Map<string, string> {
  const next = new Map<string, string>();
  for (const line of [[m.uci, ...m.refutation], m.best.line]) {
    for (let at: string | null = m.fenBefore, k = 0; at && k < line.length; k++) {
      // on his own board nothing is expected: there he names what he likes
      if (k > 0) next.set(key(at), line[k]);
      at = after(at, line[k]);
    }
  }
  return next;
}

/** The moves he names one after the other, on the first of these boards where they can be played. Null: he names no more than one. */
export function lineIn(text: string, boards: readonly MoveBoard[], m: LessonMoment): ToldLine | null {
  const steps = stepsOf(text);
  if (steps.length < 2) return null;
  const next = expected(m);
  let best: ToldLine | null = null;
  for (const b of boards) {
    const moves: string[] = [];
    let at = b, whole = true, who: Who = null;
    for (const s of steps) {
      const r = readMove(s.text, at);
      if (r.what !== 'move') continue;
      const { last } = at;
      const known = next.get(key(at.fen)), back = r.moves.filter((u) => u.slice(2, 4) === last);
      const uci = r.other ? undefined : r.moves.length === 1 ? r.moves[0] : known && r.moves.includes(known) ? known : back.length === 1 ? back[0] : undefined;
      const fen = uci && after(at.fen, uci);
      if (!uci || !fen) { whole = false; break; }
      // "I play Nd4, then Nf5": both may be his
      if (who === 'me' && !s.who) whole = false;
      moves.push(uci);
      who = s.who;
      at = { fen, me: b.me, last: uci.slice(2, 4) };
    }
    if (whole && moves.length > 1) return { fen: b.fen, moves, whole };
    if (!whole && moves.length > (best?.moves.length ?? 0)) best = { fen: b.fen, moves, whole };
  }
  return best;
}

/** He names an answer to a move: read on a board where that move has not been played, it would be about something else. */
export const isAnswer = (t: string): boolean => ANSWER.test(t) && !ANSWERS_IT.test(t);
/** "What if I answer that with a6": his answer alone, "I play a6". Null: he says it another way. */
export const answerToIt = (t: string): string | null => { const x = ANSWERS_IT.exec(t); return x ? by(whoIn(x[1]) ?? 'me', x[2]).text : null; };

/** Does he tell another move of theirs before this one, that has not been played on this board? */
export function comesLater(text: string, uci: string, b: MoveBoard): boolean {
  const read = stepsOf(text).map((s) => readMove(s.text, b));
  const k = read.findIndex((r) => r.what === 'move' && !r.other && r.moves.length === 1 && r.moves[0] === uci);
  return read.slice(0, Math.max(0, k)).some((r) => r.what === 'move' && r.other);
}

/** The last of these moves, and the position it was played in. */
export function lastOf({ fen, moves }: Lead): PlayedMove | undefined {
  let at = fen;
  for (const uci of moves.slice(0, -1)) at = after(at, uci) ?? at;
  const uci = moves.at(-1);
  return uci ? { fen: at, uci } : undefined;
}

/** The answer to a what-if with the moves before it: "After a4 and ...a6 they play …", "After a4, ...a6 is the best move here." */
export function led(say: string, { fen, moves }: Lead): string {
  const names: string[] = [];
  const c = load(fen);
  for (const uci of moves) { if (!c) break; names.push(writeMove(c.fen(), uci)); playUci(c, uci); }
  if (!names.length) return say;
  const more = /^After (.*)$/s.exec(say);
  if (more) return `After ${names.join(', ')} and ${more[1]}`;
  return `After ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}, ${say}`;
}
