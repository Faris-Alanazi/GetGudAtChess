// A move in his own words, found on the board he looks at: "queen takes f2", "he takes my knight with the pawn", "Nxe5", "checkmate
// on h7", "castle". Only moves that can be played there count, so a wrong word never becomes a wrong move: either exactly the
// moves that fit are named, or none. What he says is taken apart into what moves, from where, where to, what it takes and what
// it does; the rules of chess do the rest.
import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import type { Color } from '../../../contracts/types';
import { load } from '../../../core/board';
import { bySound, clausesOf, type Clause } from './words';

export interface MoveBoard {
  /** The position he looks at, with the side to move that he names a move for. */
  fen: string;
  me: Color;
  /** Where the last move on this board went: "he takes it", "I take back". */
  last?: string;
  /** "He attacks my queen" stands for taking it (a threat, a plan); else for a move that attacks it. */
  threats?: boolean;
  /** He plays both sides here ("now be your opponent"): "I take" may be their move. */
  bothSides?: boolean;
}

export interface Reading {
  /** The moves that fit (uci; a pawn on the last row becomes a queen unless he says otherwise), at most a handful that matter. */
  moves: string[];
  /** move: he named one, even when none fits. piece: only what moves. idea: he spoke of a move without naming it. */
  what: 'move' | 'piece' | 'idea' | 'none';
  piece?: PieceSymbol;
  /** Whose move he spoke of, when his words say it and it is not the side to move here. */
  other?: true;
  /** He spoke of an attack, and only taking the piece fits. */
  loose?: true;
}

