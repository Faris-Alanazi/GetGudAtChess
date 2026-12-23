// The openings course: the numbers behind every move, for whoever writes or changes an opening.
//   node scripts/course-tool.mjs world  "e4 c5 Nf3"            what players worldwide answer there (share, score)
//   node scripts/course-tool.mjs engine "e4 c5 Nf3 Nc6" [--nodes 1000000] [--lines 4]
//                                                               the engine's best moves, with the winning chance
//   node scripts/course-tool.mjs line   "e4 c5 Nf3 Nc6 d4"     both, after every move of a line (a first look)
//   node scripts/course-tool.mjs check  <opening id> [--engines 3] [--out file.md] [--allow "two-centre-c3:3...d5"]
//                                                               every move the course asks for, every trap, every reply
//   node scripts/course-or.mjs <opening id>                    his answers after the replies named "or ...", also two in one game
// A check without a problem writes two files beside the opening: <id>.checked.json (every move that passed; the tests
// refuse a move that is not in it) and <id>.world.json (the worldwide numbers the app shows without asking Lichess: every
// position of the lines where the other side moves, and the position before the mistake of every trap).
// The moves in `reached` are the opening itself: they are allowed to cost more. --allow names other moves that may, each
// with its line ("two-centre-c3:3...d5"; several with commas; "trap-<trap id>:..." and "plan-2:..." for a trap or the
// second plan). The move alone is refused: 3...d5 can stand in two lines after different moves, and both would pass.
// `world` asks the test copy of the app (http://localhost:5174, or --app <address>): its server holds the Lichess key,
// asks one position at a time and keeps every answer on disk. The engine is Stockfish 19 Lite, one thread each.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(path.join(ROOT, 'package.json'));
const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const NODES = Number(flag('nodes', 1_000_000));
const LINES = Number(flag('lines', 4));
const ENGINES = Number(flag('engines', 3));
const APP = flag('app', 'http://localhost:5174');
const OUT = flag('out', '');
const ALLOW = flag('allow', '').split(',').map((x) => x.trim()).filter(Boolean);
/** The entry of --allow that lets this move pass: "line:move", with any of the places where the move stands. */
const allowedBy = (row) => ALLOW.find((a) => row.names.some((n) => a === `${n}:${row.move}`));
/** What is wrong with --allow, in words: every entry must name one move of his in one line. Empty when all is well. */
function allowTrouble(rows) {
  const places = (move) => rows.filter((r) => r.move === move).map((r) => `${r.names[0]}:${move}`).join(', ');
  return ALLOW.filter((a) => !rows.some((r) => r.names.some((n) => a === `${n}:${r.move}`))).map((a) => {
    const at = a.lastIndexOf(':');
    const move = a.slice(at + 1);
    const where = places(move);
    return (at < 0
      ? `--allow "${a}": name the line too, for example "two-centre-c3:3...d5". The move alone can stand in several places, and then all of them would pass unseen.`
      : `--allow "${a}": no such move of his in "${a.slice(0, at)}".`)
      + (where ? ` Here it stands in: ${where}` : ` No line of this opening asks for ${move}.`);
  });
}
const [cmd, what = ''] = args;

// Gentle: everything else on this computer goes first. The engines this script starts are below normal too, because on
// Windows a program started by one that runs below normal does the same.
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it then runs like any other program */ }

/** The most points a move of the course may stand behind the engine's first choice (after the deeper look). */
const DOUBT = 2;
const DEEP = 4_000_000;
/** What a mistake in a trap must cost the one who makes it. */
const TRAP_COST = 10;

