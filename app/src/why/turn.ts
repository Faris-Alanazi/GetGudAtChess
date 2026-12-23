// The three questions on the card after THEIR move. The card speaks to the player about the position he now faces
// (him to move), never in the opponent's voice:
//   Threat?  what they threaten now (the null-move look), and the traps against his natural replies: taking back,
//            taking an undefended piece, a safe check ("If you take back with Nxe4, ...d5 forks your bishop and knight").
//   Chance?  his checks, captures and attacks the engine proves, with the idea in words; "Bxf7+ first: ..." when the
//            move order is the point.
//   Better?  his best move, with one short reason.
// Every sentence keeps a proof (WhyProof) and stands on the engine's lines and the board only; when unsure, it says
// less. The card after HIS move is explainWhy (why.ts); explainCard picks the right one.
import type { PieceSymbol } from 'chess.js';
import type { EngineLine } from '../contracts/types';
import { load, nullMoveFen, playUci } from '../core/board';
import { THREAT } from '../ui/hints/threat';
import { other, settleLine, WINDOW, type Side } from '../core/line';
import { motifOf, motifSquares, motifVerb, motifWords, PIECE_NAME, type Motif } from './motif';
import {
  ABOUT_SAME, after, arrow, explainWhy, gainWords, san, SURE, sureThreat, WHY_NODES, wins,
  type Look, type Why, type WhyArrow, type WhyInput, type WhyLine, type WhyProof, type WhyView,
} from './why';

const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** A move he would naturally think of first, and how it reads in a sentence. */
export interface Natural { uci: string; how: 'takeback' | 'take' | 'check'; captured?: PieceSymbol }

/**
 * At most three natural moves, in the order he would think of them: taking back the piece that just took (the
 * cheapest taker first), taking a piece of theirs that nothing defends, then a check to a square they do not attack.
 */
export function naturalMoves(fen: string, prev?: { fen: string; uci: string }): Natural[] {
  const c = load(fen);
  if (!c) return [];
  const O = other(c.turn() as Side);
  const legal = c.moves({ verbose: true });
  const out: Natural[] = [];
  const seen = new Set<string>();
  const add = (m: (typeof legal)[number], how: Natural['how']) => {
    const u = m.from + m.to + (m.promotion ?? '');
    if (seen.has(u) || out.length >= 3) return;
    seen.add(u);
    out.push({ uci: u, how, ...(m.captured ? { captured: m.captured } : {}) });
  };
  let back: string | null = null;
  if (prev) {
    const pc = load(prev.fen);
    const pm = pc && playUci(pc, prev.uci);
    if (pm?.captured) back = pm.to;
  }
  if (back) for (const m of legal.filter((x) => x.to === back && x.captured).sort((a, b) => VAL[a.piece] - VAL[b.piece]).slice(0, 2)) add(m, 'takeback');
  for (const m of legal.filter((x) => x.captured && x.to !== back && c.attackers(x.to, O).length === 0).sort((a, b) => VAL[b.captured!] - VAL[a.captured!])) add(m, 'take');
  for (const m of legal.filter((x) => !x.captured && x.san.includes('+'))) {
    const c2 = load(fen)!;
    playUci(c2, m.from + m.to + (m.promotion ?? ''));
    if (c2.attackers(m.to, O).length === 0) add(m, 'check');
  }
  return out;
}

/** Their reply to his natural move, with what it does: the proof of a trap. */
export interface Trap {
  natural: Natural;
  /** His natural move and their engine line after it (their moves first), scores from their side. */
  reply: EngineLine;
  motif: Motif | null;
  text: string;
  proof: WhyProof;
  view: WhyView;
}

/** An engine line of his (from the root look) seen from their side after his first move. */
function theirLine(l: EngineLine): EngineLine {
  return {
    uci: l.pv[1], san: '', pv: l.pv.slice(1), win: 100 - l.win, depth: l.depth,
    ...(l.cp !== undefined ? { cp: -l.cp } : {}), ...(l.mate !== undefined ? { mate: -l.mate } : {}),
  };
}

const howWords = (n: Natural, nSan: string): string => (n.how === 'takeback' ? `take back with ${nSan}`
  : n.how === 'take' ? `take the ${PIECE_NAME[n.captured!]} with ${nSan}` : `give check with ${nSan}`);

