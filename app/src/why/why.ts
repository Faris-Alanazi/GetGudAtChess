// "Why?" for a position after a game: one or two short lines, each tagged with the question it belongs to, plus
// arrows. Built only on facts the engine and the board prove:
//   1. what goes wrong with the move played (the opponent's best reply and where its line leads),
//   2. the threat the best move stops (the null-move look the T arrow uses, real only at 10+ points or a mate),
//   3. the threat the best move makes (the same look, with our side to move again),
//   4. where the best move's line leads (material that stays won, a mate score, a new queen),
//   5. otherwise an honest "No quick tactic", with a board fact when there is one (castles, develops, ...).
// The engine is passed in (`look`), so the same code runs on saved analysis, the browser engine and Node.
import type { PieceSymbol } from 'chess.js';
import type { EngineLine } from '../contracts/types';
import type { LineId, LineTone } from '../framework/lines';
import { load, nullMoveFen, playUci, uciToSan } from '../core/board';
import { THREAT, threatIsReal } from '../ui/hints/threat';
import { balance, lineLength, other, playLine, settleLine, survivingPromotion, WINDOW, winOf, type Settled, type Side } from '../core/line';
import { backRankMate, motifOf, motifWords, type MotifKind } from './motif';
import { moveWords } from '../core/quietWords';

export interface LookOptions { nodes: number; multipv: number }
/** The engine: its best lines for the side to move, best first, scores from the side to move. */
export type Look = (fen: string, o: LookOptions) => Promise<EngineLine[]>;

/** Nodes per look (the audit runs 300k to 1M). */
export const WHY_NODES = 500_000;
/**
 * A threat is named only with this many points to spare above the hints' line (THREAT.minGain): a threat right on the
 * line can vanish in a slightly deeper look (the audit saw it), and a sentence must never flip with the depth.
 */
export const SURE = 5;
export const sureThreat = (n: { realWin: number; nullWin: number; nullMate?: number }) =>
  threatIsReal(n) && ((n.nullMate !== undefined && n.nullMate > 0) || n.nullWin - n.realWin >= THREAT.minGain + SURE);
/** A played move within this many points of winning chance of the best one is "about as good". */
export const ABOUT_SAME = 3;

export interface WhyInput {
  /** The position: the side to move is the one the Why is about. */
  fen: string;
  /** The move that was played here, when there was one (uci). */
  played?: string;
  /**
   * True (default) when the side to move is the player ("you"). False (the opponent's move) explains nothing: the three
   * questions are always his, so their tactics are never shown under them.
   */
  mine?: boolean;
  /** The position before the last move and that move, when known: lets a take-back be called one. */
  prev?: { fen: string; uci: string };
  /** The played move's saved loss in points of winning chance, when the game was analysed (decides "about as good"). */
  loss?: number;
  /**
   * The position after THEIR move, with the player to move (src/why/turn.ts explainTurn): the card speaks to him about
   * the position he now faces. `played` is then not given; `prev` is their move.
   */
  turn?: boolean;
}
export interface WhyLine { q: LineId; text: string }
export interface WhyArrow {
  from: string; to: string; tone: LineTone;
  /** The board it belongs on: this position, after the played move, after the best move, or after a natural move he might play (a trap). */
  on: 'before' | 'afterPlayed' | 'afterBest' | 'afterTry';
}
/** What each line stands on, so it can be checked again (the audit does). Same order as `lines`. */
export interface WhyProof {
  kind: 'mate' | 'material' | 'promote' | 'takeback' | 'stops' | 'threatens' | 'quiet' | 'about_same' | 'no_tactic'
    /** turn.ts: what they threaten now (null move), a trap against a natural move, the move order that avoids it. */
    | 'threat_now' | 'trap' | 'first';
  /** The position the claim is made in, and the moves that show it. */
  fen: string;
  moves: string[];
  winner?: Side;
  net?: number;
  mate?: number;
  /** The motif the sentence names, proved on the board after `moves[motifAt]` (motif.ts). */
  motif?: MotifKind;
  motifAt?: number;
}
/** The board a line is shown on, with its own arrows. Same order as `lines`. */
export interface WhyView {
  on: WhyArrow['on']; fen: string; arrows: WhyArrow[];
  /** 'afterTry': the natural move that leads to this board (uci), and the words for the board's tag ("If you play Nxe4"). */
  move?: string; label?: string;
  /** The squares of the pieces a named motif aims at (the forked bishop and knight), marked in the line's colour. */
  marks?: string[];
}
export interface Why { best: string; lines: WhyLine[]; arrows: WhyArrow[]; proofs: WhyProof[]; views: WhyView[] }

