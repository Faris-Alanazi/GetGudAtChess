// The safety net's checks. Pure functions, no engine and no network.
// - Moves from the coach's tool calls are read with chess.js; anything illegal is refused.
// - Every sentence is read for chess moves before it is shown or spoken.
import { Chess, type Square } from 'chess.js';
import type { MoveLabel, PieceRole } from '../../src/contracts/types';
import { nullMoveFen } from '../../src/core/board';

export const SQUARE_RE = /^[a-h][1-8]$/;
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function validFen(fen: unknown): fen is string {
  if (typeof fen !== 'string' || fen.length > 120) return false;
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

/** Can the side to move take the king? No game gets there, and the engine must not be asked about it. */
export function kingHangs(fen: string): boolean {
  const c = new Chess(fen);
  const them = c.turn() === 'w' ? 'b' : 'w';
  const king = c.findPiece({ type: 'k', color: them })[0];
  return !!king && c.isAttacked(king, c.turn());
}

const HOME = { K: ['e1', 'h1', 'w'], Q: ['e1', 'a1', 'w'], k: ['e8', 'h8', 'b'], q: ['e8', 'a8', 'b'] } as const;
/** The position without castling rights that are not there. The engine looks for the rook until it finds one. */
export function tidyFen(fen: string): string {
  const c = new Chess(fen);
  const f = c.fen().split(' ');
  const is = (sq: Square, type: string, color: string) => c.get(sq)?.type === type && c.get(sq)?.color === color;
  f[2] = (Object.keys(HOME) as (keyof typeof HOME)[]).filter((r) => f[2].includes(r) && is(HOME[r][0], 'k', HOME[r][2]) && is(HOME[r][1], 'r', HOME[r][2])).join('') || '-';
  return f.join(' ');
}

export interface PlayedMove { uci: string; san: string; fenBefore: string; fenAfter: string; from: string; to: string }

/** Plays one move written as SAN ("Nf3", "exd5", "O-O") or UCI ("g1f3"). Null when illegal or unreadable. */
export function playMove(fen: string, text: string): PlayedMove | null {
  if (typeof text !== 'string') return null;
  const t = text.trim().replace(/^\d+\.(\.\.|…)?\s*/, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
  if (!t || t.length > 10) return null;
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  try {
    const m = UCI_RE.test(t)
      ? chess.move({ from: t.slice(0, 2), to: t.slice(2, 4), promotion: t[4] })
      : chess.move(t);
    return { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fenBefore: fen, fenAfter: chess.fen(), from: m.from, to: m.to };
  } catch {
    return null;
  }
}

/** Plays a list of moves; reports the first one that fails. */
export function playLine(fen: string, moves: string[]): { ok: true; moves: PlayedMove[] } | { ok: false; index: number; move: string } {
  const out: PlayedMove[] = [];
  let f = fen;
  for (let i = 0; i < moves.length; i++) {
    const m = playMove(f, moves[i]);
    if (!m) return { ok: false, index: i, move: String(moves[i]) };
    out.push(m);
    f = m.fenAfter;
  }
  return { ok: true, moves: out };
}

/** UCI moves to SAN from a position, stopping at the first illegal one. */
export function uciLineToSan(fen: string, uci: string[], max = 8): string[] {
  const out: string[] = [];
  let f = fen;
  for (const u of uci.slice(0, max)) {
    const m = playMove(f, u);
    if (!m) break;
    out.push(m.san);
    f = m.fenAfter;
  }
  return out;
}

const ROLE_NAMES: Record<string, PieceRole> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** The position written out in full: every piece and its square. */
export function describePosition(fen: string): string {
  const chess = new Chess(fen);
  const side = (c: 'w' | 'b') => {
    const groups: Record<string, string[]> = {};
    for (const row of chess.board()) {
      for (const sq of row) {
        if (!sq || sq.color !== c) continue;
        (groups[sq.type] ??= []).push(sq.square);
      }
    }
    return ['k', 'q', 'r', 'b', 'n', 'p']
      .filter((t) => groups[t]?.length)
      .map((t) => `${ROLE_NAMES[t]}${groups[t].length > 1 ? 's' : ''} ${groups[t].sort().join(' ')}`)
      .join('; ');
  };
  const f = fen.split(' ');
  const toMove = f[1] === 'b' ? 'Black' : 'White';
  const extra: string[] = [];
  if (chess.isCheckmate()) extra.push('checkmate');
  else if (chess.isStalemate()) extra.push('stalemate');
  else if (chess.inCheck()) extra.push(`${toMove} is in check`);
  return `White: ${side('w')}. Black: ${side('b')}. ${toMove} to move (move ${f[5] ?? '1'}).${extra.length ? ' ' + extra.join(', ') + '.' : ''}`;
}

// ---------- reading sentences ----------

/** Whose piece a sentence speaks of: the player's ("your"), the opponent's ("their"), or one of the two colours. */
type Owner = 'his' | 'theirs' | 'w' | 'b';

export type Mention =
  | { kind: 'san'; text: string; index: number }
  | { kind: 'spoken'; text: string; role?: PieceRole; from?: string; to: string; capture: boolean; owner?: Owner; index: number }
  | { kind: 'placement'; text: string; role: PieceRole; square: string; owner?: Owner; index: number }
  | { kind: 'castle'; text: string; side: 'short' | 'long'; index: number };

const SAN_RE = /(?<![A-Za-z0-9])(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])[+#]?(?![A-Za-z0-9-])/g;
const NUMBERED_PAWN_RE = /\b\d+\.(?:\.\.|…)?\s*([a-h][1-8])(?![A-Za-z0-9])/g;
const PIECE = '(king|queen|rook|bishop|knight|pawn)';
const SPOKEN_RE = new RegExp(
  `\\b${PIECE}s?\\b(?:\\s+(?:on|from)\\s+([a-h][1-8]))?(?:\\s+(?:can|could|would|will|should|then|now|just|also|simply))?\\s+(to|goes to|moves to|jumps to|comes to|takes on|takes|captures on|captures|x)\\s+([a-h][1-8])\\b`,
  'gi',
);
const BARE_CAPTURE_RE = /\b(?:takes|captures) on ([a-h][1-8])\b/gi;
// "his", "her" and "my" do not say whose: the coach means the opponent, a note the player
const WHOSE = "(?:(?:your|the)\\s+)?opponent['’]s|your|their|the\\s+white|the\\s+black|white['’]s|black['’]s|white|black";
const LIKE = '(?:(?:loose|undefended|unprotected|hanging|pinned|strong|weak|active|passive|good|bad|best|only|other|last|lonely|poor|extra|isolated|passed|trapped|advanced|free|light-squared|dark-squared|white|black)\\s+)?';
const PLACEMENT_RE = new RegExp(`\\b(?:(${WHOSE})\\s+${LIKE}|(?:his|her|my|the|a)\\s+)${PIECE}\\s+on\\s+([a-h][1-8])\\b`, 'gi');
/** What stands right before "knight takes on e5": whose knight it is. */
const WHOSE_BEFORE_RE = new RegExp(`\\b(${WHOSE})\\s+${LIKE}$`, 'i');
const NO_SQUARE_RE = /(?<![A-Za-z0-9])(?:[KQRBN][a-h]?[1-8]?x?|[a-h]x)?([a-h][09])(?![A-Za-z0-9])/;

function ownerOf(word: string | undefined): Owner | undefined {
  const w = word?.toLowerCase();
  if (!w) return undefined;
  if (w.includes('opponent') || w === 'their') return 'theirs';
  return w === 'your' ? 'his' : w.includes('white') ? 'w' : 'b';
}

const CASTLE_RE = /\bcastl(?:es|e|ing)\s+(short|long|kingside|queenside|king-side|queen-side|on the king side|on the queen side)\b/gi;

export function findMentions(sentence: string): Mention[] {
  const out: Mention[] = [];
  for (const m of sentence.matchAll(SAN_RE)) out.push({ kind: 'san', text: m[0], index: m.index ?? 0 });
  for (const m of sentence.matchAll(NUMBERED_PAWN_RE)) out.push({ kind: 'san', text: m[1], index: (m.index ?? 0) + m[0].length - m[1].length });
  const spokenSpans: [number, number][] = [];
  for (const m of sentence.matchAll(SPOKEN_RE)) {
    const verb = m[3].toLowerCase();
    out.push({
      kind: 'spoken', text: m[0], role: m[1].toLowerCase() as PieceRole, from: m[2]?.toLowerCase(), to: m[4].toLowerCase(),
      capture: verb.startsWith('take') || verb.startsWith('capture') || verb === 'x',
      owner: ownerOf(WHOSE_BEFORE_RE.exec(sentence.slice(0, m.index))?.[1]), index: m.index ?? 0,
    });
    spokenSpans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  for (const m of sentence.matchAll(BARE_CAPTURE_RE)) {
    const at = m.index ?? 0;
    if (spokenSpans.some(([a, b]) => at >= a && at < b)) continue;
    out.push({ kind: 'spoken', text: m[0], to: m[1].toLowerCase(), capture: true, index: at });
  }
  for (const m of sentence.matchAll(PLACEMENT_RE)) {
    out.push({ kind: 'placement', text: m[0], role: m[2].toLowerCase() as PieceRole, square: m[3].toLowerCase(), owner: ownerOf(m[1]), index: m.index ?? 0 });
  }
  for (const m of sentence.matchAll(CASTLE_RE)) {
    out.push({ kind: 'castle', text: m[0], side: /short|king/i.test(m[1]) ? 'short' : 'long', index: m.index ?? 0 });
  }
  return out;
}

export function normSan(s: string): string {
  return s.replace(/[+#!?]/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').trim();
}

/** What a sentence may refer to. */
export interface CheckContext {
  /** Positions the coach is showing (the board now, the shown line, the player's side line). */
  positions: string[];
  /** Every position known to the session (game positions, tool-result positions), for "piece on square" claims. */
  knownPositions: string[];
  /** Moves (SAN, normalised) that appeared in tool results this session or in the game. */
  allowedSans: Set<string>;
  /** Labels of the game's moves by SAN, for "calling a losing move good". Only unambiguous SANs. */
  gameLabels?: Map<string, MoveLabel>;
  /** The boards a claim like "this attacks that" must be true on. Left out: any board the session knows. */
  claimPositions?: string[];
  /** The side the player has on a board, where it is known: "your knight" and "their knight" are checked there. */
  himIn?: (fen: string) => Side | undefined;
}
type Side = 'w' | 'b';

/** The colour an owner has on this board. Undefined: nobody can say. */
const colorOf = (owner: Owner, him: Side | undefined): Side | undefined =>
  owner === 'w' || owner === 'b' ? owner : him && ((owner === 'his') === (him === 'w') ? 'w' : 'b');

/** Keys like "knight:f3" and "x:f3" for every allowed SAN, so spoken moves can be matched. */
export function spokenKeysOf(sans: Iterable<string>): Set<string> {
  const keys = new Set<string>();
  const letter: Record<string, PieceRole> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
  for (const raw of sans) {
    const s = normSan(raw);
    if (s.startsWith('O-O')) continue;
    const to = /([a-h][1-8])(=[QRBN])?$/.exec(s)?.[1];
    if (!to) continue;
    const role = letter[s[0]] ?? 'pawn';
    keys.add(`${role}:${to}`);
    if (s.includes('x')) keys.add(`x:${to}`), keys.add(`x${role}:${to}`);
  }
  return keys;
}

function withFlips(fens: string[]): string[] {
  const out = new Set<string>();
  for (const f of fens) {
    if (!validFen(f)) continue;
    out.add(f);
    const flip = nullMoveFen(f);
    if (flip) out.add(flip);
  }
  return [...out];
}

function sanLegalSomewhere(san: string, fens: string[]): boolean {
  return fens.some((f) => playMove(f, san) !== null);
}

function spokenLegalSomewhere(m: { role?: PieceRole; from?: string; to: string; capture: boolean }, fens: string[]): boolean {
  for (const f of fens) {
    const chess = new Chess(f);
    for (const mv of chess.moves({ verbose: true })) {
      if (mv.to !== m.to) continue;
      if (m.from && mv.from !== m.from) continue;
      if (m.role && ROLE_NAMES[mv.piece] !== m.role) continue;
      if (m.capture && !mv.captured) continue;
      return true;
    }
  }
  return false;
}

// ---------- whose piece it is ----------

const WHO: Record<Owner, string> = { his: 'the player', theirs: 'the opponent', w: 'white', b: 'black' };
const OTHER: Record<Owner, Owner> = { his: 'theirs', theirs: 'his', w: 'b', b: 'w' };

interface Going { role?: PieceRole; from?: string; to: string; capture: boolean }
/** A board, each side to move in turn, and the colour a sentence speaks of there (undefined: either). */
interface Turn { c: Chess; color?: Side }
const turnsOf = (fens: string[], owner: Owner | undefined, himIn: CheckContext['himIn']): Turn[] =>
  fens.flatMap((f) => withFlips([f]).map((b) => ({ c: new Chess(b), color: owner && colorOf(owner, himIn?.(f)) })));

const canPlay = (c: Chess, m: Going): boolean =>
  c.moves({ verbose: true }).some((v) => v.to === m.to && (!m.from || v.from === m.from) && ROLE_NAMES[v.piece] === m.role && (!m.capture || !!v.captured));
const now = (m: Going, turns: Turn[]): boolean => turns.some(({ c, color }) => (!color || c.turn() === color) && canPlay(c, m));
const asAnswer = (m: Going, turns: Turn[]): boolean =>
  turns.some(({ c, color }) => (!color || c.turn() !== color) && c.moves({ verbose: true }).some((v) => canPlay(new Chess(v.after), m)));

/**
 * "Their bishop takes on f7", and it is the player's bishop: on a board that is shown the other side can play it now, and the
 * side it names can do so neither now nor as the answer to one move. Everything else may be a later move of a line, and stands.
 */
function wrongSide(m: Extract<Mention, { kind: 'spoken' }>, shown: string[], himIn: CheckContext['himIn']): boolean {
  if (!m.owner || !m.role) return false;
  const turns = turnsOf(shown, m.owner, himIn);
  if (turns.some((t) => !t.color) || now(m, turns)) return false;
  return now(m, turns.map(({ c }) => ({ c }))) && !asAnswer(m, turns);
}

/** Words of a line: what is named after them may stand on a board that is still to come. */
const LINE_RE = /\b(?:takes?|took|taking|recaptures?|captures?|goes|moves|plays?|if|once|after|then|when|next)\b/i;

/**
 * "Your knight on e5": is one there, and is it his? The board he sees decides, then the rest of the game and the facts. In a line
 * that is told ("if your knight takes back, they take your knight on e5") a piece may also stand where it comes to, and so may
 * one that a move of the facts brings there: "play rook to e1", and then "the rook on e1 backs it up".
 */
function placed(m: Placed, sentence: string, ctx: CheckContext, spoken: Set<string>): 'yes' | 'not his' | 'no' {
  const { positions, knownPositions, himIn } = ctx;
  const there = (fens: string[]) => fens.flatMap((f) => {
    if (!validFen(f)) return [];
    const p = new Chess(f).get(m.square as Square);
    const color = m.owner && colorOf(m.owner, himIn?.(f));
    return p && ROLE_NAMES[p.type] === m.role ? [!color || p.color === color] : [];
  });
  const seen = there(positions), found = seen.length ? seen : there(knownPositions);
  if (found.some(Boolean)) return 'yes';
  const told = LINE_RE.test(sentence.slice(0, m.index));
  if (told || (!found.length && spoken.has(`${m.role}:${m.square}`))) {
    const to: Going = { role: m.role, to: m.square, capture: false }, turns = turnsOf(positions, m.owner, himIn);
    if (now(to, turns) || (told && asAnswer(to, turns))) return 'yes';
  }
  return found.length ? 'not his' : 'no';
}

// ---------- "this attacks that": claims about the board are checked too ----------

const CLAIM_RE = /\b(attack(?:s|ed|ing)?|hit(?:s|ting)?|fork(?:s|ed|ing)?|threaten(?:s|ed|ing)?|target(?:s|ed|ing)?|protect(?:s|ed|ing)?|defend(?:s|ed|ing)?|guard(?:s|ed|ing)?)\b/gi;
const CLAUSE_END_RE = /[;:]|,\s+(?:so|but|because|which|and then|then|while|when|after|once)\b|\.\s/i;
/** Another piece or another square between the one that was named and the verb: that one attacks, and nobody can read which. */
const BETWEEN_RE = /\b(?:king|queen|rook|bishop|knight|pawn|piece)s?\b|\b[a-h][1-8]\b/i;
/** From such a word on something else is told, and what it names is not what is attacked. */
const ELSE = '(?:is|are|was|were|has|have|had|wins?|won|winning|takes?|took|taking|captures?|captured|goes|went|moves?|moved|stays?|stands?|stood|keeps?|kept|leaves?|left|drops?|falls?|gets?|got|picks?|collects?)';
const ELSE_RE = new RegExp(`\\b${ELSE}\\b`, 'i'), ELSE_NEXT_RE = new RegExp(`^\\s+${ELSE}\\b`, 'i');
const NOT_RE = /\b(?:not|no longer|never|cannot|can't|doesn't|didn't|isn't|wasn't|nothing|nobody|none|no piece|stopped|without)\b/i;

type Placed = Extract<Mention, { kind: 'placement' }>;
type Named = Extract<Mention, { kind: 'placement' | 'spoken' }>;

/** Is "attacker attacks (or protects) every target" true on one of these boards? A spoken move is judged on the board after it. */
function claimHolds(attacker: Named, targets: Placed[], protect: boolean, fens: string[]): boolean {
  for (const f of fens) {
    const boards: { c: Chess; sq: string }[] = [];
    try {
      if (attacker.kind === 'placement') {
        const c = new Chess(f);
        const p = c.get(attacker.square as Square);
        if (p && ROLE_NAMES[p.type] === attacker.role) boards.push({ c, sq: attacker.square });
      } else {
        for (const g of withFlips([f])) {
          for (const mv of new Chess(g).moves({ verbose: true })) {
            if (mv.to !== attacker.to) continue;
            if (attacker.from && mv.from !== attacker.from) continue;
            if (attacker.role && ROLE_NAMES[mv.piece] !== attacker.role) continue;
            if (attacker.capture && !mv.captured) continue;
            boards.push({ c: new Chess(mv.after), sq: mv.to });
          }
        }
      }
    } catch {
      continue;
    }
    for (const b of boards) {
      const piece = b.c.get(b.sq as Square);
      if (!piece) continue;
      const ok = targets.every((t) => {
        const tp = b.c.get(t.square as Square);
        if (!tp || ROLE_NAMES[tp.type] !== t.role) return false;
        if (protect ? tp.color !== piece.color : tp.color === piece.color) return false;
        return b.c.attackers(t.square as Square, piece.color).includes(b.sq as Square);
      });
      if (ok) return true;
    }
  }
  return false;
}

/**
 * Reads claims of the kind "the knight on d4 attacks the queen on h5" (also: hits, forks, threatens, protects, defends, guards).
 * Only claims that name both pieces with their squares are read, and sentences that say something is NOT attacked are left alone.
 * Gives the reason when a claim is true on none of the boards, otherwise null.
 */
export function falseClaim(sentence: string, fens: string[]): string | null {
  const named = findMentions(sentence)
    .filter((m): m is Named => m.kind === 'placement' || m.kind === 'spoken')
    .sort((a, b) => a.index - b.index);
  if (named.length < 2) return null;
  const verbs = [...sentence.matchAll(CLAIM_RE)];
  for (let vi = 0; vi < verbs.length; vi++) {
    const at = verbs[vi].index ?? 0;
    const end = at + verbs[vi][0].length;
    if (NOT_RE.test(sentence.slice(Math.max(0, at - 28), at))) continue;
    const protect = /^(protect|defend|guard)/i.test(verbs[vi][0]);
    const prevEnd = vi > 0 ? (verbs[vi - 1].index ?? 0) + verbs[vi - 1][0].length : 0;
    const nextAt = vi + 1 < verbs.length ? (verbs[vi + 1].index ?? sentence.length) : sentence.length;
    const tail = sentence.slice(end, nextAt);
    const stop = CLAUSE_END_RE.exec(tail);
    const tailEnd = end + (stop ? stop.index : tail.length);
    const before = named.filter((m) => m.index >= prevEnd && m.index + m.text.length <= at);
    const after = named.filter((m) => m.index >= end && m.index < tailEnd);
    const passive = /^\s+by\b/i.test(sentence.slice(end, end + 5));
    const attacker = passive ? after[0] : before[before.length - 1];
    const hit = passive ? before.slice(-1) : after.slice(0, after.findIndex((t, i) => {
      const from = i ? after[i - 1].index + after[i - 1].text.length : end;
      return ELSE_RE.test(sentence.slice(from, t.index)) || ELSE_NEXT_RE.test(sentence.slice(t.index + t.text.length));
    }) >>> 0);
    const targets = hit.filter((t): t is Placed => t.kind === 'placement');
    if (!attacker || !targets.length) continue;
    const between = sentence.slice(attacker.index + attacker.text.length, at);
    if (!passive && (between.length > 40 || BETWEEN_RE.test(between))) continue;
    if (!claimHolds(attacker, targets, protect, fens)) {
      const who = attacker.kind === 'placement' ? `the ${attacker.role} on ${attacker.square}` : `"${attacker.text}"`;
      const what = targets.map((t) => `the ${t.role} on ${t.square}`).join(' and ');
      return `It said ${who} ${protect ? 'protects' : 'attacks'} ${what}. That is not so on the board. Say only what the facts say.`;
    }
  }
  return null;
}

const PRAISE = '(?:a\\s+|the\\s+|an\\s+)?(?:very\\s+|really\\s+)?(?:good|great|strong|excellent|best|fine|solid|correct|brilliant)';

export type CheckResult = { ok: true } | { ok: false; reason: string; mention: string };

/** Reads one sentence. A move that is neither legal where the coach is looking nor known from the facts stops it. */
export function checkSentence(sentence: string, ctx: CheckContext): CheckResult {
  const nowhere = NO_SQUARE_RE.exec(sentence);
  if (nowhere) return { ok: false, reason: `There is no square ${nowhere[1]}.`, mention: nowhere[0] };
  const mentions = findMentions(sentence);
  if (!mentions.length) return { ok: true };
  const fens = withFlips(ctx.positions);
  let keys: Set<string> | null = null;
  const spokenKeys = () => (keys ??= spokenKeysOf(ctx.allowedSans));
  for (const m of mentions) {
    if (m.kind === 'san') {
      const s = normSan(m.text);
      if (ctx.allowedSans.has(s)) {
        const label = ctx.gameLabels?.get(s);
        if (label && (label === 'mistake' || label === 'blunder')) {
          const esc = m.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (new RegExp(`${esc}\\s+(?:was|is)\\s+${PRAISE}\\b`, 'i').test(sentence)) {
            return { ok: false, reason: `It praised ${m.text}, which the engine marks as a ${label}.`, mention: m.text };
          }
        }
        continue;
      }
      if (sanLegalSomewhere(s, fens)) continue;
      return { ok: false, reason: `The move ${m.text} is not legal on the board being shown and is not in the facts.`, mention: m.text };
    }
    if (m.kind === 'spoken') {
      if (m.owner && wrongSide(m, ctx.positions, ctx.himIn)) {
        return { ok: false, reason: `"${m.text}" is a move of ${WHO[OTHER[m.owner]]}, not of ${WHO[m.owner]}.`, mention: m.text };
      }
      const key = m.role ? (m.capture ? `x${m.role}:${m.to}` : `${m.role}:${m.to}`) : `x:${m.to}`;
      if (spokenKeys().has(key) || (m.role && !m.capture && spokenKeys().has(`x${m.role}:${m.to}`))) continue;
      if (spokenLegalSomewhere(m, fens)) continue;
      return { ok: false, reason: `"${m.text}" is not a legal move on the board being shown and is not in the facts.`, mention: m.text };
    }
    if (m.kind === 'placement') {
      const is = placed(m, sentence, ctx, spokenKeys());
      if (is === 'yes') continue;
      if (is === 'not his' && m.owner) {
        const [so, not] = m.owner === 'w' || m.owner === 'b' ? [WHO[OTHER[m.owner]], WHO[m.owner]] : [`${WHO[OTHER[m.owner]]}'s`, `${WHO[m.owner]}'s`];
        return { ok: false, reason: `The ${m.role} on ${m.square} is ${so}, not ${not}.`, mention: m.text };
      }
      return { ok: false, reason: `There is no ${m.role} on ${m.square} in any position of this game or of the facts.`, mention: m.text };
    }
  }
  // "the knight on d4 attacks the queen on h5": true on the board?
  const wrong = falseClaim(sentence, ctx.claimPositions ?? [...ctx.positions, ...ctx.knownPositions]);
  if (wrong) return { ok: false, reason: wrong, mention: 'a claim about the board' };
  return { ok: true };
}

/** What stands after "12." when that is the number of a move: "Nf3", "exd5+", "O-O", "...Nf6". */
const MOVE_NEXT_RE = /^(?:\.|…|(?:[O0]-[O0](?:-[O0])?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?[!?]*[.,;:)]?$)/;

/** One of the player's questions by its name stands before what is said about it: "Threat? Their bishop looks at f2." is one thing. */
const TITLE_RE = /^["'“‘(]?(?:threat|chance|better|safe)\?["'”’)]?$/i;
/** Little pictures are not read aloud, and nobody asked for them. */
const PICTURE_RE = /\s*(?:[\p{Extended_Pictographic}\p{Regional_Indicator}][\uFE0F\u200D\p{Emoji_Modifier}]*)+\s*/gu;
/** A sentence as it is shown: on one line, without little pictures. Empty when there is no word in it. */
function tidy(s: string): string {
  const t = s.replace(PICTURE_RE, (m, at: number) => (/[.!?,…]/.test(s[at + m.length] ?? '') ? '' : ' ')).replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(t) ? t : '';
}

/** Splits streamed text into finished sentences; the rest stays in the buffer. */
export function takeSentences(buffer: string, final: boolean): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let rest = buffer;
  // A sentence ends at . ! ? followed by space or a newline. Move numbers ("12.") and "e.g." are not ends.
  const re = /([.!?…]+)(?=\s)|\n+/g;
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(buffer))) {
    const end = m.index + m[0].length;
    const piece = buffer.slice(start, end);
    const lineBreak = m[0].startsWith('\n') || buffer[end] === '\n';
    // "a Threat? moment": a question mark followed by a small letter is not the end of a sentence
    const after = /^\s*(\S)/.exec(buffer.slice(end));
    if (!lineBreak && /[?!]$/.test(m[0]) && !after && !final) break;
    if (!lineBreak && /[?!]$/.test(m[0]) && after && /[a-z]/.test(after[1])) continue;
    if (!lineBreak && /\b\d+\.$/.test(piece.trimEnd())) {
      // "12. Nf3" goes on; "Your rating is 1287. You ..." is over. Which one it is, the whole next word says
      const next = /^\s*(\S+)(\s)?/.exec(buffer.slice(end));
      if (!final && !next?.[2]) break;
      if (!next || !/^["'“‘(]?[A-Z]/.test(next[1]) || MOVE_NEXT_RE.test(next[1])) continue;
    }
    if (/\b(e\.g|i\.e|vs|etc)\.$/i.test(piece.trimEnd())) continue;
    if (TITLE_RE.test(piece.trim())) continue;
    const s = tidy(piece);
    if (s) sentences.push(s);
    start = end;
  }
  rest = buffer.slice(start);
  if (final && rest.trim()) {
    const s = tidy(rest);
    if (s) sentences.push(s);
    rest = '';
  }
  return { sentences, rest };
}

export function isSquare(s: unknown): s is string {
  return typeof s === 'string' && SQUARE_RE.test(s);
}