const PIECE: Record<string, PieceSymbol> = {
  pawn: 'p', pawns: 'p', knight: 'n', knights: 'n', bishop: 'b', bishops: 'b', rook: 'r', rooks: 'r', queen: 'q', queens: 'q', king: 'k',
};
const ANY = /^(piece|pieces|something|material|stuff|figure|anything|everything)$/;
const MINE = /^(my|mine|our)$/, THEIRS = /^(his|her|hers|their|theirs|opponents|enemy|enemys)$/;
const SELF = /^(i|im|ill|id|ive|we|me)$/, THEM = /^(he|hes|hell|hed|she|shes|they|theyre|theyll|theyd|him|them|opponent|guy|bot|computer|enemy|someone|somebody|anyone|anybody)$/;
const TAKE = /^(takes?|taking|took|captures?|captured|capturing|eats?|ate|eating|grabs?|grabbed|grabbing|kills?|killed|killing|snatch(es)?|steals?|stole|stealing|recaptures?|recaptured|recapturing|retakes?|gobbles?|x|removes?)$/;
const TAKEN = /^(taken|captured|eaten|grabbed|killed|stolen|recaptured|lost|won)$/;
const BE = /^(is|was|are|were|be|been|being|gets?|got|getting)$/;
const WIN = /^(wins?|winning|won|gets?|gain(s|ing)?)$/;
const LOSE = /^(loses?|losing|lost|drops?|dropped|hangs?|hanging|hung|undefended|unprotected|unguarded|loose|free)$/;
const HIT = /^(attack(s|ed|ing)?|threaten(s|ed|ing)?|threats?|hits?|hitting|chas(e|es|ing)|bothers?|harass(es)?|targets?|targeting|pressur(e|es|ing))$/;
const TRADE = /^(trad(e|es|ed|ing)|exchang(e|es|ed|ing)|swap(s|ped|ping)?)$/;
/** "I think the knight takes": who thinks is not who moves. */
const THINK = /^(think|thinks|thinking|thought|guess|guessed|believe|know|knew|say|said|mean|meant|bet|suppose|hope|hoped|see|saw|feel|felt|assume|imagine|expect|expected|fear|feared|remember|noticed?|realized?)$/;
const VAGUE = /^(pin(s|ned|ning)?|skewer(s|ed|ing)?|trap(s|ped|ping)?|block(s|ed|ing)?|defend(s|ed|ing)?|protect(s|ed|ing)?|guard(s|ed|ing)?|cover(s|ed|ing)?|sac(s|rifices?|rificed|rificing)?|open(s|ing)?|clos(e|es|ing)|control(s|ling)?|stop(s|ped|ping)?|retreat(s|ed|ing)?|escap(e|es|ed|ing)|develop(s|ed|ing)?|invad(e|es|ing))$/;
const FILE_OF = /^([a-h])-?(pawn|rook|knight|file)?$/;
const SAN = /^([kqrnbḃ])?([a-h])?([1-8])?([x-])?([a-h][1-8])(?:=?([qrbn]))?[+#]*$/;
const COORDS = /^([a-h][1-8])[x-]?([a-h][1-8])([qrbn])?$/;

interface Named {
  by?: Color;
  piece?: PieceSymbol;
  from?: string;
  file?: string;
  rank?: string;
  to?: string;
  takes?: true;
  victim?: PieceSymbol;
  /** "takes it", "takes back". */
  onLast?: true;
  check?: true;
  mate?: true;
  castle?: true | 'k' | 'q';
  promo?: PieceSymbol;
  push?: true;
  hits?: PieceSymbol[];
  fork?: true;
  /** Only a square, the way a pawn move is written. */
  bare?: true;
  /** Next to a king. */
  beside?: true;
  /** "Two steps", "one step". */
  steps?: 1 | 2;
  /** Said of her: the queen, when nothing else fits better. */
  she?: true;
  /** A second square, when he names two: "h5 or f3", "e5 and f7". */
  also?: string[];
  /** A lowercase "bxc6": the b pawn, or the bishop when no pawn can. */
  bPawn?: true;
  vague?: true;
}

const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const colorOf = (t: 'w' | 'b'): Color => (t === 'w' ? 'white' : 'black');

/** What the words of one stretch name. `c`: the board, because a square means "from" when his piece stands on it. */
function namedIn(words: readonly string[], b: MoveBoard, c: Chess): Named {
  const n: Named = {};
  const turn = colorOf(c.turn());
  let owner: Color | undefined, subject: Color | undefined;
  let subjectAt = -1, moverAt = -1;
  let prep: 'to' | 'on' | 'from' | 'with' | null = null;
  let verb: 'take' | 'hit' | 'lose' | null = null;
  let last: 'mover' | 'victim' | null = null;
  let mover: Color | undefined;
  const standsOn = (sq: string, p?: PieceSymbol): 'mine' | 'theirs' | null => {
    const at = c.get(sq as Square);
    if (!at || (p && at.type !== p)) return null;
    return colorOf(at.color) === turn ? 'mine' : 'theirs';
  };
  let held = false;
  const setVictim = (p: PieceSymbol, whose?: Color) => { n.takes = true; n.victim = p; last = 'victim'; if (whose) n.by = other(whose); else if (subject && verb !== 'lose') n.by ??= subject; };

  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = words[i + 1] ?? '', before = words[i - 1] ?? '';
    const p = PIECE[w];

    if (/^[o0]-?[o0]$/.test(w)) { n.castle = 'k'; continue; }
    if (/^[o0]-?[o0]-?[o0]$/.test(w)) { n.castle = 'q'; continue; }
    if (/^castl(e|es|ed|ing)$/.test(w)) {
      const side = [next, words[i + 2]].find((x) => /^(kingside|short|queenside|long)$/.test(x ?? ''));
      if (w !== 'castle' || side || !(MINE.test(before) || THEIRS.test(before) || /^(the|a|your|with)$/.test(before))) {
        n.castle = side ? (/^(queenside|long)$/.test(side) ? 'q' : 'k') : n.castle ?? true;
        n.by ??= subject;
        continue;
      }
    }
    const piece = p ?? (w === 'castle' ? 'r' as const : undefined);

    if (MINE.test(w)) { owner = b.me; continue; }
    if (THEIRS.test(w)) { owner = other(b.me); continue; }
    if (/^(white|whites|black|blacks)$/.test(w)) { const col: Color = w.startsWith('w') ? 'white' : 'black'; if (PIECE[next]) owner = col; else { subject = col; subjectAt = i; } continue; }
    if (w === 'opponents' || w === 'enemy') { owner = other(b.me); continue; }
    if (SELF.test(w)) { if (w !== 'me') { subject = b.me; subjectAt = i; } continue; }
    if (THEM.test(w) && !(verb && /^(him|them)$/.test(w))) { subject = other(b.me); subjectAt = i; if (w === 'she' || w === 'shes') n.she = true; continue; }
    if (THINK.test(w)) { subject = undefined; continue; }

    // ----- squares, and moves the way they are written -----
    const coords = COORDS.exec(w);
    if (coords) { n.from = coords[1]; n.to = coords[2]; if (coords[3]) n.promo = coords[3] as PieceSymbol; continue; }
    const san = SAN.exec(w);
    if (san) {
      const [, sp, file, rank, x, to, promo] = san;
      if (!sp && !file && !rank) {
        // a square: where it comes from, where it goes, or what is taken
        const nextTakes = TAKE.test(next) || next === 'to' || SAN.test(next);
        const nextPiece = PIECE[next];
        if (nextPiece) {
          // "the f7 pawn": the square names the piece that follows
          if (standsOn(to, nextPiece) === 'mine' && verb === null) n.from = to; else n.to = to;
        } else if (prep === 'from') n.from = to;
        // "she attacks my knight and f2": what is attacked is not where it goes
        else if (verb === 'hit' && prep !== 'to') { n.vague = true; }
        else if (prep === 'to') { if (n.to && n.to !== to && /^(or|and)$/.test(words[i - 2] ?? '')) (n.also ??= []).push(n.to); n.to = to; }
        else if (last === 'mover' && !verb && prep === 'on') { if (standsOn(to, n.piece) === 'mine') n.from = to; else n.to = to; }
        else if (last === null && !verb && nextTakes && standsOn(to) === 'mine') n.from = to;
        else if (last === 'mover' && !verb && nextTakes && standsOn(to, n.piece) === 'mine') n.from = to;
        else if (last === 'victim' && n.to === undefined) n.to = to;
        else {
          if (n.to && !n.from && standsOn(n.to, n.piece) === 'mine') n.from = n.to;
          else if (n.to && n.to !== to && /^(or|and)$/.test(before)) (n.also ??= []).push(n.to);
          n.to = to;
          if (prep === null && last === null && !verb && !/^(on|at|in|to|square)$/.test(before)) n.bare = true;
        }
        if (promo) n.promo = promo as PieceSymbol;
        prep = null;
        continue;
      }
      if (sp === 'ḃ') n.piece = 'b';
      else if (sp === 'b' && !file && !rank) { n.piece = 'b'; n.bPawn = true; }
      else if (sp) n.piece = sp as PieceSymbol;
      else if (file) { n.piece = 'p'; n.file = file; }
      if (sp && file) n.file = file;
      if (sp && rank) n.rank = rank;
      if (x === 'x') n.takes = true;
      n.to = to;
      if (promo) n.promo = promo as PieceSymbol;
      last = 'mover';
      continue;
    }
    const files = /^([a-h])x([a-h])$/.exec(w);
    if (files) { n.piece = 'p'; n.file = files[1]; n.takes = true; continue; }
    const short = /^([kqrn])x([qrbnp])$/.exec(w);
    if (short) { n.piece = short[1] as PieceSymbol; setVictim(short[2] as PieceSymbol); continue; }
    const file = FILE_OF.exec(w);
    if (file && (file[2] || PIECE[next] || TAKE.test(next)) && (file[1] !== 'a' || file[2] || /^(the|my|his|her|their|that|with|and)$/.test(before))) {
      n.file = file[1];
      const fp = file[2] && PIECE[file[2]];
      if (fp) { n.piece = fp; last = 'mover'; }
      continue;
    }

    const front = /^(queen|king)spawn$/.exec(w);
    if (front) {
      const at = c.findPiece({ type: front[1] === 'queen' ? 'q' : 'k', color: c.turn() })[0];
      n.piece = 'p'; if (at) n.file = at[0]; last = 'mover';
      continue;
    }
    if (w === 'besideking') { n.beside = true; continue; }
    if (/^(steps|step|squares)$/.test(w) && /^(two|2|one|1)$/.test(before)) { n.steps = /^(two|2)$/.test(before) ? 2 : 1; continue; }

    // ----- pieces -----
    if (piece) {
      const whose = owner;
      owner = undefined;
      // "pawn to c3 kicks the knight away", "the queen takes f7 and my king": the move is told, what follows is about something else
      if (n.piece && (n.to || n.victim) && prep !== 'with' && (!verb || n.victim) && !(w === 'queens' || n.promo)) { if (TAKE.test(next)) return n; continue; }
      if (w === 'queens' && /^(pawn|it|and)$/.test(before)) { n.promo = 'q'; continue; }
      if (prep === 'with') { n.piece = piece; held = true; if (whose) n.by = whose; last = 'mover'; prep = null; continue; }
      // "with the queen and the bishop": the first one moves, the other one helps
      if (held && before !== 'my' && n.piece && !verb) continue;
      if (verb === 'hit' && !b.threats) { (n.hits ??= []).push(piece); if (whose) n.by = other(whose); else if (subject) n.by ??= subject; last = 'victim'; continue; }
      if (verb && !n.victim) { setVictim(piece, whose); continue; }
      if (verb === 'hit') continue;
      if (n.promo === 'q' && piece === 'q') continue;
      // "my knight, his queen takes it": the first one was what it is about
      if (n.piece && mover && whose && mover !== whose) { n.victim = n.piece; n.takes = true; n.from = undefined; }
      n.piece = piece;
      mover = whose;
      moverAt = i;
      if (whose) n.by = whose;
      last = 'mover';
      prep = null;
      continue;
    }
    if (ANY.test(w)) { if (verb) { n.takes = true; if (owner) n.by = other(owner); else n.by ??= subject; } owner = undefined; continue; }

    // ----- what is done -----
    // "after I took the pawn": that is what happened, not their move
    if (/^(took|captured|grabbed|ate|won|stole)$/.test(w) && subject === b.me && turn !== b.me && subjectAt > moverAt) return { vague: true };
    if (TAKE.test(w) && !(TAKEN.test(w) && BE.test(before))) {
      // "I was afraid he takes", "with the queen he takes": the nearest one before the word is who does it
      verb = 'take'; n.takes = true; prep = null;
      if (subject && subjectAt > moverAt) n.by = subject;
      if (/^re/.test(w) && w !== 'removes' && w !== 'remove') n.onLast = true;
      // she is the queen
      if (next === 'her' && !PIECE[words[i + 2] ?? ''] && c.board().flat().some((q) => q?.type === 'q' && q.color !== c.turn())) { n.victim = 'q'; last = 'victim'; }
      else if (/^(it|that|this|him|her|them|one|back)$/.test(next)) { n.onLast = true; }
      continue;
    }
    if (TAKEN.test(w) && BE.test(before) || (LOSE.test(w) && !PIECE[next] && !ANY.test(next) && n.piece && last === 'mover' && !MINE.test(next) && !THEIRS.test(next) && !/^(a|the|an)$/.test(next))) {
      // "my knight gets taken", "the knight hangs": what stood before is what is lost
      if (n.piece) { const whose = mover; n.victim = n.piece; n.piece = undefined; if (n.from) { n.to = n.from; n.from = undefined; } n.by = whose ? other(whose) : undefined; }
      else if (/^it$/.test(words[i - 2] ?? '')) n.onLast = true;
      n.takes = true; verb = 'take'; last = 'victim';
      continue;
    }
    if (LOSE.test(w)) {
      const who = owner ?? subject;
      verb = 'lose';
      if (who && /^(loses?|losing|lost|drops?|dropped|hung|hangs?)$/.test(w)) n.by = other(who);
      continue;
    }
    if (/^(promot(e|es|ed|ing|ion))$/.test(w) || (/^(becomes?|makes?|new|another|gets?)$/.test(w) && [next, words[i + 2]].includes('queen') && !owner && !MINE.test(next) && !THEIRS.test(next))) {
      n.promo = 'q'; n.piece ??= 'p';
      const to = words.slice(i + 1, i + 5).map((x) => PIECE[x]).find((x) => x && x !== 'p' && x !== 'k');
      if (to) n.promo = to;
      i += Math.max(0, words.slice(i + 1, i + 5).findIndex((x) => PIECE[x]) + 1);
      continue;
    }
    if (WIN.test(w)) {
      const soon = words.slice(i + 1, i + 4);
      const got = /^gets?$/.test(w);
      if (got ? soon.length && (MINE.test(soon[0]) || THEIRS.test(soon[0])) && !!PIECE[soon[1]] : soon.some((x) => PIECE[x] || ANY.test(x))) { verb = 'take'; n.by ??= subject; }
      continue;
    }
    if (HIT.test(w)) {
      if (/^(mate|checkmate|checkmates)$/.test(next)) continue;
      if (BE.test(before) && n.piece && last === 'mover' && /ed$/.test(w)) {
        // "my knight is attacked"
        const whose = mover;
        // "his knight is attacked by my queen": how it stands, not a move
        if (!b.threats && /^(is|are|was|were)$/.test(before)) { n.vague = true; n.piece = undefined; n.from = undefined; last = null; i = words.length; continue; }
        if (b.threats) { n.victim = n.piece; n.takes = true; } else n.hits = [n.piece];
        n.piece = undefined; n.from = undefined; n.by = whose ? other(whose) : undefined;
        verb = 'take'; last = 'victim';
        continue;
      }
      verb = 'hit';
      if (subject && subjectAt > moverAt) n.by = subject;
      if (b.threats && /^(it|that|him|her)$/.test(next)) { n.takes = true; n.onLast = true; }
      continue;
    }
    if (/^fork(s|ed|ing)?$/.test(w)) { n.fork = true; verb = 'hit'; n.by ??= subject; continue; }
    if (TRADE.test(w)) {
      const what = words.slice(i + 1, i + 5).map((x) => PIECE[x]).filter(Boolean);
      if (what.length) { n.piece = what[0]; setVictim(what[1] ?? what[0]); n.by = subject; return n; }
      n.vague = true;
      continue;
    }
    if (/^(mate|mates|mated|mating|checkmates?|checkmated|checkmating|backrank)$/.test(w)) { n.mate = true; n.by ??= subject; continue; }
    if (/^check(s|ed|ing)?$/.test(w)) {
      if (/^(that|this|it|if|for|the|whether|out|again)$/.test(next) || /^(let|me|double|lemme|always)$/.test(before)) continue;
      n.check = true; n.by ??= subject;
      if (/^(my|his|her|their)$/.test(next) && words[i + 2] === 'king') i += 2;
      continue;
    }
    if (/^(push(es|ed|ing)?|advanc(e|es|ed|ing))$/.test(w)) { n.push = true; continue; }
    if (/^(goes|going|go|moves?|moving|moved|plays?|playing|played|puts?|putting|jumps?|comes?|brings?|slides?)$/.test(w)) { if (subject && (last !== 'mover' || !mover)) n.by = subject; prep = null; continue; }
    if (VAGUE.test(w)) { n.vague = true; continue; }

    if (/^(to|into|onto)$/.test(w)) prep = 'to';
    else if (/^(on|at|in)$/.test(w)) prep = 'on';
    else if (w === 'from') prep = 'from';
    else if (/^(with|by|using|via)$/.test(w)) prep = 'with';
    else if (!/^(the|a|an|that|this|just|then|also|simply)$/.test(w)) prep = null;
  }
  return n;
}