/** Wraps an engine so each position is looked at once (a deeper or wider earlier look is reused). */
export function cachedLook(look: Look, seeds: readonly { fen: string; lines: EngineLine[]; o: LookOptions }[] = []): Look {
  const memo = new Map<string, { o: LookOptions; p: Promise<EngineLine[]> }>();
  // lines already worked out (a saved analysis) count as a look of their own depth and width
  for (const sd of seeds) if (sd.lines.length) memo.set(sd.fen.split(' ').slice(0, 4).join(' '), { o: sd.o, p: Promise.resolve(sd.lines) });
  return (fen, o) => {
    const key = fen.split(' ').slice(0, 4).join(' ');
    const hit = memo.get(key);
    if (hit && hit.o.nodes >= o.nodes && hit.o.multipv >= o.multipv) return hit.p;
    const p = look(fen, o);
    memo.set(key, { o, p });
    // a look that failed (the engine did not start) is asked again the next time
    p.catch(() => { if (memo.get(key)?.p === p) memo.delete(key); });
    return p;
  };
}

// ---------- words ----------

export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const NUM = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

interface Voice { your: string; Your: string; they: string; their: string }
const MINE: Voice = { your: 'your', Your: 'Your', they: 'they', their: 'their' };

function some(t: PieceSymbol, n: number, the: boolean): string {
  if (n === 1) return t === 'q' && the ? 'the queen' : `a ${NAME[t]}`;
  return `${NUM[n] ?? n} ${NAME[t]}s`;
}
const join = (xs: string[]) => (xs.length === 2 ? `${xs[0]} and ${xs[1]}` : xs[0]);

/**
 * "a knight", "two pawns", "a rook for a bishop". A knight taken for a bishop cancels out (same worth). Anything
 * more tangled, or pieces that do not add up to the count (a promotion in the line), is just "material".
 */
function materialWords(ev: Settled): string {
  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const p: Partial<Record<PieceSymbol, number>> = { ...ev.pieces };
  const b = p.b ?? 0;
  const k = p.n ?? 0;
  if (b * k < 0) {
    const cancel = Math.min(Math.abs(b), Math.abs(k));
    p.b = b - Math.sign(b) * cancel;
    p.n = k - Math.sign(k) * cancel;
  }
  const n = (t: PieceSymbol) => p[t] ?? 0;
  const sum = order.reduce((s, t) => s + n(t) * VALUE[t], 0);
  if (Math.abs(sum - ev.net) > 0.01) return 'material';
  const gain = order.filter((t) => n(t) > 0).map((t) => some(t, n(t), true));
  const loss = order.filter((t) => n(t) < 0).map((t) => some(t, -n(t), false));
  if (gain.length && !loss.length && gain.length <= 2) return join(gain);
  if (gain.length === 1 && loss.length === 1) return `${gain[0]} for ${loss[0]}`;
  return 'material';
}
function promotedTo(ev: Settled): string {
  const m = survivingPromotion(ev.moves, ev.winner);
  return NAME[(m?.promotion ?? 'q') as PieceSymbol];
}

// ---------- checks ----------

/**
 * The score must agree with the material: from the winner's side, the engine's score of the line is at least the
 * material it had at the start plus what it wins, less a margin (half the win, at least one pawn). A mate for the
 * winner agrees; a mate against it does not.
 */
function agrees(ev: Settled, baseFen: string, top: EngineLine, topSide: Side): boolean {
  const sign = ev.winner === topSide ? 1 : -1;
  if (top.mate !== undefined) return sign * top.mate > 0;
  const score = (sign * (top.cp ?? 0)) / 100;
  if (score >= 9.5) return true;
  const start = (ev.winner === 'w' ? 1 : -1) * balance(baseFen);
  return score >= start + ev.net - Math.max(1, ev.net / 2);
}