/**
 * The first natural move (not the best one) that walks into something: a mate, a tactic whose shape the board proves
 * and whose line wins material back (and the move is at least ABOUT_SAME points worse than the best), or a plain loss
 * of material at least as sure as a threat (THREAT.minGain + SURE points, as the null-move look).
 */
export async function findTrap(fen: string, best: EngineLine, root: EngineLine[], prev: WhyInput['prev'], look: Look, nodes: number): Promise<Trap | null> {
  const c = load(fen);
  if (!c) return null;
  const S = c.turn() as Side;
  const O = other(S);
  const their = (s: string) => (O === 'b' ? `...${s}` : s);
  const bestMated = best.mate !== undefined && best.mate < 0;
  const bestEv = settleLine(fen, best.pv);
  const bestNet = !bestEv ? 0 : bestEv.winner === S ? bestEv.net : -bestEv.net;
  for (const n of naturalMoves(fen, prev)) {
    if (n.uci === best.uci) continue;
    const fenN = after(fen, n.uci);
    if (!fenN || load(fenN)!.moves().length === 0) continue;
    const inRoot = root.find((l) => l.uci === n.uci && l.pv.length >= 2);
    const reply = inRoot ? theirLine(inRoot) : (await look(fenN, { nodes: Math.max(1, Math.round(nodes / 2)), multipv: 1 }))[0];
    if (!reply) continue;
    const nSan = san(fen, n.uci);
    const rSan = their(san(fenN, reply.uci, reply.san));
    const how = howWords(n, nSan);
    const view: WhyView = { on: 'afterTry', fen: fenN, arrows: [arrow(reply.uci, 'red', 'afterTry')], move: n.uci, label: `If you play ${nSan}` };
    const base = { kind: 'trap' as const, fen, moves: [n.uci, ...reply.pv], winner: O };
    if (reply.mate !== undefined && reply.mate > 0 && !bestMated) {
      const text = reply.mate === 1 ? `If you ${how}, ${rSan} is checkmate.` : `If you ${how}, ${rSan} forces mate.`;
      return { natural: n, reply, motif: null, text, proof: { ...base, mate: reply.mate }, view };
    }
    const loss = best.win - (100 - reply.win);
    if (loss < ABOUT_SAME) continue;
    // a tactic: the board proves its shape, and the line after his move wins material back
    const back = wins(O, fenN, reply.pv, reply, O);
    const mo = back && back.kind === 'material' ? motifOf(fenN, reply.uci, reply.pv.slice(1)) : null;
    if (mo) {
      return {
        natural: n, reply, motif: mo, text: `If you ${how}, ${rSan} ${motifWords(mo, 'your')}.`,
        proof: { ...base, net: back!.net, motif: mo.kind, motifAt: 1 }, view: { ...view, marks: motifSquares(mo) },
      };
    }
    // a plain loss, as sure as a threat
    if (loss >= THREAT.minGain + SURE) {
      const ev = wins(O, fen, [n.uci, ...reply.pv], reply, O, WINDOW + 1);
      if (ev && bestNet + ev.net >= 1) {
        const what = ev.kind === 'promote' ? `makes ${gainWords(ev)}` : `wins ${gainWords(ev)}`;
        return { natural: n, reply, motif: null, text: `If you ${how}, ${rSan} ${what}.`, proof: { ...base, net: ev.net }, view };
      }
    }
  }
  return null;
}

/**
 * "Bxf7+ first: after ...Kxf7, Nxe4 takes the knight, and ...d5 no longer forks." The best move's line plays the
 * trapped natural move one move later, and there their reply no longer has the shape it had (or cannot be played).
 */
