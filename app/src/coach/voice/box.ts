// What stands in the field while he talks: the words he has said, and the ones he is saying right now. A pause sends nothing. "Send"
// does, at the end of what he says or alone; "scratch that" takes the last bit away, "start over" all of it. Pure, for tests: a
// piece is what he said between two pauses, as the listening service wrote it down.

export interface Box {
  text: string;
  /** What he is saying at this moment: it can still change, so nothing is ever done because of it. */
  live: string;
  /** The last piece he said, as it was added. */
  last: string;
}
export const EMPTY: Box = { text: '', live: '', last: '' };

const join = (a: string, b: string): string => (a && b ? `${a.replace(/\s+$/, '')} ${b}` : a || b);
/** The field as he sees it. */
export const shown = (b: Box): string => join(b.text, b.live);
/** He typed: what stands there now is what counts. */
export const typed = (value: string): Box => ({ text: value, live: '', last: '' });
export const saying = (b: Box, live: string): Box => ({ ...b, live: tidy(live) });

// ---------- what a piece says ----------

/** Small words round an order: "okay, now send it please". Not "yes" and "no": those may be his answer. */
const SOFT = '(?:ok(?:ay)?|all ?right|now|please|and|so|then|just|well)';
const GAP = '[\\s.,;:!?\u2026-]+', END = '[\\s.,;:!?\u2026-]*$';
const IT = '(?:it|this|that|(?:the|my|this) message|message)';
/** What a service may write for a short "send". It counts only when he says nothing else, and something is there to be sent. */
const LIKE_SEND = '(?:send|sent|sends|sending|sand|cent|scent)';

const SEND_LAST = new RegExp(`(?:^|${GAP})(?:${SOFT}${GAP})*send(?: ${IT})?(?:${GAP}(?:now|please|thanks|thank you|coach))*${END}`, 'i');
const SEND_ALONE = new RegExp(`^(?:${SOFT}${GAP})*${LIKE_SEND}(?: ${IT})?(?:${GAP}(?:now|please))*${END}`, 'i');
const SEND_ASKED = new RegExp(`(?:^|[.!?\u2026]\\s+)(?:${SOFT}${GAP})*(?:(?:can|could|would|will) you|you can)(?: ${SOFT})* send ${IT}(?:${GAP}(?:now|please))*${END}`, 'i');
/** "Where should I send", "I'd send", "don't send it": then it is a word like any other. */
const NOT_AFTER = /(?:^|[^\p{L}])(?:to|i|you|we|they|he|she|it|who|that|which|can|could|should|would|will|shall|must|may|might|cannot|not|never|let|me|us|did|do|does|\p{L}+['\u2019](?:t|d|ll|ve|re|m|s))$/iu;

const DROP_LAST = new RegExp(`(?:^|${GAP})(?:${SOFT}${GAP})*(?:scratch|delete|erase|remove) (?:that|this|it|the last (?:bit|part|one|sentence))(?: please)?${END}`, 'i');
const DROP_ALL = new RegExp(`^(?:${SOFT}${GAP})*(?:start over|start again|clear (?:it|that|all|everything|the (?:text|field|box))|(?:scratch|delete|erase) (?:it all|all of (?:it|that)|all|everything))(?: please)?${END}`, 'i');

/** Sounds in brackets are not words, and squares are written small: "(music) Knight to F5" is "Knight to f5". */
export function tidy(piece: string): string {
  const t = piece.replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g, ' ').replace(/\b[A-H][1-8]\b/g, (s) => s.toLowerCase()).replace(/\s+/g, ' ').trim();
  return t.replace(/[^\p{L}\p{N}]+/gu, '').length >= 2 ? t : '';
}

/** What is left of a piece when "send" is taken off its end; null: it does not end with it. `some`: words stand in the field already. */
export function beforeSend(piece: string, some: boolean): string | null {
  if (SEND_ALONE.test(piece) && (some || /\bsend\b/i.test(piece))) return '';
  const asked = SEND_ASKED.exec(piece);
  if (asked) return piece.slice(0, asked.index + (/^[.!?\u2026]/.test(asked[0]) ? 1 : 0)).trim();
  const m = SEND_LAST.exec(piece);
  if (!m) return null;
  const rest = piece.slice(0, m.index);
  // "what should I, send": the order stands on its own only after a pause that was written down, or after a word that needs nothing
  if (NOT_AFTER.test(rest) && !/^[.!?\u2026;]/.test(m[0])) return null;
  return (rest + (/^[.!?\u2026]/.exec(m[0])?.[0] ?? '')).trim();
}

/** The last bit is taken back: the last piece, or, when he has typed since, the last sentence. */
function dropLast(b: Box): Box {
  const t = b.text.trimEnd();
  if (b.last && t.endsWith(b.last)) return typed(t.slice(0, -b.last.length).trimEnd());
  const at = [...t.slice(0, -1).matchAll(/[.!?\u2026]\s+/g)].at(-1);
  return typed(at ? t.slice(0, at.index + 1) : '');
}

/** He has said a piece. `send`: the message, when it is to go off now. */
export function heard(b: Box, piece: string): { box: Box; send: string | null } {
  const p = tidy(piece), some = !!b.text.trim(), stay = { box: { ...b, live: '' }, send: null };
  if (!p) return stay;
  if (some && DROP_ALL.test(p)) return { box: EMPTY, send: null };
  const drop = DROP_LAST.exec(p);
  // "I play the rook. No, scratch that.": what he has said in the same breath goes, else the piece before
  if (drop && (some || drop.index > 0)) return /[\p{L}\p{N}]/u.test(p.slice(0, drop.index)) ? stay : { box: dropLast(b), send: null };
  const rest = beforeSend(p, some);
  if (rest === null) return { box: { text: join(b.text, p), live: '', last: p }, send: null };
  // "Okay. Send.", and nothing else: then that is what he wants to say
  const text = join(b.text, rest || (some ? '' : /^(?:ok(?:ay)?|all ?right)\b/i.exec(p)?.[0] ?? '')).trim();
  return { box: EMPTY, send: text || null };
}

/** What he is saying now may be "send": then the piece is closed sooner. */
export const maySend = (live: string): boolean => beforeSend(tidy(live), true) !== null;
