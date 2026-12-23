// Re-checks the three questions (src/why/turn.ts explainCard) on your own analysed games, with the local Lite
// engine only (no coach, no paid call). It READS the saved analyses and never writes to local-data.
//   QA_GAMES  comma-separated game ids (default: the newest analysed games)
//   QA_CARDS  how many cards to look at (default 60)
//   QA_NODES  nodes per look (default 500000, as the review page on Standard)
// For every sentence it checks again what its proof says, from the board and the engine line alone:
//   - the proof's moves are legal from its position;
//   - a material claim settles the same way (settleLine) for the same side;
//   - a named motif is proved again on the board (motif.ts), and "no longer forks" is still true;
//   - on a card after THEIR move no sentence speaks in their voice ("Their ...", "their best").
// Run: ./node_modules/.bin/vitest run --config scripts/audit/audit.config.ts scripts/audit/questions.audit.ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { GameAnalysis } from '../../src/contracts/types';
import { load, playUci } from '../../src/core/board';
import { closeEngine, getEngine } from '../../server/coach/nodeEngine';
import { settleLine } from '../../src/core/line';
import { backRankMate, motifOf } from '../../src/why/motif';
import { explainCard } from '../../src/why/turn';
import { cachedLook, type Look, type WhyInput, type WhyProof } from '../../src/why/why';

const appRoot = process.cwd();
const NODES = Number(process.env.QA_NODES) || 500_000;
const CARDS = Number(process.env.QA_CARDS) || 60;

function legal(fen: string, moves: string[]): boolean {
  const c = load(fen);
  if (!c) return false;
  for (const u of moves) if (!playUci(c, u)) return false;
  return true;
}

/** What is wrong with one sentence's proof, or null. */
function recheck(text: string, p: WhyProof): string | null {
  if (!legal(p.fen, p.moves)) return 'its moves are not legal from its position';
  if (p.net !== undefined && p.kind !== 'first') {
    const base = p.kind === 'trap' && p.motif ? (() => { const c = load(p.fen)!; playUci(c, p.moves[0]); return { fen: c.fen(), moves: p.moves.slice(1) }; })() : { fen: p.fen, moves: p.moves };
    const ev = settleLine(base.fen, base.moves, 9);
    if (!ev || ev.winner !== p.winner || Math.abs(ev.net - p.net) > 0.01) return `the line does not settle as said (${ev ? `${ev.winner} +${ev.net}` : 'no change'})`;
  }
  if (p.motif && p.motif !== 'backRank' && p.motifAt !== undefined && p.kind !== 'first') {
    const c = load(p.fen)!;
    for (const u of p.moves.slice(0, p.motifAt)) playUci(c, u);
    const mo = motifOf(c.fen(), p.moves[p.motifAt], p.moves.slice(p.motifAt + 1));
    if (!mo || mo.kind !== p.motif) return `the board does not show the ${p.motif} again`;
  }
  if (p.motif === 'backRank' && !backRankMate(p.fen, p.moves)) return 'the line is not a back-rank mate';
  if (p.kind === 'first') {
    const c = load(p.fen)!;
    for (const u of p.moves.slice(0, 3)) playUci(c, u);
    const again = motifOf(c.fen(), p.moves[3], 'any');
    if (again && again.kind === p.motif) return `the ${p.motif} is still there after the move order`;
  }
  if (/undefined|null|NaN/.test(text)) return 'a broken sentence';
  return null;
}

describe('the three questions on your own analysed games', () => {
  it('every sentence keeps a proof that checks again', async () => {
    const dir = path.join(appRoot, 'local-data', 'analyses');
    const wanted = process.env.QA_GAMES?.split(',').filter(Boolean);
    const files = (wanted?.map((g) => `${g}.json`) ?? readdirSync(dir).filter((f) => f.endsWith('.json'))
      .sort((a, b) => statSync(path.join(dir, b)).mtimeMs - statSync(path.join(dir, a)).mtimeMs));
    const engine = getEngine(appRoot);
    const faults: string[] = [];
    const counts: Record<string, number> = {};
    let cards = 0;
    let sentences = 0;
    let ms = 0;
    try {
      for (const f of files) {
        if (cards >= CARDS) break;
        const a = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as GameAnalysis;
        const byFen = new Map(a.moves.map((m) => [m.fenBefore, m]));
        for (let i = 0; i < a.moves.length && cards < CARDS; i++) {
          const m = a.moves[i];
          const theirs = !m.isPlayer;
          const input: WhyInput = theirs
            ? { fen: m.fenAfter, turn: true, prev: { fen: m.fenBefore, uci: m.uci } }
            : { fen: m.fenBefore, played: m.uci, mine: true, loss: m.loss, ...(i > 0 ? { prev: { fen: a.moves[i - 1].fenBefore, uci: a.moves[i - 1].uci } } : {}) };
          const rec = byFen.get(input.fen);
          const seeds = rec?.lines?.length ? [{ fen: rec.fenBefore, lines: rec.lines, o: { nodes: NODES * 2, multipv: rec.lines.length } }] : [];
          const look: Look = cachedLook((fen, o) => engine.analyse(fen, o.nodes, o.multipv), seeds);
          const t0 = Date.now();
          const why = await explainCard(input, look, { nodes: NODES });
          ms += Date.now() - t0;
          cards++;
          if (!why) continue;
          why.lines.forEach((l, k) => {
            sentences++;
            const p = why.proofs[k];
            counts[`${l.q}/${p?.kind}${p?.motif ? `/${p.motif}` : ''}`] = (counts[`${l.q}/${p?.kind}${p?.motif ? `/${p.motif}` : ''}`] ?? 0) + 1;
            const where = `${a.gameId} ply ${m.ply} (${theirs ? 'their move, his turn' : 'his move'})`;
            if (!p) { faults.push(`${where}: no proof for "${l.text}"`); return; }
            const bad = recheck(l.text, p);
            if (bad) faults.push(`${where}: "${l.text}": ${bad}`);
            if (theirs && (/^Their\b/.test(l.text) || /\btheir (chance|best)\b/i.test(l.text))) faults.push(`${where}: their voice: "${l.text}"`);
          });
          if (process.env.QA_PRINT) console.log(`${a.gameId} ply ${m.ply} ${theirs ? '[their move, your turn]' : '[your move]'} ${m.san}\n${why.lines.map((l, k) => `   ${l.q}: ${l.text}${process.env.QA_PRINT === '2' ? `   [${why.proofs[k]?.kind} ${why.proofs[k]?.fen} ${why.proofs[k]?.moves.join(' ')}]` : ''}`).join('\n')}`);
        }
      }
    } finally {
      closeEngine();
    }
    console.log(`cards ${cards}, sentences ${sentences}, about ${Math.round(ms / Math.max(1, cards))} ms a card\n${JSON.stringify(counts, null, 1)}\n${faults.join('\n') || 'no faults'}`);
    expect(faults).toEqual([]);
  }, 7_200_000);
});