export function after(fen: string, uci: string): string | null {
  const c = load(fen);
  if (!c || !playUci(c, uci)) return null;
  return c.fen();
}
export const arrow = (uci: string, tone: LineTone, on: WhyArrow['on']): WhyArrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), tone, on });
export const san = (fen: string, uci: string, fallback = uci) => uciToSan(fen, uci) ?? fallback;

/** What a line wins for `side`, checked against the score: the event, or null. */
export function wins(side: Side, baseFen: string, moves: string[], top: EngineLine, topSide: Side, window = WINDOW): Settled | null {
  const ev = settleLine(baseFen, moves, window);
  if (!ev || ev.winner !== side || !agrees(ev, baseFen, top, topSide)) return null;
  return ev;
}

/** A move that was played, and the position it was played in. */
export interface PlayedMove { fen: string; uci: string }

/**
 * What the answer to the move `last` wins for `side`. When that move took something, the count starts before it: a piece that is
 * only taken back is not won, and a knight that cost a pawn is "a knight for a pawn".
 */
export function winsBack(side: Side, last: PlayedMove | undefined, baseFen: string, moves: string[], top: EngineLine, topSide: Side): Settled | null {
  const took = last && playLine(last.fen, [last.uci], 1)[0];
  if (!last || !took?.captured || took.color === side) return wins(side, baseFen, moves, top, topSide);
  const ev = winOf(playLine(last.fen, [last.uci, ...moves], lineLength(WINDOW + 1)), side, 1, WINDOW + 1);
  return ev && agrees(ev, last.fen, top, topSide) ? ev : null;
}
export const gainWords = (ev: Settled) => (ev.kind === 'promote' ? `a new ${promotedTo(ev)}` : materialWords(ev));

// ---------- the explanation ----------

/** `lead` is how the sentence starts when it is the best move's first fact ("Nc3 stops") or a later one ("It also stops"). */
interface Fact { line: WhyLine; proof: WhyProof; arrows: WhyArrow[]; concrete: boolean; lead?: { first: string; later: string } }
const say = (f: Fact, first: boolean): WhyLine => (f.lead ? { ...f.line, text: (first ? f.lead.first : f.lead.later) + f.line.text } : f.line);

