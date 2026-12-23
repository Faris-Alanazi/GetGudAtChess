// The proof run for the weak spots (src/core/spots.ts): every costly move of the saved games gets its precise
// kind, and each kind's claim is checked again here on the board, independently of the code that named it.
// No engine: it reads the saved analyses only. It writes counts, shares and examples to read through.
//   AUDIT_OUT    folder for the report (default: the system's temp folder + /chess-audit)
//   AUDIT_DATA   the saved-data folder to read (default: <app>/local-data)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chess, type Move, type Square } from 'chess.js';
import type { GameAnalysis, GameRecord, MoveRecord, SpotId } from '../../src/contracts/types';
import { captureGain } from '../../src/core/trade';
import { nullMoveFen } from '../../src/core/board';
import { spotOfMove } from '../../src/core/spots';
import { explainMove } from '../../src/core/why';
import { eligibleGames } from '../../src/eval/matrix';
import { SPOTS, SPOT_ORDER, isSpotId, spotCoachLabel } from '../../src/eval/spots';

const appRoot = process.cwd();
const dataDir = process.env.AUDIT_DATA || path.join(appRoot, 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const EXAMPLES = Number(process.env.AUDIT_EXAMPLES || 10);

function readAll<T>(collection: string): T[] {
  const dir = path.join(dataDir, collection);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}

/** Plays a line as far as it is legal. */
function play(fen: string, ucis: string[], max = 12): Move[] {
  const c = new Chess(fen);
  const out: Move[] = [];
  for (const u of ucis.slice(0, max)) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined })); } catch { break; }
  }
  return out;
}
const san = (moves: Move[], n = 7) => moves.slice(0, n).map((m) => m.san).join(' ');
/** The square the captured piece stood on (a pawn taken in passing stands beside the square the capture lands on). */
const takenOn = (m: Move): string => (m.flags.includes('e') ? m.to[0] + m.from[1] : m.to);

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const uciOf = (m: Move) => m.from + m.to + (m.promotion ?? '');

/** The player's move and the engine's answer to it, as far as the explanation looks (9 half-moves, and a last capture gets its answer). */
function lineOf(m: MoveRecord): Move[] {
  const all = play(m.fenBefore, [m.uci, ...(m.refutation ?? [])], 13);
  let end = Math.min(all.length, 9);
  while (end < all.length && all[end - 1].captured) end++;
  return all.slice(0, end);
}

/**
 * The captures against the player on a square where the player comes out behind. Counted here in the simplest way, on purpose
 * differently from the code that is being checked: everything taken on that square in the line, the player's minus the opponent's.
 */
function losses(line: Move[]): Move[] {
  const net = (sq: string) => line.reduce((n, x) => (x.captured && x.to === sq ? n + (x.color === line[0].color ? 1 : -1) * VALUE[x.captured] : n), 0);
  return line.filter((x, k) => k >= 1 && x.color !== line[0].color && !!x.captured && net(x.to) <= -1);
}

/** How many pieces of the other side the piece that just moved attacks: the king, a piece worth more, or one nothing protects. */
function forkTargets(afterFen: string, moved: Move): number {
  const c = new Chess(afterFen);
  const me = moved.color;
  const them = me === 'w' ? 'b' : 'w';
  const piece = moved.promotion ?? moved.piece;
  let n = 0;
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== them) continue;
    if (!c.attackers(p.square, me).includes(moved.to)) continue;
    if (p.type === 'k' || VALUE[p.type] > VALUE[piece] || c.attackers(p.square, them).length === 0) n++;
  }
  return n;
}

