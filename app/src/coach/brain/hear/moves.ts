// A move in his own words, found on the board he looks at: "queen takes f2", "he takes my knight with the pawn", "Nxe5", "checkmate
// on h7", "castle". Only moves that can be played there count, so a wrong word never becomes a wrong move: either exactly the
// moves that fit are named, or none. What he says is taken apart into what moves, from where, where to, what it takes and what
// it does; the rules of chess do the rest.
import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import type { Color } from '../../../contracts/types';
import { load } from '../../../core/board';
import { whyNot, type Wanted } from '../../../core/cantPlay';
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
  /** What he named, when it cannot be played: for the reason. */
  named?: Wanted;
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
const AWAY = /\b(block(s|ed|ing)?|stop(s|ped|ping)?|escap(e|es|ed|ing)|avoid(s|ed|ing)?|prevent(s|ed|ing)?|answer(s|ed|ing)?|out of|from|under|against|in|after) ((the|a|that|this|his|her|their|its) )*$/;
/** "He puts me in check" is a move after all. */
const GIVES = /\b(put|puts|putting|gives?|giving) (\w+ ){1,3}$/;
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
  /** "takes my c pawn", "a rook to the e file": the file it goes to. */
  onFile?: string;
  /** "takes it", "takes back". */
  onLast?: true;
  check?: true;
  mate?: true;
  castle?: true | 'k' | 'q';
  promo?: PieceSymbol;
  push?: true;
  hits?: PieceSymbol[];
  /** "attacks my f pawn": the file of what is attacked. */
  hitFile?: string;
  fork?: true;
  /** Only a square, the way a pawn move is written. */
  bare?: true;
  /** It goes next to a piece of this kind: "next to the bishop". */
  beside?: PieceSymbol;
  /** The piece that moves stands next to one now: "the pawn next to my king". */
  stands?: PieceSymbol;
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
  /** Since the piece was named, something was said about where it goes. */
  let went = false;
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
    // "d takes c"
    if (file && verb === 'take' && !n.victim && !next && !file[2] && prep === null) { n.onFile = file[1]; continue; }
    // "the pawn on the h file", "a rook to the e file": where it stands, or where it goes
    if (file && !file[2] && /^(file|line|column)$/.test(next)) {
      const stands = !verb && prep !== 'to' && last === 'mover' && c.board().flat().some((q) => q && q.type === n.piece && q.color === c.turn() && q.square[0] === file[1]);
      if (stands || prep === 'from' || prep === 'with') n.file = file[1];
      else if (last === 'victim' || (last === 'mover' && (prep === 'to' || prep === 'on'))) n.onFile = file[1];
      prep = null;
      i++;
      continue;
    }
    // "the one on g", "he takes the one on f"
    if (file && !file[2] && !next && prep === 'on' && words[i - 2] === 'one') { if (verb === 'take') n.onFile = file[1]; else n.file = file[1]; continue; }
    if (file && (file[2] || PIECE[next] || TAKE.test(next)) && (file[1] !== 'a' || file[2] || /^(the|my|his|her|their|that|with|and)$/.test(before))) {
      const fp = file[2] && PIECE[file[2]];
      // "takes my c pawn", "attacks the f pawn": the file of the pawn it is done to, not of the one that moves
      if (verb && prep !== 'with' && !n.victim) {
        const hit = verb === 'hit' && !b.threats;
        if (hit) n.hitFile = file[1]; else n.onFile = file[1];
        if (fp) { if (hit) (n.hits ??= []).push(fp); else setVictim(fp, owner); owner = undefined; }
        continue;
      }
      n.file = file[1];
      if (fp) { n.piece = fp; last = 'mover'; }
      // "g takes h": a pawn, the way it is written
      else if (TAKE.test(next)) { n.piece ??= 'p'; last = 'mover'; }
      continue;
    }

    const front = /^(queen|king)spawn$/.exec(w);
    if (front) {
      const at = c.findPiece({ type: front[1] === 'queen' ? 'q' : 'k', color: c.turn() })[0];
      n.piece = 'p'; if (at) n.file = at[0]; last = 'mover';
      continue;
    }
    const by = /^beside(pawn|knight|bishop|rook|queen|king)$/.exec(w);
    if (by) { if (last === 'mover' && !verb && !went && prep !== 'to') n.stands = PIECE[by[1]]; else n.beside = PIECE[by[1]]; prep = null; continue; }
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
      went = false;
      if (whose) n.by = whose;
      last = 'mover';
      prep = null;
      continue;
    }
    if (ANY.test(w)) { if (verb) { n.takes = true; if (owner) n.by = other(owner); else n.by ??= subject; } owner = undefined; continue; }

    // ----- what is done -----
    // "after I took the pawn", "I just pushed something": that is what happened, not their move
    if (/^(took|captured|grabbed|ate|won|stole|pushed|advanced|played|moved|premoved)$/.test(w) && subject === b.me && turn !== b.me && subjectAt > moverAt) {
      // "I pushed my pawn and his pawn takes it": what comes after it may be
      const and = words.indexOf('and', i), rest = and > 0 ? namedIn(words.slice(and + 1), b, c) : {};
      return namesMove(rest) ? rest : { vague: true };
    }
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
      // "I blocked the check", "I'm out of check", "am I in check?": how the king stands, not a move that gives one
      const lead = `${words.slice(Math.max(0, i - 5), i).join(' ')} `;
      if (AWAY.test(lead) && !GIVES.test(lead)) { n.vague = true; continue; }
      n.check = true; n.by ??= subject;
      if (/^(my|his|her|their)$/.test(next) && words[i + 2] === 'king') i += 2;
      continue;
    }
    if (/^(push(es|ed|ing)?|advanc(e|es|ed|ing))$/.test(w)) { n.push = true; continue; }
    if (/^(goes|going|go|moves?|moving|moved|plays?|playing|played|puts?|putting|jumps?|comes?|brings?|slides?)$/.test(w)) { if (subject && (last !== 'mover' || !mover)) n.by = subject; prep = null; went = true; continue; }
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
function hitsOf(c: Chess, m: Move): { type: PieceSymbol; square: Square }[] {
  const then = load(m.after);
  if (!then) return [];
  const them = c.turn() === 'w' ? 'b' : 'w';
  return then.board().flat().flatMap((q) => (q && q.color === them && then.attackers(q.square, c.turn()).includes(m.to) ? [{ type: q.type, square: q.square }] : []));
}

