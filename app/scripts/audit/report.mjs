// Puts the proof run's files together into one short report. Usage: node scripts/audit/report.mjs <folder>
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const read = (f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
const files = readdirSync(dir);
const out = [];

if (files.includes('part-a.json')) {
  const a = read('part-a.json');
  out.push('A. Saved moves checked against the rules');
  out.push(`   games: ${a.analyses}, moves: ${a.moves}`);
  out.push(`   faults: ${Object.keys(a.faults).length ? JSON.stringify(a.faults) : 'none'}`);
  if (Object.keys(a.examples).length) out.push(`   first example of each: ${JSON.stringify(a.examples)}`);
  out.push(`   labels: ${Object.entries(a.labels).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  out.push(`   old rules, all games: brilliant ${a.oldRules.brilliant}, great ${a.oldRules.great}`);
}

const b = files.filter((f) => /^part-b-\d+\.json$/.test(f)).map(read);
if (b.length) {
  const t = { games: 0, moves: 0, quickLooks: 0, longLooks: 0, ms: 0, lookedLikeSacrifice: 0 };
  const rows = [];
  for (const s of b) {
    for (const k of Object.keys(t)) t[k] += s.totals[k];
    rows.push(...s.rows);
  }
  const count = (f) => rows.filter(f).length;
  out.push('');
  out.push('B. Brilliant and Great on the most recent games');
  out.push(`   games: ${t.games}, moves: ${t.moves}`);
  out.push(`   old rules:  brilliant ${count((r) => r.oldRules === 'brilliant')}, great ${count((r) => r.oldRules === 'great')}`);
  out.push(`   new rules:  brilliant ${count((r) => r.newRules === 'brilliant')}, great ${count((r) => r.newRules === 'great')}`);
  out.push(`   the player's own moves, new rules: brilliant ${count((r) => r.byHim && r.newRules === 'brilliant')}, great ${count((r) => r.byHim && r.newRules === 'great')}`);
  out.push(`   looked like a sacrifice on the quick look: ${t.lookedLikeSacrifice}`);
  out.push(`   engine: ${t.quickLooks} quick looks, ${t.longLooks} long looks, ${(t.ms / 1000 / Math.max(1, t.games)).toFixed(1)} s a game on one engine`);
  rows.sort((x, y) => (y.playedAt ?? 0) - (x.playedAt ?? 0) || x.ply - y.ply);
  out.push('   every new mark:');
  for (const r of rows.filter((x) => x.newRules)) {
    const why = r.newRules === 'brilliant' ? `gave ${r.why?.gave || '?'} for ${r.why?.took || 'nothing'} (${r.why?.outcome})` : `next best ${r.why?.altUci ?? '?'} was ${r.why?.altGap} worse`;
    out.push(`     ${r.newRules.padEnd(9)} ${r.byHim ? 'own ' : 'opp.'} ${r.move.padEnd(12)} ${String(r.winBefore).padStart(5)} -> ${String(r.winAfter).padStart(5)}  ${why}  [${r.game} ply ${r.ply}] line: ${r.lineAfter.join(' ')}`);
  }
  out.push('   looked like a sacrifice on the quick look but got no Brilliant:');
  for (const r of rows.filter((x) => x.lookedLikeSacrificeOnQuickLook && x.newRules !== 'brilliant')) {
    out.push(`     ${r.move.padEnd(12)} ${String(r.winBefore).padStart(5)} -> ${String(r.winAfter).padStart(5)} new: ${r.newRules ?? '-'}  [${r.game} ply ${r.ply}] ${r.fenBefore} ${r.uci} line: ${r.lineAfter.join(' ')}`);
  }
}

const c = files.filter((f) => /^part-c-\d+\.json$/.test(f)).flatMap((f) => read(f).rows);
if (c.length) {
  const d = c.map((r) => r.diff).sort((x, y) => x - y);
  const at = (q) => d[Math.min(d.length - 1, Math.floor(q * d.length))];
  const within = (n) => `${Math.round((100 * d.filter((x) => x <= n).length) / d.length)}%`;
  out.push('');
  out.push('C. Saved winning chances against a look 16 times longer');
  out.push(`   positions: ${d.length}`);
  out.push(`   typical difference (middle value): ${at(0.5).toFixed(1)} points; 9 in 10 are within ${at(0.9).toFixed(1)}; the largest is ${d[d.length - 1].toFixed(1)}`);
  out.push(`   within 2 points: ${within(2)}, within 5: ${within(5)}, within 10: ${within(10)}`);
  const sideChanged = c.filter((r) => (r.saved - 50) * (r.longer - 50) < 0 && Math.abs(r.saved - r.longer) > 10).length;
  out.push(`   the better side changed (and by more than 10 points): ${sideChanged} of ${d.length}`);
}

console.log(out.join('\n'));