export async function explainWhy(input: WhyInput, look: Look, opts: { nodes?: number } = {}): Promise<Why | null> {
  const nodes = opts.nodes ?? WHY_NODES;
  const { fen } = input;
  if (input.mine === false) return null;
  const board = load(fen);
  if (!board || board.moves().length === 0) return null;
  const S = board.turn() as Side;
  const O = other(S);
  const v = MINE;

  const root = await look(fen, { nodes, multipv: 2 });
  const best = root[0];
  if (!best) return null;
  const B = best.uci;
  const bSan = san(fen, B, best.san);
  const fenB = after(fen, B);
  if (!fenB) return null;
  const bGivesCheck = load(fenB)!.inCheck();

  // ---- the best move's facts that need no further engine look: a mate, material its line wins ----
  const free: Fact[] = [];
  if (best.mate !== undefined && best.mate > 0) {
    const back = backRankMate(fen, best.pv);
    const where = back ? ' on the back rank' : '';
    free.push({
      line: { q: 'chance', text: best.mate === 1 ? `${bSan} is checkmate${where}.` : `${bSan} forces mate${where}.` },
      proof: { kind: 'mate', fen, moves: best.pv, winner: S, mate: best.mate, ...(back ? { motif: 'backRank' as const, motifAt: best.pv.length - 1 } : {}) }, arrows: [], concrete: true,
    });
  } else {
    const takeback = takebackFact(input, fen, best, bSan, S);
    if (takeback) free.push(takeback);
    else {
      const ev = wins(S, fen, best.pv, best, S);
      if (ev) {
        // the shape of the tactic, only when the board proves it (motif.ts); otherwise plainly
        const mo = ev.kind === 'material' ? motifOf(fen, B, best.pv.slice(1)) : null;
        const text = ev.kind === 'promote' ? `${bSan} makes ${gainWords(ev)}.`
          : mo ? `${bSan} ${motifWords(mo, v === MINE ? 'their' : 'your')} and wins ${gainWords(ev)}.` : `${bSan} wins ${gainWords(ev)}.`;
        free.push({
          line: { q: 'chance', text },
          proof: { kind: ev.kind, fen, moves: best.pv, winner: S, net: ev.net, ...(mo ? { motif: mo.kind, motifAt: 0 } : {}) }, arrows: [], concrete: true,
        });
      }
    }
  }

  // ---- the played move ----
  const lines: WhyLine[] = [];
  const proofs: WhyProof[] = [];
  const arrows: WhyArrow[] = [arrow(B, 'green', 'before')];
  const views: WhyView[] = [];
  const bestView = (f: Fact): WhyView => (f.proof.kind === 'threatens'
    ? { on: 'afterBest', fen: fenB, arrows: f.arrows }
    : { on: 'before', fen, arrows: [arrow(B, 'green', 'before'), ...f.arrows] });
  let missed = false;
  let betterForm = false;
  const P = input.played;
  // the played move's own chances (Chance? on his move: what it wins or threatens next)
  const own: Fact[] = [];
  if (P && P !== B) {
    const fenP = after(fen, P);
    const reply = fenP && load(fenP)!.moves().length ? (await look(fenP, { nodes, multipv: 1 }))[0] : undefined;
    if (fenP && reply) {
      const pSan = san(fen, P);
      const rSan = san(fenP, reply.uci, reply.san);
      // The saved analysis (deeper, and the number the review shows) decides; a fresh look only when there is none.
      const loss = input.loss ?? best.win - (100 - reply.win);
      betterForm = loss >= ABOUT_SAME;
      const push = (f: Fact) => {
        lines.push(f.line); proofs.push(f.proof); arrows.push(...f.arrows);
        views.push(f.arrows.length ? { on: 'afterPlayed', fen: fenP, arrows: f.arrows } : bestView(f));
      };
      const red = [arrow(reply.uci, 'red', 'afterPlayed')];
      const bestMated = best.mate !== undefined && best.mate < 0;
      if (loss < ABOUT_SAME) {
        push({ line: { q: 'better', text: `${v.Your} ${pSan} is about as good.` }, proof: { kind: 'about_same', fen, moves: [P] }, arrows: [], concrete: false });
      } else if (reply.mate !== undefined && reply.mate > 0 && !bestMated) {
        const text = reply.mate === 1
          ? `After ${v.your} ${pSan}, ${v.they} play ${rSan}: checkmate.`
          : `After ${v.your} ${pSan}, ${v.they} play ${rSan} and force mate.`;
        push({ line: { q: 'threat', text }, proof: { kind: 'mate', fen: fenP, moves: reply.pv, winner: O, mate: reply.mate }, arrows: red, concrete: true });
      } else {
        const ev = wins(O, fen, [P, ...reply.pv], reply, O, WINDOW + 1);
        const bestEv = settleLine(fen, best.pv);
        const bestNet = !bestEv ? 0 : bestEv.winner === S ? bestEv.net : -bestEv.net;
        if (ev && bestNet - -ev.net >= 1 && !bestMated) {
          const what = ev.kind === 'promote' ? `make ${gainWords(ev)}` : `win ${gainWords(ev)}`;
          const mo = ev.kind === 'material' ? motifOf(fenP, reply.uci, reply.pv.slice(1)) : null;
          push({
            line: { q: 'threat', text: mo
              ? `After ${v.your} ${pSan}, ${v.they} play ${rSan}, which ${motifWords(mo, v === MINE ? 'your' : 'their')}, and ${what}.`
              : `After ${v.your} ${pSan}, ${v.they} play ${rSan} and ${what}.` },
            proof: { kind: ev.kind, fen, moves: [P, ...reply.pv], winner: O, net: ev.net, ...(mo ? { motif: mo.kind, motifAt: 1 } : {}) }, arrows: red, concrete: true,
          });
        } else {
          // Nothing provable against the move. Only when its line changes no material at all can the best move's
          // win be called "Missed" (otherwise the real reason is something this code cannot prove).
          const level = !settleLine(fen, [P, ...reply.pv], WINDOW + 1);
          if (free.length && level) missed = true;
          else if (level) push({ line: { q: 'better', text: `No quick tactic against ${v.your} ${pSan}.` }, proof: { kind: 'no_tactic', fen, moves: [P, ...reply.pv] }, arrows: [], concrete: false });
        }
      }
      // Chance? on the played move is its own: what it wins, else what it threatens next (a check cannot be passed)
      if (!(reply.mate !== undefined && reply.mate > 0)) {
        const gain = wins(S, fen, [P, ...reply.pv], reply, O, WINDOW + 1);
        if (gain) {
          own.push({
            line: { q: 'chance', text: `${v.Your} ${pSan} ${gain.kind === 'promote' ? 'makes' : 'wins'} ${gainWords(gain)}.` },
            proof: { kind: gain.kind, fen, moves: [P, ...reply.pv], winner: S, net: gain.net }, arrows: [arrow(P, 'blue', 'before')], concrete: true,
          });
        } else if (!load(fenP)!.inCheck()) {
          const f = await threatensFact(fenP, { ...reply, win: 100 - reply.win }, `${v.Your} ${pSan}`, look, nodes, S, 'afterPlayed');
          if (f) own.push(f);
        }
      }
    }
  }
  for (const f of own.slice(0, 1)) {
    const l = say(f, true);
    lines.push(l); proofs.push(f.proof); arrows.push(...f.arrows);
    views.push(f.proof.kind === 'threatens' ? { on: 'afterPlayed', fen: after(fen, P!)!, arrows: f.arrows } : { on: 'before', fen, arrows: f.arrows });
  }

  // ---- the best move's facts, in order, until there is no more room ----
  // When the move played was another one, they answer Better? ("what was better, and why").
  const room = 2 - lines.length + Math.min(own.length, 1);
  const retag = !!P && P !== B;
  const facts: Fact[] = [...free];
  if (facts.length < room && !bGivesCheck) {
    const f = await stopsFact(fen, fenB, best, bSan, look, nodes, v, O);
    if (f) facts.push(f);
  }
  if (facts.length < room) {
    const f = await threatensFact(fenB, best, bSan, look, nodes, S);
    if (f) facts.push(f);
  }
  if (!facts.length) facts.push(quietFact(fen, best.pv.length ? best.pv : [B], bSan, v, betterForm, P && P !== B ? P : undefined));
  facts.slice(0, room).forEach((f, k) => {
    const said = say(f, k === 0);
    const l: WhyLine = retag ? { ...said, q: 'better' } : said;
    lines.push(missed && k === 0 ? { ...l, text: `Missed: ${l.text}` } : l);
    proofs.push(f.proof);
    arrows.push(...f.arrows);
    views.push(bestView(f));
  });
  return { best: B, lines, arrows, proofs, views };
}