/** Does a piece of this kind, of either side, stand next to the square? `but`: the piece that moves is not its own neighbour. */
const nextTo = (c: Chess, sq: string, type: PieceSymbol, but?: string): boolean => c.board().flat().some((p) =>
  p?.type === type && p.square !== but && Math.max(Math.abs(p.square.charCodeAt(0) - sq.charCodeAt(0)), Math.abs(Number(p.square[1]) - Number(sq[1]))) === 1);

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
  if (n.onFile) ms = ms.filter((m) => m.to[0] === n.onFile);
  if (n.rank) ms = ms.filter((m) => m.from[1] === n.rank);
  if (n.stands) ms = prefer(ms, (m) => nextTo(c, m.from, n.stands!, m.from));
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
  if (n.beside) ms = prefer(ms, (m) => nextTo(c, m.to, n.beside!, m.from));
  if (n.hits?.length || n.fork) {
    ms = ms.filter((m) => {
      const hit = hitsOf(c, m);
      return (n.hits ?? []).every((p) => hit.some((h) => h.type === p && (!n.hitFile || h.square[0] === n.hitFile))) && (!n.fork || hit.filter((h) => h.type !== 'p').length >= 2);
    });
  }
  return ms;
}

/** What he named of a move that cannot be played. Null: he speaks of a piece that stands there ("the knight on f4 is strong"). */
function wantedIn({ piece, from, file, rank, to, takes, victim, castle, onLast }: Named, b: MoveBoard, c: Chess): Wanted | null {
  if (piece && to && !takes && c.get(to as Square)?.type === piece) return null;
  const at = to ?? (onLast && !victim ? b.last : undefined);
  return {
    ...(piece ? { piece } : {}), ...(from ? { from } : {}), ...(file ? { file } : {}), ...(rank ? { rank } : {}),
    ...(at ? { to: at } : {}), ...(victim ? { victim } : {}), ...(takes ? { takes } : {}), ...(castle ? { castle } : {}),
  };
}

/** Why the move he names cannot be played on this board, in words said to him. Null: it can, he names none, or nobody can tell which. */
export function cannotPlay(text: string, b: MoveBoard): { why: string; named: Wanted } | null {
  const reason = (t: string) => {
    const { named } = readMove(t, b);
    const why = named && whyNot(b.fen, named, b.me);
    return why ? { why, named } : null;
  };
  // "can I take that pawn, knight takes f4?": the bishop can take it, but it is the knight he means
  return reason(text) ?? clausesOf(text).map((c) => reason(c.words.join(' '))).find((x) => x?.named.piece && (x.named.to || x.named.victim)) ?? null;
}