// ---------- the engine ----------
const K = 0.00368208;
const win = (l) => {
  const cp = l.mate !== undefined ? (l.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, l.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-K * cp)) - 1);
};
function newEngine() {
  const file = require('stockfish').findEngine('lite-single');
  const child = spawn(process.execPath, [file], { stdio: 'pipe', windowsHide: true });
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
    send('setoption name Hash value 128'); send('setoption name UCI_ShowWDL value false');
    p = until((l) => l === 'readyok'); send('isready'); await p;
  })();
  return {
    async look(fen, nodes, lines) {
      await ready;
      send('ucinewgame'); send(`setoption name MultiPV value ${lines}`);
      let p = until((l) => l === 'readyok'); send('isready'); await p;
      const got = new Map();
      p = new Promise((ok) => {
        onLine = (l) => {
          if (l.startsWith('bestmove')) return ok();
          const m = /^info .*\bdepth (\d+)\b.*\bmultipv (\d+)\b.*\bscore (cp|mate) (-?\d+)(?! (?:upper|lower)bound).*\bpv (.+)$/.exec(l);
          if (m && !/(upper|lower)bound/.test(l)) got.set(Number(m[2]), { depth: Number(m[1]), [m[3]]: Number(m[4]), pv: m[5].split(' ') });
        };
      });
      send(`position fen ${fen}`); send(`go nodes ${nodes}`); await p;
      return [...got.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => ({ ...l, uci: l.pv[0], win: win(l) }));
    },
    close() { child.kill(); },
  };
}
const kept = new Map();
/** The engine's best lines; a finished game has its own answer. */
async function look(engine, fen, nodes = NODES, lines = 1) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return [{ win: 0, uci: '', pv: [], mate: 0 }];
  if (chess.isDraw() || chess.isStalemate()) return [{ win: 50, uci: '', pv: [], cp: 0 }];
  const key = `${nodes} ${lines} ${fen.split(' ').slice(0, 4).join(' ')}`;
  if (!kept.has(key)) kept.set(key, await engine.look(fen, nodes, lines));
  return kept.get(key);
}
const sanLine = (fen, pv, max = 8) => {
  const c = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, max)) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out.join(' ');
};
const scoreText = (l) => (l.mate !== undefined ? `mate ${l.mate}` : `${l.cp >= 0 ? '+' : ''}${(l.cp / 100).toFixed(2)}`);

// ---------- players worldwide ----------
async function world(fen) {
  for (let tries = 0; ; tries++) {
    // the app may be restarting: ask again for up to a minute
    const r = await fetch(`${APP}/api/explorer?fen=${encodeURIComponent(fen)}`).then((x) => x.json()).catch((e) => { if (tries > 20) throw e; return null; });
    if (!r) { await new Promise((ok) => setTimeout(ok, 3_000)); continue; }
    if (r.status !== 'busy' || tries > 25) return r;
    await new Promise((ok) => setTimeout(ok, 61_000));
  }
}