/** The best move takes back the piece that just took: "Bxe5 takes back the knight" (or what the trade then wins). */
function takebackFact(input: WhyInput, fen: string, best: EngineLine, bSan: string, S: Side): Fact | null {
  const prev = input.prev;
  if (!prev) return null;
  const pc = load(prev.fen);
  const pm = pc && playUci(pc, prev.uci);
  if (!pm || !pm.captured || best.uci.slice(2, 4) !== pm.to) return null;
  const c = load(fen);
  const bm = c && playUci(c, best.uci);
  if (!bm || !bm.captured) return null;
  const ev = wins(S, prev.fen, [prev.uci, ...best.pv], best, S, WINDOW + 1);
  if (ev && ev.kind === 'material') {
    return { line: { q: 'chance', text: `${bSan} wins ${gainWords(ev)}.` }, proof: { kind: 'material', fen: prev.fen, moves: [prev.uci, ...best.pv], winner: S, net: ev.net }, arrows: [], concrete: true };
  }
  return { line: { q: 'chance', text: `${bSan} takes back the ${NAME[bm.captured]}.` }, proof: { kind: 'takeback', fen, moves: [best.uci] }, arrows: [], concrete: true };
}

/**
 * Their threat in the position (their best move were it their turn), and whether the best move stops it. Named only
 * when it would win something concrete: a real but vague threat ("Stops their O-O") only confuses.
 */