const namesMove = (n: Named): boolean => !!(n.to || n.takes || n.victim || n.check || n.mate || n.castle || n.promo || n.push || n.hits?.length || n.fork || n.steps || (n.file && n.piece === 'p') || ((n.beside || n.onFile) && n.piece));
/** It only adds to what was said before: "with the pawn", "on d5", "check", "I think with the queen". */
const adds = (c: Clause, n: Named): boolean => c.lead !== 'then' && c.lead !== 'and then' && !/^(?!i (think|guess|believe|suppose|mean|meant|bet|say)\b)(i|he|she|they|we)\b/.test(c.words.join(' ')) && !n.takes && !n.hits && !(n.piece && n.to);
/** Only which piece it is, nothing yet about what it does: "the bishop", "the h pawn". */
const onlyPiece = (n: Named): boolean => !!n.piece && !n.vague && !(n.to || n.takes || n.victim || n.onFile || n.check || n.mate || n.castle || n.promo || n.push || n.hits || n.fork || n.steps || n.beside);
/** And then what it does: "the h pawn then? take the bishop". Not "my knight, his queen takes it" or "my knight, he takes the pawn". */
const doesIt = (c: Clause, n: Named, which: Named): boolean => c.lead !== 'then' && c.lead !== 'and then' && !n.piece && !n.castle && !n.onLast && !!(n.to || n.takes || n.victim)
  && (!n.by || !which.by || n.by === which.by || herself(n, which));
/** "My queen, she takes the bishop": she is the queen, not the opponent. */
const herself = (n: Named, which: Named): boolean => !!n.she && which.piece === 'q';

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
    if (loose) ms = fit({ ...n, hits: undefined, takes: true, victim: n.hits![0], ...(n.hitFile ? { onFile: n.hitFile } : {}) }, b, c);
    if (!ms.length && (n.fork || n.hits)) return { moves: [], what: 'idea', ...piece };
    // the reason is about the side to move: with "my knight" on their turn it would be about the wrong one
    const named = ms.length || (n.by && n.by !== turn) ? null : wantedIn(n, b, c);
    return { moves: ms.map((m) => m.from + m.to + (m.promotion ?? '')), what: 'move', ...piece, ...(loose ? { loose: true as const } : {}), ...(named ? { named } : {}) };
  };
  const nextAdds = (cl: Clause, so: Named): boolean => {
    const after = clauses[clauses.indexOf(cl) + 1], n = after && namedIn(after.words, b, c);
    return !!n && (adds(after, n) || (onlyPiece(so) && doesIt(after, n, so)));
  };
  for (const cl of clauses) {
    const before = best;
    for (const w of [cl.words, bySound(cl.words)]) {
      if (!w) continue;
      let n = namedIn(w, b, c);
      // "the bishop, he takes on f7": the piece came first
      const joins = !!before && onlyPiece(before.n) && doesIt(cl, n, before.n);
      if (joins) n = { ...before.n, ...Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined)), ...(before.n.by && herself(n, before.n) ? { by: before.n.by } : {}) };
      else if (best?.r.what === 'piece' && !n.piece && !n.castle && n.to && namesMove(n)) n = { ...n, piece: best.n.piece, ...(n.by || !best.n.by ? {} : { by: best.n.by }) };
      const own = n, more = !joins && !!best && best.r.what !== 'none' && !best.r.other && best.r.moves.length !== 1 && adds(cl, n);
      if (best && more) n = { ...n, ...Object.fromEntries(Object.entries(best.n).filter(([, v]) => v !== undefined)), ...(n.piece && best.n.takes && !best.n.piece ? { piece: n.piece } : {}) };
      let r = readingOf(n);
      // "he takes something, the one on c": the pawn that takes, or else the one that is taken
      if (best && more && own.file && !own.piece && best.n.takes && !r.moves.length) r = readingOf({ ...n, file: best.n.file, onFile: own.file });
      const closer = !!best && more && r.what === 'move' && !r.other && r.moves.length > 0 && r.moves.length < best.r.moves.length;
      if (!best || rank(r) > rank(best.r) || (joins && best === before) || closer) best = { r, n };
      if (r.what === 'move' && !r.other && r.moves.length === 1) return r;
    }
    // "he takes my knight, then I take back": the first one is the answer, what follows is not mixed into it
    if (best && best.r.what === 'move' && !best.r.other && best.r.moves.length > 1 && !nextAdds(cl, best.n)) return best.r;
  }
  return best?.r ?? { moves: [], what: 'none' };
}
