// The openings course: his answers after the replies named "or ...", which `course-tool.mjs check` does not see.
//   node scripts/course-or.mjs <opening id> [--engines 3] [--out file.md]     e.g. node scripts/course-or.mjs alapin
//   node scripts/course-or.mjs <opening id> --count                           only how many there are, without the engine
// A move of the other side can have `also` moves beside it ("Bb4+ or Nge7, Qb6"). The page answers them all with the same
// move and goes on by the name of the move. So one game can hold two or three of them: each harmless alone, weak together
// (Alapin: ...Qb6 and ...Bd7 were both fine, but after both of them his Bd3 lost a pawn). This plays every game the page
// can reach that way and asks the engine about each answer of his in a position that no line has.
// Weak: the answer costs more than 2 points, looked at with 1 million positions and then with 4 million, as in the check.
// The repair is nearly always to take one of the replies off its list, or to give it a line of its own that ends sooner.
// As long as no move of his is new, <id>.checked.json stays valid. Ends with 1 when something is weak.
// It only reads the course. The engine's answers are kept in the temp folder, so a second run after a repair is short.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(path.join(ROOT, 'package.json'));
const TEMP = path.join(os.tmpdir(), 'chess-course-check');
const NODES = 1_000_000;
const DEEP = 4_000_000;
/** The most points an answer may stand behind the engine's first choice: the same as in the check. */
const DOUBT = 2;

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : args.splice(i, 2)[1];
};
const ENGINES = Number(flag('engines', 3));
const OUT = flag('out', '');
const COUNT = args.includes('--count');
const id = args.find((a) => !a.startsWith('--'));
const source = path.join(ROOT, 'src/course/openings', `${id}.ts`);
if (!id || !existsSync(source)) {
  console.error('node scripts/course-or.mjs <opening id> [--count] [--engines 3] [--out file.md]');
  process.exit(1);
}

// Gentle, like course-tool.mjs: the engines started from here run below normal too.
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it then runs like any other program */ }

// ---------- the opening, as the page sees it ----------
/** The opening and the app's own tree, bundled to one file so plain Node can read them. */
async function load() {
  mkdirSync(TEMP, { recursive: true });
  const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href);
  const [entry, file] = [path.join(TEMP, `or-${process.pid}.ts`), path.join(TEMP, `or-${process.pid}.mjs`)];
  const from = (p) => JSON.stringify(p.replaceAll('\\', '/'));
  writeFileSync(entry, `export { OPENING } from ${from(source)};\nexport { treeOf } from ${from(path.join(ROOT, 'src/course/tree.ts'))};\n`);
  try {
    const b = await rolldown({ input: entry, platform: 'node', cwd: ROOT, logLevel: 'warn' });
    await b.write({ file, format: 'esm' });
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(entry, { force: true });
    rmSync(file, { force: true });
  }
}
const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
const bare = (san) => san.replace(/[+#]/g, '');

/** Every answer of his in a position that is only reached through an "or" reply. In `game` those replies stand in [ ]. */
function answers(tree) {
  const inLines = new Set();
  const collect = (n) => n.children.forEach((c) => { if (c.mine) inLines.add(`${posKey(c.fenBefore)} ${c.san}`); collect(c); });
  collect(tree.root);
  const found = new Map();
  const chess = new Chess();
  const walk = (node, game, ors) => {
    for (const c of node.children) {
      for (const name of c.mine ? [c.san] : [c.san, ...c.also]) {
        const before = chess.fen();
        let san;
        try { san = chess.move(name).san; } catch { continue; } // after that "or" reply the move is not possible
        // the page goes on by the exact name of their move, and the first reply that has it wins (walk.ts, nodesOf)
        if (!c.mine && (san !== name || node.children.find((x) => x.san === name || x.also.includes(name)) !== c)) { chess.undo(); continue; }
        const key = `${posKey(before)} ${san}`;
        if (c.mine && ors && !inLines.has(key) && !found.has(key)) found.set(key, { game, san, before, after: chess.fen(), ors });
        const or = name !== c.san;
        walk(c, [...game, or ? `[${san}]` : san], ors + (or ? 1 : 0));
        chess.undo();
      }
    }
  };
  walk(tree.root, [], 0);
  return [...found.values()];
}

// ---------- the engine: Stockfish 19 Lite, one thread each, driven as in course-tool.mjs ----------
const K = 0.00368208;
const win = (l) => {
  const cp = l.mate !== undefined ? (l.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, l.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-K * cp)) - 1);
};
function newEngine() {
  const child = spawn(process.execPath, [require('stockfish').findEngine('lite-single')], { stdio: 'pipe', windowsHide: true });
  let buf = '';
  let onLine = () => {};
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
  });
  const send = (s) => child.stdin.write(`${s}\n`);
  const until = (test) => new Promise((ok) => { onLine = (l) => { if (test(l)) ok(l); }; });
  const ready = (async () => {
    let p = until((l) => l === 'uciok'); send('uci'); await p;
    send('setoption name Hash value 128');
    p = until((l) => l === 'readyok'); send('isready'); await p;
  })();
  return {
    /** The winning chance of the side to move, and the engine's move. */
    async look(fen, nodes) {
      await ready;
      let p = until((l) => l === 'readyok'); send('ucinewgame'); send('isready'); await p;
      let last = null;
      p = new Promise((ok) => {
        onLine = (l) => {
          if (l.startsWith('bestmove')) return ok();
          if (/(upper|lower)bound/.test(l)) return; // a half-finished look: its number says only "at least" or "at most"
          const m = /^info .*\bscore (cp|mate) (-?\d+)\b.*\bpv (\S+)/.exec(l);
          if (m) last = { win: win({ [m[1]]: Number(m[2]) }), uci: m[3] };
        };
      });
      send(`position fen ${fen}`); send(`go nodes ${nodes}`); await p;
      return last;
    },
    close() { child.kill(); },
  };
}
const KEPT = path.join(TEMP, 'or-looks-2.jsonl'); // the first file (until 23 Dec, 03:41) held misread numbers
const kept = new Map();
async function look(engine, fen, nodes) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { win: 0, uci: '' };
  if (chess.isDraw()) return { win: 50, uci: '' };
  const key = `${nodes} ${posKey(fen)}`;
  if (!kept.has(key)) {
    kept.set(key, await engine.look(fen, nodes));
    appendFileSync(KEPT, `${JSON.stringify([key, kept.get(key)])}\n`);
  }
  return kept.get(key);
}

