// Engine audit of the openings course (src/course/lines.ts).
// For each of THE PLAYER'S moves in every line of every opening: one engine (Stockfish Lite, one thread, 1,000,000
// nodes, one line) on the position before and after the move. The cost of a move is the player's winning chance
// before minus his winning chance after (the after-position is from the opponent's view, so 100 minus it).
// A move that costs more than 2 points is listed as doubtful; more than 4 fails the check.
// A second part prints the engine's view of positions that the ideas' words describe ("You are winning").
// A third part looks deeper (4,000,000 nodes) where the course move and the player's usual move (or the engine's
// first choice) differ, because one look at 1,000,000 nodes moves by a few points from run to run.
// The table goes to the console and to a file (vitest may hide the console of a passing test):
//   AUDIT_OUT  folder for the report (default: the system's temp folder + /chess-audit), file course.txt
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/course.audit.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { closeEngine, getEngine } from '../../server/coach/nodeEngine';
import { winPercent } from '../../src/core/win';
import { OPENINGS } from '../../src/course/lines';
import { pliesOf, moveLabel } from '../../src/course/trainer';

const NODES = 1_000_000;
const DEEP_NODES = 4_000_000;
const DOUBT = 2;
const LIMIT = 4;
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const out: string[] = [];
const say = (s: string) => { out.push(s); console.log(s); };