async function stopsFact(fen: string, fenB: string, best: EngineLine, bSan: string, look: Look, nodes: number, v: Voice, O: Side): Promise<Fact | null> {
  const nul = nullMoveFen(fen);
  if (!nul) return null;
  const th = (await look(nul, { nodes, multipv: 1 }))[0];
  if (!th || !sureThreat({ realWin: 100 - best.win, nullWin: th.win, nullMate: th.mate })) return null;
  let tail: string | null = null;
  if (th.mate !== undefined && th.mate > 0) tail = th.mate === 1 ? ', which would be checkmate' : ', which would force mate';
  else {
    const ev = wins(O, nul, th.pv, th, O);
    if (ev) tail = ev.kind === 'promote' ? `, which would make ${gainWords(ev)}` : `, which would win ${gainWords(ev)}`;
  }
  if (tail === null) return null;
  const cB = load(fenB)!;
  if (playUci(cB, th.uci)) {
    const r = (await look(cB.fen(), { nodes, multipv: 1 }))[0];
    if (!r) return null;
    const stillMates = r.mate !== undefined && r.mate < 0;
    if (stillMates || best.win - r.win >= THREAT.minGain) return null;
  }
  const tSan = san(nul, th.uci, th.san);
  return {
    line: { q: 'threat', text: `stops ${v.their} ${tSan}${tail}.` }, lead: { first: `${bSan} `, later: 'It also ' },
    proof: { kind: 'stops', fen: nul, moves: th.pv, winner: O, mate: th.mate }, arrows: [arrow(th.uci, 'red', 'before')], concrete: true,
  };
}

/** Our threat after the best move (our best move were it our turn again), when it wins something concrete. */
async function threatensFact(fenB: string, best: EngineLine, bSan: string, look: Look, nodes: number, S: Side, on: WhyArrow['on'] = 'afterBest'): Promise<Fact | null> {
  const nb = nullMoveFen(fenB);
  if (!nb) return null;
  const u = (await look(nb, { nodes, multipv: 1 }))[0];
  if (!u || !sureThreat({ realWin: best.win, nullWin: u.win, nullMate: u.mate })) return null;
  const uSan = san(nb, u.uci, u.san);
  let tail: string | null = null;
  if (u.mate !== undefined && u.mate > 0) tail = u.mate === 1 ? ', which would be checkmate' : ', which would force mate';
  else {
    const ev = wins(S, nb, u.pv, u, S);
    if (ev) tail = ev.kind === 'promote' ? `, making ${gainWords(ev)}` : `, winning ${gainWords(ev)}`;
  }
  if (tail === null) return null;
  return {
    line: { q: 'chance', text: `threatens ${uSan}${tail}.` }, lead: { first: `${bSan} `, later: 'It also ' },
    proof: { kind: 'threatens', fen: nb, moves: u.pv, winner: S, mate: u.mate }, arrows: [arrow(u.uci, 'blue', on)], concrete: true,
  };
}

/**
 * Nothing concrete: say so, with a board fact when there is one. A fact the played move shares (both castle) is no
 * reason, so it is left out. A check or a take is never called "a quiet move".
 */
function quietFact(fen: string, pv: readonly string[], bSan: string, v: Voice, betterForm: boolean, played?: string): Fact {
  const [B, then] = pv;
  const c = load(fen)!;
  const m = playUci(c, B);
  const his = played ? playUci(load(fen)!, played) : null;
  const next = m && then ? playUci(load(m.after)!, then) ?? undefined : undefined;
  const what = (m && moveWords(m, v.your, v.their, next, his ? { move: his } : undefined)?.text)
    ?? (c.inCheck() ? 'it gives check'
      : m?.captured ? null
        : 'a quiet move');
  const text = betterForm
    ? (what && what !== 'a quiet move' ? `Better: ${bSan}. ${what[0].toUpperCase()}${what.slice(1)}.` : `Better: ${bSan}.`)
    : `No quick tactic: ${what ?? 'the engine just prefers it'}.`;
  return { line: { q: 'better', text }, proof: { kind: 'quiet', fen, moves: [B] }, arrows: [], concrete: false };
}