// ---------- the run ----------
const { OPENING, treeOf } = await load();
const list = answers(treeOf(OPENING));
const pairs = list.filter((x) => x.ors > 1).length;
const total = `${OPENING.title}: ${list.length} answers after an "or" reply, ${pairs} of them after two or more in one game`;
if (COUNT) {
  console.log(total);
  process.exit(0);
}
if (existsSync(KEPT)) for (const l of readFileSync(KEPT, 'utf8').split('\n')) { try { const [k, v] = JSON.parse(l); kept.set(k, v); } catch { /* a half-written line */ } }

const engines = Array.from({ length: Math.min(ENGINES, Math.max(1, list.length)) }, newEngine);
const jobs = [...list];
await Promise.all(engines.map(async (e) => {
  for (let x = jobs.shift(); x; x = jobs.shift()) {
    for (const nodes of [NODES, DEEP]) {
      const [best, then] = [await look(e, x.before, nodes), await look(e, x.after, nodes)];
      Object.assign(x, { cost: best.win - (100 - then.win), chance: 100 - then.win, best: best.uci && new Chess(x.before).move({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), promotion: best.uci[4] }).san });
      if (x.cost <= DOUBT) break;
    }
  }
}));
engines.forEach((e) => e.close());

const numbered = (game) => game.map((s, i) => (i % 2 ? s : `${i / 2 + 1}.${s}`)).join(' ');
const label = (ply) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}`;
const weak = list.filter((x) => x.cost > DOUBT && bare(x.best) !== bare(x.san)).sort((a, b) => b.cost - a.cost);
const fine = list.filter((x) => !weak.includes(x)).sort((a, b) => b.cost - a.cost);
const out = [
  `# ${OPENING.title}: his answers after the replies named "or ..."`, '',
  `${total}. ${weak.length ? `Weak, more than ${DOUBT} points behind the engine's move: ${weak.length}` : 'None is weak'}.${fine.length ? ` Of the others the dearest costs ${fine[0].cost.toFixed(1)} (${fine[0].san}).` : ''} The "or" replies stand in [ ].`, '',
  ...weak.map((x) => `- ${numbered(x.game)}: the course goes on with ${label(x.game.length + 1)}${x.san}, which costs ${x.cost.toFixed(1)}; the engine plays ${x.best}. His winning chance after the course's move: ${x.chance.toFixed(0)}.`),
];
console.log(out.join('\n'));
if (OUT) { mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); writeFileSync(OUT, `${out.join('\n')}\n`); }
process.exit(weak.length ? 1 : 0);
