// Engine spot-check of the puzzle rush pack (public/puzzles/pack.json).
// The pack check (puzzle-pack.audit.ts) proves that every puzzle replays. This one asks the engine whether the
// answers are right: for puzzles picked evenly over the whole pack, at every move the solver has to find,
//   - "wrong":     the engine clearly prefers another move: more than 5 points of winning chance better, a forced
//                  checkmate the answer misses, or a faster checkmate than the answer's;
//   - "two ways":  another move is about as good as the answer (within half a pawn, or a mate just as fast),
//                  so a good move would be marked wrong. On the last move any checkmate is accepted by the
//                  rush, so a second mate there is not counted.
// A first pass uses PUZZLE_SPOT_NODES; anything it flags is looked at again with ten times as many nodes, and
// only what is still flagged then is reported.
//   PUZZLE_SPOT        how many puzzles (default 240)
//   PUZZLE_SPOT_NODES  nodes of the first pass (default 500000)
//   PUZZLE_SPOT_SKIP   skip this many puzzles first, to take another sample (default 0)
//   AUDIT_OUT          folder for the report (default: the system's temp folder + /chess-audit), file puzzle-spot.txt
// Run:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/puzzle-spot.audit.ts --silent=false
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { closeEngine, getEngine } from '../../server/coach/nodeEngine';
import { winPercent } from '../../src/core/win';
import type { PackFile, PackRow } from '../../src/rush/pack';

const file = process.env.PUZZLE_OUT || path.join(process.cwd(), 'public', 'puzzles', 'pack.json');
const COUNT = Number(process.env.PUZZLE_SPOT || 240);
const NODES = Number(process.env.PUZZLE_SPOT_NODES || 500_000);
const SKIP = Number(process.env.PUZZLE_SPOT_SKIP || 0);
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const out: string[] = [];
const say = (s: string) => { out.push(s); console.log(s); };

interface Score { cp?: number; mate?: number; win: number }
/** One number to compare two moves by: a pawn is 100, a mate is far above any material. */
const pawns = (s: Score) => (s.mate !== undefined ? (s.mate > 0 ? 100_000 - s.mate * 100 : -100_000 - s.mate * 100) : (s.cp ?? 0));
const show = (s: Score) => (s.mate !== undefined ? `mate ${s.mate}` : `${((s.cp ?? 0) / 100).toFixed(2)}`);

interface Verdict { kind: 'ok' | 'wrong' | 'two ways'; best: string; bestScore: Score; answerScore: Score; other?: string; otherScore?: Score }

/** The engine's view of one solver move: the answer against the best other move. */
async function judge(fen: string, answer: string, last: boolean, nodes: number): Promise<Verdict> {
  const engine = getEngine(process.cwd());
  const lines = await engine.analyse(fen, nodes, 3);
  const scoreOf = (l: { cp?: number; mate?: number }): Score => ({ cp: l.cp, mate: l.mate, win: winPercent(l.cp, l.mate) });
  let answerScore: Score;
  const mine = lines.find((l) => l.uci === answer);
  if (mine) answerScore = scoreOf(mine);
  else {
    // the answer is not among the engine's three: look at the position after it, from the other side
    const c = new Chess(fen);
    c.move({ from: answer.slice(0, 2), to: answer.slice(2, 4), promotion: answer[4] });
    if (c.isCheckmate()) answerScore = { mate: 1, win: 100 };
    else if (c.isDraw() || c.isStalemate()) answerScore = { cp: 0, win: 50 };
    else {
      const [reply] = await engine.analyse(c.fen(), nodes, 1);
      answerScore = { cp: reply.cp === undefined ? undefined : -reply.cp, mate: reply.mate === undefined ? undefined : -reply.mate, win: 100 - winPercent(reply.cp, reply.mate) };
    }
  }
  const others = lines.filter((l) => l.uci !== answer);
  const top = others[0];
  const best = lines[0];
  const base = { best: best.uci, bestScore: scoreOf(best), answerScore };
  if (!top) return { kind: 'ok', ...base };
  const otherScore = scoreOf(top);
  const flag = (kind: 'wrong' | 'two ways'): Verdict => ({ kind, ...base, other: top.uci, otherScore });
  if (otherScore.win - answerScore.win > 5) return flag('wrong');
  const answerMates = answerScore.mate !== undefined && answerScore.mate > 0;
  const otherMates = otherScore.mate !== undefined && otherScore.mate > 0;
  // a forced checkmate that the answer misses: the answer shown would not be the best move
  if (otherMates && !answerMates) return flag('wrong');
  if (answerMates && otherMates) {
    if (otherScore.mate! < answerScore.mate!) return flag('wrong'); // a faster checkmate than the answer's
    // a second mate just as fast. Fine only where the rush accepts any checkmate: the last move, mate in one.
    if (otherScore.mate! === answerScore.mate! && !(last && answerScore.mate === 1)) return flag('two ways');
    return { kind: 'ok', ...base };
  }
  // no mate on either side: another move within half a pawn of the answer (or better) is a second way
  if (!answerMates && answerScore.mate === undefined && otherScore.mate === undefined && pawns(otherScore) >= pawns(answerScore) - 50) return flag('two ways');
  return { kind: 'ok', ...base };
}