export function firstIdea(fen: string, best: EngineLine, trap: Trap): { text: string; proof: WhyProof; nSan: string } | null {
  if (!trap.motif || best.pv[2] !== trap.natural.uci || best.uci === trap.natural.uci) return null;
  const c = load(fen);
  if (!c) return null;
  const O = other(c.turn() as Side);
  const their = (s: string) => (O === 'b' ? `...${s}` : s);
  const fenB = after(fen, best.uci);
  const fen1 = fenB && after(fenB, best.pv[1]);
  if (!fenB || !fen1) return null;
  const cN = load(fen1)!;
  const n = playUci(cN, trap.natural.uci);
  if (!n) return null;
  const posK = cN.fen();
  const again = motifOf(posK, trap.reply.uci, 'any');
  if (again && again.kind === trap.motif.kind) return null;
  const bSan = san(fen, best.uci, best.san);
  const r1 = their(san(fenB, best.pv[1]));
  const nSan = san(fen1, trap.natural.uci);
  const rSan = their(san(trap.view.fen, trap.reply.uci));
  const forced = load(fenB)!.moves().length === 1;
  const then = n.captured ? `${nSan} takes the ${PIECE_NAME[n.captured]}` : `${nSan} comes`;
  const text = forced
    ? `${bSan} first: ${r1} is forced, then ${then}, and ${rSan} no longer ${motifVerb(trap.motif)}.`
    : `${bSan} first: after ${r1}, ${then}, and ${rSan} no longer ${motifVerb(trap.motif)}.`;
  return { text, nSan, proof: { kind: 'first', fen, moves: [...best.pv.slice(0, 3), trap.reply.uci], winner: c.turn() as Side, motif: trap.motif.kind, motifAt: 3 } };
}

/** What they threaten now: their best move were it their turn again (the null-move look), when it is sure and wins. */
async function threatNow(fen: string, best: EngineLine, look: Look, nodes: number, O: Side): Promise<{ line: WhyLine; proof: WhyProof; view: WhyView; tSan: string } | null> {
  const nul = nullMoveFen(fen);
  if (!nul) return null;
  const th = (await look(nul, { nodes, multipv: 1 }))[0];
  if (!th || !sureThreat({ realWin: 100 - best.win, nullWin: th.win, nullMate: th.mate })) return null;
  const tSan = (O === 'b' ? '...' : '') + san(nul, th.uci, th.san);
  let tail: string | null = null;
  let mo: Motif | null = null;
  let net: number | undefined;
  if (th.mate !== undefined && th.mate > 0) tail = th.mate === 1 ? ', which would be checkmate' : ', which would force mate';
  else {
    const ev = wins(O, nul, th.pv, th, O);
    if (ev) {
      net = ev.net;
      mo = ev.kind === 'material' ? motifOf(nul, th.uci, th.pv.slice(1)) : null;
      tail = ev.kind === 'promote' ? `, which would make ${gainWords(ev)}`
        : mo ? `, which ${motifWords(mo, 'your', true)} and win ${gainWords(ev)}` : `, which would win ${gainWords(ev)}`;
    }
  }
  if (tail === null) return null;
  return {
    tSan,
    line: { q: 'threat', text: `They threaten ${tSan}${tail}.` },
    proof: { kind: 'threat_now', fen: nul, moves: th.pv, winner: O, ...(th.mate !== undefined ? { mate: th.mate } : {}), ...(net !== undefined ? { net } : {}), ...(mo ? { motif: mo.kind, motifAt: 0 } : {}) },
    view: { on: 'before', fen, arrows: [arrow(th.uci, 'red', 'before')] },
  };
}