const cache = new Map<string, { win: number; best: string }>();
/** Winning chance (0..100) of the side to move, and the engine's move. */
async function look(fen: string, nodes = NODES): Promise<{ win: number; best: string }> {
  const key = `${nodes} ${fen.split(' ').slice(0, 4).join(' ')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const chess = new Chess(fen);
  let r: { win: number; best: string };
  if (chess.isCheckmate()) r = { win: 0, best: '' };
  else if (chess.isDraw() || chess.isStalemate()) r = { win: 50, best: '' };
  else {
    const [best] = await getEngine(process.cwd()).analyse(fen, nodes, 1);
    let san = best.uci;
    try { san = new Chess(fen).move({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), promotion: best.uci[4] }).san; } catch { /* keep the uci */ }
    r = { win: winPercent(best.cp, best.mate), best: san };
  }
  cache.set(key, r);
  return r;
}

interface Row { where: string; move: string; best: string; before: number; after: number; cost: number }

it('none of the player\'s moves in the course loses more than 4 points of winning chance', async () => {
  const rows: Row[] = [];
  const seen = new Set<string>();
  try {
    for (const o of OPENINGS) {
      say(`\n${o.title} (you play ${o.side})`);
      for (const l of o.lines) {
        for (const p of pliesOf(l)) {
          if (!p.mine) continue;
          const key = `${p.fenBefore.split(' ').slice(0, 4).join(' ')}|${p.uci}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const before = await look(p.fenBefore);
          const after = 100 - (await look(p.fenAfter)).win;
          const row = { where: l.id, move: `${moveLabel(p.ply)}${p.san}`, best: before.best, before: before.win, after, cost: before.win - after };
          rows.push(row);
          const flag = row.cost > LIMIT ? '  OVER' : row.cost > DOUBT ? '  doubt' : '';
          say(`  ${row.where.padEnd(22)} ${row.move.padEnd(10)} engine ${row.best.padEnd(7)} before ${row.before.toFixed(1).padStart(5)}  after ${after.toFixed(1).padStart(5)}  cost ${row.cost.toFixed(1).padStart(5)}${flag}`);
        }
      }
    }

    // ---- positions the ideas describe (White's winning chance after the last move) ----
    const claims: { says: string; moves: string }[] = [
      { says: 'ponziani-dxc3: "Take the knight. You are winning."', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 dxc3 exf6' },
      { says: 'ponziani-bb6-na5: "Hit it: the knight has no safe square."', moves: 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb6 d5 Na5 b4' },
      { says: 'ponziani-ne4: 6.Qe2, the course move', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Ne4 Qe2' },
      { says: 'ponziani-ne4: 6.cxd4, the move he played', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Ne4 cxd4' },
      { says: 'ponziani-nxe4: 5.Bd3, the course move', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 Bd3' },
      { says: 'ponziani-nxe4: 5.d5, the move he played', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 d5' },
      { says: 'ponziani-bc5-bb4: 7.exd5, the course move', moves: 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5' },
      { says: 'ponziani-bc5-bb4: 7.e5, the move he played', moves: 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb4+ Nc3 d5 e5' },
      { says: 'caro: 3...dxe4 against 3.Nc3, the course move', moves: 'e4 c6 d4 d5 Nc3 dxe4' },
      { says: 'caro: 3...Nf6 against 3.Nc3, the move he played', moves: 'e4 c6 d4 d5 Nc3 Nf6' },
      { says: 'caro: 3...c5 against 3.Nd2, the move he played', moves: 'e4 c6 d4 d5 Nd2 c5' },
      { says: 'caro: 4...Nf6 against 4.Bb3, the course move', moves: 'e4 c6 Bc4 d5 exd5 cxd5 Bb3 Nf6' },
      { says: 'caro: 4...e5 against 4.Bb3, the move he played', moves: 'e4 c6 Bc4 d5 exd5 cxd5 Bb3 e5' },
      { says: 'caro: 3...Bg4 against 3.Nc3 (Two Knights), the course move', moves: 'e4 c6 Nf3 d5 Nc3 Bg4' },
      { says: 'caro: 3...d4 against 3.Nc3 (Two Knights), the move he played', moves: 'e4 c6 Nf3 d5 Nc3 d4' },
    ];
    say('\nPositions the ideas describe (White\'s winning chance after the last move):');
    for (const c of claims) {
      const chess = new Chess();
      for (const san of c.moves.split(' ')) chess.move(san);
      const sideWin = (await look(chess.fen())).win;
      const white = chess.turn() === 'w' ? sideWin : 100 - sideWin;
      say(`  White ${white.toFixed(1).padStart(5)}  ${c.says}`);
    }

    // ---- deeper: the course move against the other move, White's winning chance after each ----
    const pairs: { where: string; before: string; course: string; other: string; who: string }[] = [
      { where: 'caro 3.Nc3', before: 'e4 c6 d4 d5 Nc3', course: 'dxe4', other: 'Nf6', who: 'his move' },
      { where: 'caro 3.Nd2', before: 'e4 c6 d4 d5 Nd2', course: 'dxe4', other: 'c5', who: 'his move' },
      { where: 'caro two knights 3.Nc3', before: 'e4 c6 Nf3 d5 Nc3', course: 'Bg4', other: 'd4', who: 'his move' },
      { where: 'caro 2.Bc4 4.Bb3', before: 'e4 c6 Bc4 d5 exd5 cxd5 Bb3', course: 'Nf6', other: 'e5', who: 'his move' },
      { where: 'caro adv 5.Bb5', before: 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Bb5', course: 'e6', other: 'Bf5', who: 'his move' },
      { where: 'caro exch 5.Nf3', before: 'e4 c6 d4 d5 exd5 cxd5 Nc3 Nf6 Nf3', course: 'Bg4', other: 'Bf5', who: 'his move' },
      { where: 'caro 2.Nf3 5.d4', before: 'e4 c6 Nf3 d5 exd5 cxd5 Nc3 Nc6 d4', course: 'a6', other: 'Bg4', who: 'other' },
      { where: 'caro adv 4.c3 5.Nf3', before: 'e4 c6 d4 d5 e5 c5 c3 Nc6 Nf3', course: 'cxd4', other: 'Bg4', who: 'his move' },
      { where: 'ponziani 5...Ne4', before: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 exd4 e5 Ne4', course: 'Qe2', other: 'cxd4', who: 'his move' },
      { where: 'ponziani 4...Nxe4', before: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4', course: 'Bd3', other: 'd5', who: 'his move' },
      { where: 'ponziani 6...d5', before: 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb4+ Nc3 d5', course: 'exd5', other: 'e5', who: 'his move' },
      { where: 'ponziani 5...Bb4+', before: 'e4 e5 Nf3 Nc6 c3 Bc5 d4 exd4 cxd4 Bb4+', course: 'Nc3', other: 'Bd2', who: 'his move' },
    ];
    const whiteAfter = async (moves: string[]): Promise<number> => {
      const chess = new Chess();
      for (const san of moves) chess.move(san);
      const sideWin = (await look(chess.fen(), DEEP_NODES)).win;
      return chess.turn() === 'w' ? sideWin : 100 - sideWin;
    };
    say(`\nDeeper look (${DEEP_NODES} nodes): White's winning chance after the course move and after the other move:`);
    for (const p of pairs) {
      const base = p.before.split(' ');
      const a = await whiteAfter([...base, p.course]);
      const b = await whiteAfter([...base, p.other]);
      const gap = base.length % 2 === 1 ? b - a : a - b; // how much better the course move is for the player
      say(`  ${p.where.padEnd(24)} course ${p.course.padEnd(5)} ${a.toFixed(1).padStart(5)}   ${p.who} ${p.other.padEnd(5)} ${b.toFixed(1).padStart(5)}   course better by ${gap.toFixed(1)}`);
    }
  } finally {
    closeEngine();
  }

  const bad = rows.filter((r) => r.cost > LIMIT).sort((a, b) => b.cost - a.cost);
  const doubt = rows.filter((r) => r.cost > DOUBT && r.cost <= LIMIT).sort((a, b) => b.cost - a.cost);
  say(`\nSUMMARY: ${rows.length} of the player's moves checked at ${NODES} nodes. Over ${LIMIT}: ${bad.length}. Between ${DOUBT} and ${LIMIT}: ${doubt.length}.`);
  for (const r of bad) say(`  OVER ${LIMIT}: ${r.where} ${r.move} cost ${r.cost.toFixed(1)} (engine: ${r.best})`);
  for (const r of doubt) say(`  doubt: ${r.where} ${r.move} cost ${r.cost.toFixed(1)} (engine: ${r.best})`);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'course.txt'), out.join('\n') + '\n');
  expect(bad.map((r) => `${r.where} ${r.move} ${r.cost.toFixed(1)}`)).toEqual([]);
});
