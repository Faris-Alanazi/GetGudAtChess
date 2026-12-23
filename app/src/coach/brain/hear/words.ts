// What he says, made plain for reading: small letters, no signs, short forms closed up ("didn't" is "didnt"), and the words
// speech-to-text makes of squares and pieces put right ("e five", "night to f three"). Pure text, nothing of chess rules.

/** One stretch of what he said, up to the next sign or joining word. `lead`: the word it was joined with ("but", "then"). */
export interface Clause { words: string[]; lead: string }

const DIGIT: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8' };
/** What a letter or a number can sound like. Only tried when nothing else makes sense, and only where a square is expected. */
const LETTER: Record<string, string> = { be: 'b', bee: 'b', see: 'c', sea: 'c', dee: 'd', he: 'e', ef: 'f', eff: 'f', have: 'f', gee: 'g', jee: 'g', age: 'h', aitch: 'h', ay: 'a', hey: 'a' };
const SOUND: Record<string, string> = { ...DIGIT, won: '1', to: '2', too: '2', tree: '3', free: '3', for: '4', fore: '4', sex: '6', ate: '8' };
/** After one of these a square may follow. */
const BEFORE_SQUARE = /^(to|on|at|from|takes?|taking|captures?|x|pawn|knight|bishop|rook|queen|king|and|plays?|goes)$/;
/** What speech-to-text (or a fast hand) makes of the pieces. */
const HEARD: Record<string, string> = {
  pond: 'pawn', ponds: 'pawns', porn: 'pawn', porns: 'pawns', pon: 'pawn', pont: 'pawn', pound: 'pawn', prawn: 'pawn', prawns: 'pawns', palm: 'pawn', paun: 'pawn', pwn: 'pawn', pans: 'pawns', soldier: 'pawn', soldiers: 'pawns',
  night: 'knight', nights: 'knights', nite: 'knight', knite: 'knight', kn: 'knight', horse: 'knight', horses: 'knights', horsey: 'knight', kight: 'knight', knigt: 'knight', nigth: 'knight',
  elephant: 'bishop', bishup: 'bishop', bishp: 'bishop', bish: 'bishop', tower: 'rook', towers: 'rooks', rock: 'rook', rocks: 'rooks', rocky: 'rook', roock: 'rook', brook: 'rook',
  quen: 'queen', queeen: 'queen', kween: 'queen', minister: 'queen', peace: 'piece', peaces: 'pieces', peice: 'piece', checkmade: 'checkmate', scholars: 'mate',
};

/** Several words that mean one thing. Longest first. */
const JOINED: [RegExp, string][] = [
  [/\bking'?s? ?-?side\b/g, 'kingside'], [/\bqueen'?s? ?-?side\b/g, 'queenside'], [/\bcheck ?-?mat(e|es|ed|ing)\b/g, 'checkmat$1'], [/\b(check|chuck) (made|maid|make|meat|made)\b/g, 'checkmate'],
  [/\b(en|on) ?-?passant\b/g, 'enpassant'], [/\ben ?-?prise\b/g, 'hanging'], [/\bback ?-?rank\b/g, 'backrank'],
  [/\b(goes?|going|went) after\b/g, 'attacks'], [/\bpick(s|ed|ing)? (up|off)\b/g, 'takes'], [/\bsnaps? off\b/g, 'takes'],
  [/\bdouble ?-?attack(s|ed|ing)?\b/g, 'forks'], [/\bput(s|ting)? (some |more |a lot of )?pressure on\b/g, 'attacks'],
  // "I give up" and "I give up this game" lose no piece
  [/\b(gave|give|gives|giving) ((it |them )?away|(it |them )up|up(?= ((a|an|my|his|her|their|the|this|that|one|two|three|some|all|free|good|whole|center|central) )*(material|pawns?|ponds?|pieces?|knights?|nights?|horses?|bishops?|rooks?|rocks?|towers?|queens?|exchange|tempo|cent(er|re)|square|[a-h][1-8])\b))\b(?! (from|in|on)\b)/g, 'loses'], [/\b(looks|aims|aiming|points|pointing|stares) (at|on)\b/g, 'attacks'],
  // "no idea, mate" is no checkmate
  [/\b(idea|clue|thanks|sorry|hey|okay|ok|sure|right|know|dunno|cheers|yes|no|nope|yeah) mate(?=\s*$)/g, '$1'],
];

/** Where something stands, or goes, told by its neighbour: "next to the bishop", "in front of my rook". That piece is only the place. */
const BESIDE = /\b(?:right |just |directly |close )?(?:next to|beside|besides|near|close to|in ?front of|behind) (?:my |the |his |her |their |your |that |this )?(pawn|pond|knight|night|horse|bishop|rook|rock|tower|queen|king)\b/g;