/** The claim of a kind, checked again on the board. Returns what is wrong, or '' when it holds. */
function recheck(spot: SpotId, m: MoveRecord): string {
  const reply = play(m.fenAfter, m.refutation ?? []);
  const best = play(m.fenBefore, m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : []));
  const his = play(m.fenBefore, [m.uci])[0];
  if (!his) return 'the move itself is not legal';
  const line = lineOf(m);
  const lost = losses(line);
  const flipped = nullMoveFen(m.fenBefore);
  /** Could this capture be played straight after the player's move, at a gain? */
  const atOnce = (x: Move) => captureGain(m.fenAfter, uciOf(x)) >= 1;
  /** Is this capture a legal move straight after the player's move? */
  const legalNow = (x: Move) => play(m.fenAfter, [uciOf(x)]).length === 1;
  /** Did this capture already win material before the player's move? */
  const before = (x: Move) => !!flipped && captureGain(flipped, uciOf(x)) >= 1;
  const sameVictim = !!his.captured && !!best[0]?.captured && takenOn(his) === takenOn(best[0]);
  switch (spot) {
    case 'safe.into_take':
      return lost.some((x) => takenOn(x) === his.to && legalNow(x)) ? '' : 'the piece that moved is not taken at a loss where it stands';
    case 'threat.ignored':
      return lost.some((x) => takenOn(x) !== his.to && before(x)) ? '' : 'no capture that already won material before the move takes a piece at a loss';
    case 'safe.exposed':
      return lost.some((x) => takenOn(x) !== his.to && legalNow(x) && !before(x)) ? '' : 'no other piece can be taken at a loss that could not be taken before';
    case 'safe.mate':
      return reply.some((x, k) => k % 2 === 0 && x.san.endsWith('#')) ? '' : 'the line does not end in checkmate by the other side';
    case 'chance.mate':
      return best.some((x, k) => k % 2 === 0 && x.san.endsWith('#')) ? '' : 'the best line does not end in checkmate';
    case 'safe.fork':
      return reply[0] && forkTargets(reply[0].after, reply[0]) >= 2 ? '' : 'the reply does not attack two pieces';
    case 'chance.fork':
      return best[0] && forkTargets(best[0].after, best[0]) >= 2 ? '' : 'the best move does not attack two pieces';
    case 'safe.check':
      if (!reply[0]?.san.includes('+')) return 'the reply is not a check';
      return lost[0] && atOnce(lost[0]) ? 'the piece could be taken at once: the check is not the reason' : '';
    case 'chance.wrong_piece':
      return sameVictim ? '' : 'the move and the best move do not take the same piece';
    case 'chance.check':
      return best[0]?.san.includes('+') ? '' : 'the best move is not a check';
    case 'chance.free_piece': {
      const b = best[0];
      if (!b?.captured) return 'the best move is not a capture';
      const c = new Chess(m.fenBefore);
      const sq = takenOn(b) as Square;
      if (sameVictim) return 'the player took that very piece';
      return c.attackers(sq, b.color === 'w' ? 'b' : 'w').length === 0 ? '' : 'the piece is protected';
    }
    case 'chance.trade':
      if (sameVictim) return 'the player took that very piece';
      return best[0]?.captured ? '' : 'the best move is not a capture';
    case 'chance.attack':
      return best[0] && !best[0].captured && !best[0].san.includes('+') ? '' : 'the best move is a capture or a check';
    case 'safe.trapped':
      if (!(reply[0] && !reply[0].captured && !reply[0].san.includes('+'))) return 'the reply is a capture or a check';
      return lost[0] && atOnce(lost[0]) ? 'the piece could be taken at once: the attack is not the reason' : '';
    case 'safe.guard_taken':
      return reply[0]?.captured ? '' : 'the reply is not a capture';
    case 'safe.pawn_through':
      return reply.some((x, k) => k % 2 === 0 && !!x.promotion) ? '' : 'no pawn of theirs is promoted in the line';
    default:
      return '';
  }
}

describe('weak spots: every costly move in the saved games', () => {
  it('gets a kind, and the kind holds on the board', () => {
    const games = readAll<GameRecord>('games');
    const analyses: Record<string, GameAnalysis> = {};
    for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
    const counted = eligibleGames(games, analyses, 'all');
    const stat = new Map<SpotId, { n: number; cost: number; examples: string[] }>();
    const faults: string[] = [];
    let total = 0;
    let totalCost = 0;
    for (const g of [...counted].sort((a, b) => b.playedAt - a.playedAt)) {
      const a = analyses[g.id];
      for (const e of a.ledger) {
        const m = a.moves.find((x) => x.ply === e.ply);
        if (!m) { faults.push(`${e.id}: no saved move for this costly move`); continue; }
        const spot = spotOfMove(m);
        total++;
        totalCost += e.cost;
        if (!isSpotId(spot)) { faults.push(`${e.id}: unknown kind ${String(spot)}`); continue; }
        const wrong = recheck(spot, m);
        if (wrong) faults.push(`${e.id} [${spot}] ${wrong} | ${m.fenBefore} | played ${m.san}`);
        const s = stat.get(spot) ?? { n: 0, cost: 0, examples: [] };
        s.n++;
        s.cost += e.cost;
        if (s.examples.length < EXAMPLES) {
          const why = explainMove({ fenBefore: m.fenBefore, uci: m.uci, refutation: m.refutation, bestLine: m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : undefined), mine: true });
          s.examples.push([
            `   ${e.id}  move ${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san}  (lost ${Math.round(e.cost)}; old cause: ${e.cause})`,
            `     ${m.fenBefore}`,
            `     punished by: ${san(play(m.fenAfter, m.refutation ?? [])) || '-'}   |   best: ${san(play(m.fenBefore, m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : []))) || '-'}`,
            `     WHY: ${why?.summary ?? '(no engine line)'}`,
          ].join('\n'));
        }
        stat.set(spot, s);
      }
    }
    const rows = SPOT_ORDER.filter((id) => stat.has(id)).sort((x, y) => stat.get(y)!.cost - stat.get(x)!.cost);
    const lines = [
      `counted games: ${counted.length}; costly moves: ${total}; winning-chance points lost: ${Math.round(totalCost)}`,
      '',
      '   n   per game  share  kind',
      ...rows.map((id) => {
        const s = stat.get(id)!;
        return `${String(s.n).padStart(5)}  ${(s.cost / counted.length).toFixed(1).padStart(7)}  ${((100 * s.cost) / totalCost).toFixed(1).padStart(5)}%  ${SPOTS[id].named ? ' ' : '~'} ${spotCoachLabel(id)}  [${id}]`;
      }),
      '',
      '(~ = no pattern to see: only the engine\'s line, or a calm weaker move)',
      '',
      `faults: ${faults.length}`,
      ...faults.slice(0, 60),
      '',
      ...rows.flatMap((id) => [`=== ${spotCoachLabel(id)}  [${id}]  (${stat.get(id)!.n})`, ...stat.get(id)!.examples, '']),
    ];
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'spots.txt'), lines.join('\n'));
    expect(total).toBeGreaterThan(0);
    expect(faults).toEqual([]);
  });
});