// ---------- moves ----------
const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
const split = (s) => s.replace(/\d+\.+/g, ' ').trim().split(/\s+/).filter(Boolean);
const label = (ply) => (ply % 2 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`);
function play(sans) {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return c;
}
function printWorld(a, turn) {
  if (a.status !== 'ok') return console.log(`  worldwide numbers: ${a.status}`);
  console.log(`  ${a.games.toLocaleString('en-US')} games${a.opening ? ` · ${a.opening.name}` : ''}`);
  let sum = 0;
  for (const m of a.moves) {
    sum += m.games;
    const score = (100 * ((turn === 'w' ? m.white : m.black) + m.draws / 2)) / m.games;
    console.log(`  ${m.san.padEnd(8)} ${((100 * m.games) / a.games).toFixed(1).padStart(5)}%  together ${((100 * sum) / a.games).toFixed(0).padStart(3)}%  the one who plays it scores ${score.toFixed(1)}%  (${m.games.toLocaleString('en-US')})`);
  }
}

if (cmd === 'world') {
  const c = play(split(what));
  printWorld(await world(c.fen()), c.turn());
} else if (cmd === 'engine') {
  const c = play(split(what));
  const e = newEngine();
  for (const l of await look(e, c.fen(), NODES, LINES)) console.log(`  ${l.win.toFixed(1).padStart(5)}  ${scoreText(l).padStart(7)}  depth ${l.depth}  ${sanLine(c.fen(), l.pv, 10)}`);
  e.close();
} else if (cmd === 'line') {
  const sans = split(what);
  const e = newEngine();
  for (let i = 0; i <= sans.length; i++) {
    const c = play(sans.slice(0, i));
    console.log(`\n${i ? `after ${label(i)}${sans[i - 1]}` : 'start'}   (${c.turn() === 'w' ? 'White' : 'Black'} to move${sans[i] ? `, the line goes ${sans[i]}` : ''})`);
    for (const l of await look(e, c.fen(), NODES, LINES)) console.log(`  engine ${l.win.toFixed(1).padStart(5)}  ${sanLine(c.fen(), l.pv, 6)}`);
    printWorld(await world(c.fen()), c.turn());
  }
  e.close();
} else if (cmd === 'check') {
  // the course as it stands in the source, bundled to one file so plain Node can read it
  const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href);
  const dir = path.join(os.tmpdir(), 'chess-course-check');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `lines-${process.pid}.mjs`);
  const b = await rolldown({ input: path.join(ROOT, 'src/course/lines.ts'), platform: 'node', cwd: ROOT, logLevel: 'warn' });
  await b.write({ file, format: 'esm' });
  const { openingById, OPENINGS } = await import(pathToFileURL(file).href);
  const o = openingById(what);
  if (!o) { console.error(`No opening "${what}". There are: ${OPENINGS.map((x) => x.id).join(', ')}`); process.exit(1); }
  const out = [];
  const say = (s = '') => { out.push(s); console.log(s); };
  const engines = Array.from({ length: ENGINES }, newEngine);
  const pool = async (jobs) => {
    const res = new Array(jobs.length);
    let i = 0;
    await Promise.all(engines.map(async (e) => { while (i < jobs.length) { const k = i++; res[k] = await jobs[k](e); } }));
    return res;
  };
  const myTurn = (fen) => (fen.split(' ')[1] === 'w') === (o.side === 'white');

  // 1. every move the course asks him to play, in the lines, the plans and the traps
  const asked = new Map();
  const addAll = (name, where, sans, skip) => {
    const c = new Chess();
    sans.forEach((san, i) => {
      const before = c.fen();
      const m = c.move(san);
      if (!myTurn(before) || skip?.(i + 1)) return;
      const key = `${posKey(before)} ${m.san}`;
      const own = i < o.reached.length && sans.slice(0, i + 1).join(' ') === o.reached.slice(0, i + 1).join(' ');
      if (!asked.has(key)) asked.set(key, { key, names: [], where, san: m.san, move: `${label(i + 1)}${m.san}`, own, before, after: c.fen() });
      asked.get(key).names.push(name);
    });
  };
  for (const l of o.lines) addAll(l.id, l.id, l.moves.map((m) => m.san));
  (o.plans ?? []).forEach((p, i) => addAll(`plan-${i + 1}`, `plan: ${p.title}`, p.moves));
  for (const t of o.traps ?? []) addAll(`trap-${t.id}`, `trap: ${t.id}`, t.moves.map((m) => m.san), (ply) => t.whose === 'theirs' && ply === t.mistake);
  const trouble = allowTrouble([...asked.values()]);
  if (trouble.length) { console.error(trouble.join('\n')); engines.forEach((e) => e.close()); process.exit(1); }
  const cost = async (e, x, nodes) => {
    const [best] = await look(e, x.before, nodes, 1);
    const [then] = await look(e, x.after, nodes, 1);
    return { ...x, best: sanLine(x.before, best.pv, 1), from: best.win, to: 100 - then.win, cost: best.win - (100 - then.win) };
  };
  const problems = [];
  const letThrough = [];
  // the worldwide numbers that go with the app: position → its games, and its moves [san, uci, white, draws, black]
  const kept4 = {};
  const keep = (fen, a) => { if (a.status === 'ok' && a.games) kept4[posKey(fen)] = { games: a.games, moves: a.moves.map((m) => [m.san, m.uci, m.white, m.draws, m.black]) }; };
  const rows = await pool([...asked.values()].map((x) => (e) => cost(e, x, NODES)));
  const doubtful = rows.filter((r) => r.cost > DOUBT);
  const deep = await pool(doubtful.map((x) => (e) => cost(e, x, DEEP)));
  say(`# ${o.title}: the engine check`);
  say();
  say(`Stockfish 19 Lite, ${NODES.toLocaleString('en-US')} positions per look. "Cost": his winning chance with the engine's best move, minus his chance after the course's move. ${rows.length} moves checked; ${doubtful.length} cost more than ${DOUBT} and were looked at again with ${DEEP.toLocaleString('en-US')}.`);
  say();
  say('| Where | The course plays | Engine | Chance before | After | Cost | Deeper look |');
  say('|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const d = deep.find((x) => x.before === r.before && x.move === r.move);
    // a move the engine plays itself in the deeper look is no problem: the two looks only differ in how far they saw
    const over = d && d.cost > DOUBT && d.best !== r.san;
    const fine = over && (r.own ? 'the opening itself' : allowedBy(r) ? 'allowed' : '');
    if (fine === 'allowed') letThrough.push(`${allowedBy(r)} costs ${d.cost.toFixed(1)}`);
    if (over && !fine) problems.push(`${r.move} (${r.where}) costs ${d.cost.toFixed(1)}; the engine plays ${d.best}`);
    say(`| ${r.where} | ${r.move} | ${r.best} | ${r.from.toFixed(1)} | ${r.to.toFixed(1)} | ${r.cost.toFixed(1)} | ${d ? `${d.cost.toFixed(1)}${over ? ` **${fine || 'OVER'}**` : ''} (${d.best})` : ''} |`);
  }

  // 2. the traps: the mistake must be a real one, and a natural one
  if (o.traps?.length) {
    say(); say('## Traps'); say();
    for (const t of o.traps) {
      const sans = t.moves.map((m) => m.san);
      const c = play(sans.slice(0, t.mistake - 1));
      const before = c.fen();
      c.move(sans[t.mistake - 1]);
      const [r] = await pool([(e) => cost(e, { where: t.id, move: sans[t.mistake - 1], before, after: c.fen() }, DEEP)]);
      const [end] = await pool([(e) => look(e, play(sans).fen(), DEEP, 1)]);
      const endFen = play(sans).fen();
      const his = myTurn(endFen) ? end[0].win : 100 - end[0].win;
      if (r.cost < TRAP_COST) problems.push(`trap ${t.id}: the mistake costs only ${r.cost.toFixed(1)} points`);
      const w = await world(before);
      keep(before, w);
      const m = w.status === 'ok' ? w.moves.find((x) => x.san.replace(/[+#]/g, '') === sans[t.mistake - 1].replace(/[+#]/g, '')) : null;
      say(`- **${t.title}** (${t.whose}): ${label(t.mistake)}${sans[t.mistake - 1]} costs ${r.cost.toFixed(1)} points${r.cost < TRAP_COST ? ' **TOO SMALL**' : ''}; best was ${r.best}. At the end his winning chance is ${his.toFixed(1)}. Worldwide ${m ? `${((100 * m.games) / w.games).toFixed(1)}% play it there (${m.games.toLocaleString('en-US')} of ${w.games.toLocaleString('en-US')} games)` : 'nobody in the list plays it'}.`);
    }
  }

  // 3. how much of what is really played the course answers
  say(); say('## What players worldwide answer, and what the course covers'); say();
  const seen = new Set();
  for (const l of o.lines) {
    for (let i = 0; i < l.moves.length; i++) {
      const c = play(l.moves.slice(0, i).map((m) => m.san));
      const key = posKey(c.fen());
      if (myTurn(c.fen()) || seen.has(key)) continue;
      seen.add(key);
      const a = await world(c.fen());
      if (a.status !== 'ok' || !a.games) { say(`- ${l.moves.slice(0, i).map((m) => m.san).join(' ')}: no numbers (${a.status})`); continue; }
      keep(c.fen(), a);
      if (i < o.reached.length) continue;
      const path = l.moves.slice(0, i).map((m) => m.san).join(' ');
      const answers = new Set();
      for (const x of o.lines) if (x.moves.slice(0, i).map((m) => m.san).join(' ') === path && x.moves[i]) for (const s of [x.moves[i].san, ...(x.moves[i].also ?? [])]) answers.add(s.replace(/[+#]/g, ''));
      const share = (list) => list.reduce((s, m) => s + m.games, 0) / a.games;
      const covered = a.moves.filter((m) => answers.has(m.san.replace(/[+#]/g, '')));
      const missing = a.moves.filter((m) => !answers.has(m.san.replace(/[+#]/g, ''))).slice(0, 3);
      say(`- ${path}: covers ${(100 * share(covered)).toFixed(0)}% (${covered.map((m) => `${m.san} ${((100 * m.games) / a.games).toFixed(0)}`).join(', ')})${missing.length ? `; not covered: ${missing.map((m) => `${m.san} ${((100 * m.games) / a.games).toFixed(0)}`).join(', ')}` : ''}; ${a.games.toLocaleString('en-US')} games`);
    }
  }
  engines.forEach((e) => e.close());
  say(); say(`**Result:** ${rows.length} moves checked, ${problems.length ? `${problems.length} problems: ${problems.join('; ')}` : 'no problem'}${letThrough.length ? ` (allowed on purpose: ${letThrough.join('; ')})` : ''}.`);
  const beside = (kind) => path.join(ROOT, 'src/course/openings', `${o.id}.${kind}.json`);
  if (problems.length) rmSync(beside('checked'), { force: true });
  else {
    const moves = {};
    for (const r of rows) moves[r.key] = Number((deep.find((d) => d.key === r.key) ?? r).cost.toFixed(1));
    writeFileSync(beside('checked'), `${JSON.stringify({ nodes: NODES, moves }, null, 1)}\n`);
  }
  writeFileSync(beside('world'), `${JSON.stringify(kept4)}\n`);
  if (OUT) { mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); writeFileSync(OUT, `${out.join('\n')}\n`); }
} else {
  console.log('world "<moves>" | engine "<moves>" | line "<moves>" | check <opening id>');
}
process.exit(0);