it('the engine agrees with the answers of a sample of the puzzle pack', async () => {
  if (!existsSync(file)) {
    console.log(`No pack at ${file}: nothing to check.`);
    return;
  }
  const pack = JSON.parse(readFileSync(file, 'utf8')) as PackFile;
  const all = pack.puzzles;
  const step = Math.max(1, Math.floor(all.length / COUNT));
  const sample: PackRow[] = [];
  for (let i = SKIP % step; i < all.length && sample.length < COUNT; i += step) sample.push(all[i]);

  const flagged: string[] = [];
  let moves = 0;
  let wrong = 0;
  let twoWays = 0;
  const byTheme = new Map<string, number>();
  try {
    for (const [id, fen, line, rating, themes] of sample) {
      const theme = themes.split(' ')[0];
      byTheme.set(theme, (byTheme.get(theme) ?? 0) + 1);
      const uci = line.split(' ');
      const c = new Chess(fen);
      c.move({ from: uci[0].slice(0, 2), to: uci[0].slice(2, 4), promotion: uci[0][4] }); // their move, which sets the puzzle
      for (let i = 1; i < uci.length; i++) {
        const mineToMove = i % 2 === 1;
        if (mineToMove) {
          moves++;
          const last = i >= uci.length - 2;
          let v = await judge(c.fen(), uci[i], last, NODES);
          if (v.kind !== 'ok') v = await judge(c.fen(), uci[i], last, NODES * 10); // look again, ten times as long
          if (v.kind !== 'ok') {
            if (v.kind === 'wrong') wrong++; else twoWays++;
            flagged.push(`${v.kind.toUpperCase().padEnd(8)} ${id} (rating ${rating}, ${themes}) move ${Math.ceil(i / 2)}: answer ${uci[i]} [${show(v.answerScore)}], engine ${v.other} [${show(v.otherScore!)}]  ${c.fen()}`);
          }
        }
        c.move({ from: uci[i].slice(0, 2), to: uci[i].slice(2, 4), promotion: uci[i][4] });
      }
    }
  } finally {
    closeEngine();
  }

  say(`Puzzle spot-check: ${sample.length} of ${all.length} puzzles, ${moves} moves to find, first pass ${NODES} nodes, second look ${NODES * 10}.`);
  say(`Kinds in the sample: ${[...byTheme.entries()].map(([k, n]) => `${k} ${n}`).join(', ')}`);
  say(`Answers the engine calls wrong: ${wrong}. Moves with a second way just as good: ${twoWays}.`);
  for (const f of flagged) say(f);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'puzzle-spot.txt'), out.join('\n'));
  expect(wrong, 'answers the engine calls wrong').toBe(0);
});