/** Those that also have this, when there are any: a word that does not fit the rest is not held against him. */
const prefer = <T>(xs: T[], ok: (x: T) => boolean): T[] => { const y = xs.filter(ok); return y.length ? y : xs; };

/** The pieces of the other side that the piece attacks from where the move puts it. */
function hitsOf(c: Chess, m: Move): PieceSymbol[] {
  const then = load(m.after);
  if (!then) return [];
  const them = c.turn() === 'w' ? 'b' : 'w';
  return then.board().flat().flatMap((q) => (q && q.color === them && then.attackers(q.square, c.turn()).includes(m.to) ? [q.type] : []));
}

function fit(n: Named, b: MoveBoard, c: Chess): Move[] {
  let ms = c.moves({ verbose: true });
  if (n.castle) return ms.filter((m) => (n.castle !== 'q' && m.isKingsideCastle()) || (n.castle !== 'k' && m.isQueensideCastle()));
  ms = ms.filter((m) => !m.promotion || m.promotion === (n.promo ?? 'q'));
  if (n.she && !n.piece) ms = prefer(ms, (m) => m.piece === 'q');
  if (n.promo) ms = ms.filter((m) => m.promotion);
  const all = ms;
  if (n.piece) ms = ms.filter((m) => m.piece === n.piece);
  if (n.from) ms = ms.filter((m) => m.from === n.from);
  if (n.file) ms = ms.filter((m) => m.from[0] === n.file);
  if (n.rank) ms = ms.filter((m) => m.from[1] === n.rank);
  if (n.to) {
    ms = ms.filter((m) => m.to === n.to);
    // "b8 queen": the pawn that becomes one there
    if (!ms.length && n.piece && /[18]$/.test(n.to)) ms = c.moves({ verbose: true }).filter((m) => m.to === n.to && m.promotion === n.piece);
    if (n.bPawn) { const pawn = all.filter((m) => m.piece === 'p' && m.from[0] === 'b' && m.to === n.to); if (pawn.length && n.takes) return pawn; if (!ms.length) return pawn; }
    if (n.takes) ms = prefer(ms, (m) => !!m.captured);
    if (n.victim) ms = prefer(ms, (m) => m.captured === n.victim);
    if (n.bare) ms = prefer(ms, (m) => m.piece === 'p');
    if (n.mate) ms = prefer(ms, (m) => m.san.endsWith('#'));
    if (n.check) ms = prefer(ms, (m) => /[+#]$/.test(m.san));
    return ms;
  }
  if (n.takes || n.victim) ms = ms.filter((m) => m.captured);
  if (n.victim) ms = ms.filter((m) => m.captured === n.victim);
  else if (n.takes && b.last) ms = n.onLast ? prefer(ms, (m) => m.to === b.last) : ms;
  if (n.mate) ms = ms.filter((m) => m.san.endsWith('#'));
  else if (n.check) ms = ms.filter((m) => /[+#]$/.test(m.san));
  if (n.push || n.steps) ms = ms.filter((m) => m.piece === 'p' && !m.captured && (!n.steps || Math.abs(Number(m.to[1]) - Number(m.from[1])) === n.steps));
  if (n.beside) ms = prefer(ms, (m) => (['w', 'b'] as const).some((x) => { const k = c.findPiece({ type: 'k', color: x })[0]; return !!k && Math.max(Math.abs(k.charCodeAt(0) - m.to.charCodeAt(0)), Math.abs(Number(k[1]) - Number(m.to[1]))) === 1; }));
  if (n.hits?.length || n.fork) {
    ms = ms.filter((m) => {
      const hit = hitsOf(c, m);
      return (n.hits ?? []).every((p) => hit.includes(p)) && (!n.fork || hit.filter((p) => p !== 'p').length >= 2);
    });
  }
  return ms;
}

const namesMove = (n: Named): boolean => !!(n.to || n.takes || n.victim || n.check || n.mate || n.castle || n.promo || n.push || n.hits?.length || n.fork || n.steps || (n.file && n.piece === 'p'));
/** It only adds to what was said before: "with the pawn", "on d5", "check". */
const adds = (c: Clause, n: Named): boolean => c.lead !== 'then' && c.lead !== 'and then' && !/^(i|he|she|they|we)$/.test(c.words[0]) && !n.takes && !n.hits && !(n.piece && n.to);

const NOT = /^(not|never|no|without|nor|cant|dont|doesnt|didnt|wont|wouldnt|couldnt|isnt|arent|wasnt|werent|shouldnt|havent|hasnt|hadnt|nobody|nothing|none|neither)$/;
const FILLER = /\b(i (dont|didnt) know|i have no idea|no idea|im not sure|not sure|i (dont|cant) remember|if im not wrong|not only|no wonder)\b/g;
/** "Can't he take my queen?", "why not Nxe5": asked that way it is a move he means. */
const ASKED = /^((so|and|but|oh|wait|well|ok|okay|hmm|um|uh) )*(why (not|dont|didnt|cant|doesnt|wouldnt|couldnt)|(cant|dont|doesnt|didnt|wont|wouldnt|couldnt|isnt|arent|shouldnt|wasnt) (he|she|they|i|we|it|its|black|white|the|that|this|my|his|there))\b/;

/** Without words that say no to something else, and null when he says that a move is not one. */
function said(c: Clause): Clause | null {
  let t = c.words.join(' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (ASKED.test(t)) t = t.replace(ASKED, (m) => m.replace(/\b(why (not|dont|didnt|cant|doesnt|wouldnt|couldnt)|cant|dont|doesnt|didnt|wont|wouldnt|couldnt|isnt|arent|shouldnt|wasnt)\b/, ''));
  else t = t.replace(/^(no|nope|not really|nah) /, '');
  const words = t.split(/\s+/).filter(Boolean);
  return words.length && !words.some((w) => NOT.test(w)) ? { ...c, words } : null;
}

/** The move he names on this board. */
export function readMove(text: string, b: MoveBoard): Reading {
  const c = load(b.fen);
  if (!c) return { moves: [], what: 'none' };
  const turn = colorOf(c.turn());
  const clauses = clausesOf(text).map(said).filter((x): x is Clause => !!x);
  let best = null as { r: Reading; n: Named } | null;
  const rank = (r: Reading): number => (r.other ? 1 : r.what === 'move' ? (r.moves.length === 1 ? 6 : r.moves.length ? 5 : 4) : r.what === 'piece' ? 3 : r.what === 'idea' ? 2 : 0);
  const readingOf = (n: Named): Reading => {
    const piece = n.piece ? { piece: n.piece } : {};
    if (!namesMove(n)) return n.piece && !n.vague ? { moves: [], what: 'piece', ...piece } : n.vague ? { moves: [], what: 'idea', ...piece } : { moves: [], what: 'none' };
    if (n.by && n.by !== turn && !b.bothSides) return { moves: [], what: 'move', ...piece, other: true };
    let ms = [n.to, ...(n.also ?? [])].flatMap((to) => fit({ ...n, ...(to ? { to } : {}) }, b, c));
    // "he attacks my queen" when no move does it: he may well mean that it is taken
    const loose = !ms.length && n.hits?.length === 1 && !n.fork;
    if (loose) ms = fit({ ...n, hits: undefined, takes: true, victim: n.hits![0] }, b, c);
    if (!ms.length && (n.fork || n.hits)) return { moves: [], what: 'idea', ...piece };
    return { moves: ms.map((m) => m.from + m.to + (m.promotion ?? '')), what: 'move', ...piece, ...(loose ? { loose: true as const } : {}) };
  };
  const nextAdds = (cl: Clause): boolean => { const after = clauses[clauses.indexOf(cl) + 1]; return !!after && adds(after, namedIn(after.words, b, c)); };
  for (const cl of clauses) {
    for (const w of [cl.words, bySound(cl.words)]) {
      if (!w) continue;
      let n = namedIn(w, b, c);
      // "the bishop, he takes on f7": the piece came first
      if (best?.r.what === 'piece' && !n.piece && !n.castle && n.to && namesMove(n)) n = { ...n, piece: best.n.piece, ...(n.by || !best.n.by ? {} : { by: best.n.by }) };
      if (best && best.r.what !== 'none' && !best.r.other && best.r.moves.length !== 1 && adds(cl, n)) n = { ...n, ...Object.fromEntries(Object.entries(best.n).filter(([, v]) => v !== undefined)), ...(n.piece && best.n.takes && !best.n.piece ? { piece: n.piece } : {}) };
      const r = readingOf(n);
      if (!best || rank(r) > rank(best.r)) best = { r, n };
      if (r.what === 'move' && !r.other && r.moves.length === 1) return r;
    }
    // "he takes my knight, then I take back": the first one is the answer, what follows is not mixed into it
    if (best && best.r.what === 'move' && !best.r.other && best.r.moves.length > 1 && !nextAdds(cl)) return best.r;
  }
  return best?.r ?? { moves: [], what: 'none' };
}