/** Small letters, straight quotes; the signs stay for the moment. A big B in a written move is the bishop, never the b-pawn (it stays marked). */
const low = (s: string): string => s.replace(/(^|[\s(.,;:"'])B(?=(x|[a-h1-8]x?)?[a-h][1-8]\b)/g, '$1ḃ').toLowerCase().replace(/\bquestion ?mark\b/g, '?').replace(/[’‘´`]/g, '\'').replace(/[“”]/g, '"').replace(/…/g, '...').replace(/×/g, 'x');

/** The words of a stretch: short forms closed up, squares in one piece. */
function wordsOf(s: string): string[] {
  let t = ` ${s} `;
  for (const [from, to] of JOINED) t = t.replace(from, to);
  t = t.replace(/\b(is|are|was|were|do|does|did|has|have|had|ca|wo|would|could|should|must)n'?t\b/g, '$1nt').replace(/\bcannot\b/g, 'cant').replace(/\bcan not\b/g, 'cant')
    .replace(/\b(did|do|does|could|would|was|were|is|are|had|have|has) not\b/g, '$1nt')
    .replace(/(\w)'(\w)/g, '$1$2').replace(/[^\p{L}\p{N}\s=+#-]+/gu, ' ');
  // "e 4", "e-4", "e four": one square. "a four move plan" is none, so "a" needs a sign that a square comes
  t = t.replace(/(?<![\w-])([a-h])[\s-]+([1-8])(?![\w])/g, '$1$2');
  t = t.replace(/\b(pawn|pond|porn|prawn) (that is |which is |right )?(in ?front|before) of (my|the|his|her) (queen|king)\b/g, '$5spawn').replace(BESIDE, (_m, piece: string) => `beside${HEARD[piece] ?? piece}`);
  const raw = t.split(/[\s]+/).filter(Boolean).map((w, i, all) => (w === 'night' && /^(last|that|this|tonight|all|good|late)$/.test(all[i - 1] ?? '') && all[i - 1] !== 'that' && all[i - 1] !== 'this' ? w : HEARD[w] ?? w));
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i], n = raw[i + 1];
    if (/^[a-h]$/.test(w) && n && DIGIT[n] && (w !== 'a' || BEFORE_SQUARE.test(out.at(-1) ?? ''))) { out.push(w + DIGIT[n]); i++; continue; }
    out.push(w);
  }
  return out;
}

/** A second try at squares, by their sound: "takes see six", "to be four". Null when there is nothing to put right. */
export function bySound(words: readonly string[]): string[] | null {
  const out: string[] = [];
  let hit = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i], n = words[i + 1];
    const after = out.at(-1) ?? '';
    // "queen text f7", "nine takes f7"
    if (/^(text|texts|tex|tax|tags|tex-|takes-|tex)$/.test(w) && /^(pawn|knight|bishop|rook|queen|king|he|she|it|they|i)$/.test(after)) { out.push('takes'); hit = true; continue; }
    if (/^(nine|knife|9)$/.test(w) && n && /^(takes?|to|text|goes|on|from|[a-h][1-8])$/.test(n)) { out.push('knight'); hit = true; continue; }
    const letter = /^[a-h]$/.test(w) ? w : LETTER[w];
    const digit = n && (/^[1-8]$/.test(n) ? n : SOUND[n]);
    if (w === 'before' && /^(pawn|knight|bishop|rook|queen|king|to|on)$/.test(after)) { out.push('b4'); hit = true; continue; }
    if (letter && digit && (/^[b-h]$/.test(w) || BEFORE_SQUARE.test(out.at(-1) ?? ''))) { out.push(letter + digit); hit = true; i++; } else out.push(w);
  }
  return hit ? out : null;
}

/** Words that join two stretches. "and" does not: "the king and the rook". Whole words only: "thought" is not "though", "some" not "so". */
const JOIN = /\b((?:and then|but then|after that|and after|then|but|because|cause|cuz|since|although|though|however|so that|so)\b|and (?=i\b|he\b|she\b|they\b|it\b|we\b)|or (?=(?:it'?s |maybe |is it |the |his |my |with )*(?:pawn|pond|knight|night|bishop|rook|rock|queen|king|horse|castl\w+|he|she|i)\b))/g;

/** What he said, in stretches, in order. */
export function clausesOf(text: string): Clause[] {
  const out: Clause[] = [];
  for (const part of low(text).split(/[,;:!?\n()"]+|\.(?=\s|$)|\.{2,}|\s[-–—]+\s/)) {
    let lead = '', from = 0;
    JOIN.lastIndex = 0;
    const add = (to: number) => { const words = wordsOf(part.slice(from, to)); if (words.length) out.push({ words, lead }); };
    for (let m = JOIN.exec(part); m; m = JOIN.exec(part)) { add(m.index); lead = m[1].trim(); from = m.index + m[0].length; }
    add(part.length);
  }
  return out;
}

/** All of it as plain words with one space between them: for looking up whole sayings. */
export const plain = (text: string): string => wordsOf(low(text).replace(/[,;:!?\n()".]+/g, ' ')).join(' ');

const QUESTION = /^(so |and |but |or |ok |okay |wait |well |hmm |um |uh |then |sorry |coach |hey )*(why|whats|hows|whos|whose|wheres|which|who (is|was|did|does|has|had|wins?|won)|(what|how|where|when) (am|is|are|was|were|do|does|did|if|about|would|should|could|can|will|else|happens|happened|now|next|move|piece|many|much|long|often|strong|good|bad|come|on earth|the (hell|heck))|(can|cant|could|couldnt|should|shouldnt|would|wouldnt|is|isnt|are|arent|do|does|doesnt|did|am|was|wasnt|were|will|wont|didnt|dont) (i|you|he|she|it|they|we|this|that|the|there|my|his|her|a|an|black|white|bishop|queen|knight|rook|pawn|king|[a-h][1-8]))\b/;
/** It begins like a question: "why…", "can he…", "is it…". Not "what I didn't see is…". */
export const opensAsking = (words: string): boolean => QUESTION.test(words) || /^(so |and |but |well |hmm )*(why|what|how|who|where|when|huh)$/.test(words);
/** He asks something: a question mark at the end, or it begins like a question. */
export const asks = (text: string): boolean => /\?\s*$/.test(low(text).trim()) || opensAsking(plain(text));