/** The card after their move: `input.fen` is the position he faces (him to move), `input.prev` their move. */
export async function explainTurn(input: WhyInput, look: Look, opts: { nodes?: number } = {}): Promise<Why | null> {
  const nodes = opts.nodes ?? WHY_NODES;
  const fen = input.fen;
  const board = load(fen);
  if (!board || board.moves().length === 0) return null;
  const S = board.turn() as Side;
  const O = other(S);
  const root = await look(fen, { nodes, multipv: 2 });
  const best = root[0];
  if (!best) return null;
  const B = best.uci;
  const bSan = san(fen, B, best.san);

  // the best move's own facts (mate, material and its motif, a take-back, a threat it stops or makes, a quiet fact)
  const base = await explainWhy({ fen, mine: true, ...(input.prev ? { prev: input.prev } : {}) }, look, { nodes });
  const now = await threatNow(fen, best, look, nodes, O);
  const trap = await findTrap(fen, best, root, input.prev, look, nodes);
  const first = trap ? firstIdea(fen, best, trap) : null;

  const lines: WhyLine[] = [];
  const proofs: WhyProof[] = [];
  const views: WhyView[] = [];
  const arrows: WhyArrow[] = [arrow(B, 'green', 'before')];
  const put = (line: WhyLine, proof: WhyProof, view: WhyView) => {
    lines.push(line); proofs.push(proof); views.push(view); arrows.push(...view.arrows);
  };
  const blueB = arrow(B, 'blue', 'before');

  // Threat?: what they threaten now, then the trap against his natural move
  if (now) put(now.line, now.proof, now.view);
  if (trap) put({ q: 'threat', text: trap.text }, trap.proof, trap.view);

  // Chance?: the move order when it is the point, else the best move's own tactic
  let reason: string | null = null;
  if (first) {
    put({ q: 'chance', text: first.text }, first.proof, { on: 'before', fen, arrows: [blueB] });
    reason = `Best: ${bSan} first, then ${first.nSan}.`;
  }
  base?.lines.forEach((l, i) => {
    const proof = base.proofs[i];
    const view = base.views[i];
    if (l.q === 'chance' && !first) {
      // "It also threatens ...": the sentence that named the move went to Better?, so this one names it
      const text = l.text.startsWith('It also ') && !lines.some((x) => x.text.includes(bSan)) ? `${bSan} ${l.text.slice(8)}` : l.text;
      put({ ...l, text }, proof, view.on === 'before' ? { on: 'before', fen, arrows: [blueB, ...view.arrows.filter((a) => a.tone === 'blue')] } : view);
      // the reason for Better?: the same fact in a few words ("Best: Nxe5, it wins a knight.")
      if (!reason && l.text.startsWith(`${bSan} `)) reason = proof.kind === 'mate' ? `Best: ${bSan}.` : `Best: ${bSan}, it ${l.text.slice(bSan.length + 1)}`;
    } else if (l.q === 'threat' && proof.kind === 'stops' && !reason) {
      const tSan = (O === 'b' ? '...' : '') + san(proof.fen, proof.moves[0]);
      reason = `Best: ${bSan}, it stops ${tSan}.`;
      // their threat itself is said in Threat? (from the same null-move look), unless that look said nothing
      if (!now) put({ q: 'threat', text: `They threaten ${tSan}.` }, { ...proof, kind: 'threat_now' }, { on: 'before', fen, arrows: view.arrows.filter((a) => a.tone === 'red') });
    } else if (l.q === 'better' && proof.kind === 'quiet' && !reason) {
      reason = `Best: ${bSan}. ${l.text}`;
    }
  });
  put({ q: 'better', text: reason ?? `Best: ${bSan}.` }, { kind: 'quiet', fen, moves: [B] }, { on: 'before', fen, arrows: [arrow(B, 'green', 'before')] });
  return { best: B, lines, arrows, proofs, views };
}

/**
 * The card for one move of a game: after THEIR move (`input.turn`), the position he faces; after HIS move, what his
 * move did. When his move was the best one and its point is the move order, the card says so in the same words as
 * the card before it ("Bxf7+ first: ...").
 */
export async function explainCard(input: WhyInput, look: Look, opts: { nodes?: number } = {}): Promise<Why | null> {
  if (input.turn) return explainTurn(input, look, opts);
  const why = await explainWhy(input, look, opts);
  if (!why || !input.played || input.played !== why.best || input.mine === false) return why;
  const nodes = opts.nodes ?? WHY_NODES;
  const root = await look(input.fen, { nodes, multipv: 2 });
  const best = root[0];
  if (!best || best.uci !== why.best) return why;
  const trap = await findTrap(input.fen, best, root, input.prev, look, nodes);
  const first = trap ? firstIdea(input.fen, best, trap) : null;
  if (!first) return why;
  const i = why.lines.findIndex((l) => l.q === 'chance');
  const view: WhyView = { on: 'before', fen: input.fen, arrows: [arrow(best.uci, 'blue', 'before')] };
  const lines = [...why.lines];
  const proofs = [...why.proofs];
  const views = [...why.views];
  if (i >= 0) {
    lines[i] = { q: 'chance', text: first.text };
    proofs[i] = first.proof;
    views[i] = view;
  } else {
    lines.push({ q: 'chance', text: first.text });
    proofs.push(first.proof);
    views.push(view);
  }
  return { ...why, lines, proofs, views };
}
