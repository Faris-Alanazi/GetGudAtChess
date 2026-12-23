// The deep proof of the move marks: are the marks on the player's own moves still the same when the engine looks much longer?
//
//   1. A fixed, repeatable pick of the player's own moves, spread evenly over the seven plain marks (best, excellent, good,
//      inaccuracy, mistake, miss, blunder), plus EVERY move of the player marked Great or Brilliant.
//   2. Each picked move is searched again, both positions (before and after the move), with many more nodes
//      than the app uses (default 4,000,000; the app uses 250,000 then 1,000,000).
//   3. The numbers are worked out the way src/core/analyse.ts does it, and the mark comes from the app's own rules:
//      labelFor (src/core/win.ts) for the plain marks, specialInput + judgeSpecial (src/core/special.ts) for
//      Great and Brilliant. No rule is copied or changed here.
//   4. Old mark against new mark goes to AUDIT_OUT/labels-deep.md (and the raw rows to labels-deep.json).
//
// It only READS the saved games and analyses. Settings (environment):
//   AUDIT_DATA     folder with games/ and analyses/ (default: local-data of this app)
//   AUDIT_OUT      folder for the report (default: the system's temp folder + /chess-audit)
//   AUDIT_NODES    nodes per search (default 4000000)
//   AUDIT_PLAIN    how many moves for the seven plain marks together (default 300)
//   AUDIT_ENGINES  how many engines side by side (default 8)
//   AUDIT_LIMIT    only the first N picked moves (a quick timing run; default: all)
//
// Run: AUDIT_OUT=... npx vitest run --config scripts/audit/audit.config.ts scripts/audit/labels-deep.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineLine, GameAnalysis, GameRecord, MoveLabel, MoveRecord } from '../../src/contracts/types';
import { ENGINE, MISTAKE_LOSS } from '../../src/contracts/config';
import { load } from '../../src/core/board';
import { judgeSpecial, specialInput, type SpecialMark } from '../../src/core/special';
import { labelFor } from '../../src/core/win';
import { newEngine, type CoachEngine } from '../../server/coach/nodeEngine';

const appRoot = process.cwd();
const dataDir = process.env.AUDIT_DATA || path.join(appRoot, 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const NODES = Number(process.env.AUDIT_NODES ?? 4_000_000);
const PLAIN = Number(process.env.AUDIT_PLAIN ?? 300);
const ENGINES = Math.max(1, Math.min(8, Number(process.env.AUDIT_ENGINES ?? 8)));
const LIMIT = process.env.AUDIT_LIMIT ? Number(process.env.AUDIT_LIMIT) : Infinity;

const PLAIN_MARKS: MoveLabel[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
/** The ladder for "how many steps did it move": a miss counts on the step its loss gives (mistake or blunder). */
const LADDER: MoveLabel[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

function readAll<T>(collection: string): T[] {
  const dir = path.join(dataDir, collection);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}

/**
 * The mover's numbers for one move from the lines before (P) and after (Q) it. This is moveNumbers of
 * src/core/analyse.ts, which that file does not export; it is the same four lines, kept identical on purpose.
 */
function moveNumbers(P: EngineLine[], Q: EngineLine[], fenAfter: string) {
  const winBefore = P[0]?.win ?? 50;
  let winAfter: number;
  if (Q.length === 0) winAfter = load(fenAfter)?.isCheckmate() ? 100 : 50;
  else winAfter = 100 - Q[0].win;
  return { winBefore, winAfter, loss: Math.max(0, winBefore - winAfter), secondWin: P[1]?.win };
}

interface Pick { a: GameAnalysis; i: number; m: MoveRecord; why: ('plain' | 'special')[] }

/** Evenly spread, repeatable: `count` items from a list already in a fixed order. */
function spread<T>(list: T[], count: number): T[] {
  if (count >= list.length) return list.slice();
  const out: T[] = [];
  for (let k = 0; k < count; k++) out.push(list[Math.floor(((k + 0.5) * list.length) / count)]);
  return out;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');
const moveName = (m: MoveRecord) => `${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san}`;

describe('deep proof of the move marks', () => {
  it('own moves of the player, searched again much longer', async () => {
    const analyses = readAll<GameAnalysis>('analyses').sort((x, y) => (x.gameId < y.gameId ? -1 : x.gameId > y.gameId ? 1 : 0));
    const games = new Map(readAll<GameRecord>('games').map((g) => [g.id, g]));

    // ---- 1. the pick ----
    const byMark = new Map<MoveLabel, Pick[]>(PLAIN_MARKS.map((l) => [l, []]));
    const specials: Pick[] = [];
    let hisMoves = 0;
    for (const a of analyses) {
      a.moves.forEach((m, i) => {
        // every saved Great and Brilliant, the player's and the opponents' (only games whose marks were worked out carry them)
        if (m.special === 'great' || m.special === 'brilliant') specials.push({ a, i, m, why: [] });
        if (!m.isPlayer) return;
        hisMoves++;
        byMark.get(m.label)?.push({ a, i, m, why: [] });
      });
    }
    // an even share per mark; a mark with fewer moves than its share gives the rest to the others, in order
    const want = new Map<MoveLabel, number>();
    let left = PLAIN;
    let open = PLAIN_MARKS.filter((l) => byMark.get(l)!.length > 0);
    while (left > 0 && open.length) {
      const share = Math.floor(left / open.length);
      let extra = left - share * open.length;
      const next: MoveLabel[] = [];
      for (const l of open) {
        const room = byMark.get(l)!.length - (want.get(l) ?? 0);
        const give = Math.min(room, share + (extra > 0 ? 1 : 0));
        if (extra > 0 && give === share + 1) extra--;
        want.set(l, (want.get(l) ?? 0) + give);
        left -= give;
        if (byMark.get(l)!.length > want.get(l)!) next.push(l);
      }
      if (next.length === open.length && share === 0 && extra === 0) break;
      open = next;
    }
    const picks = new Map<string, Pick>();
    const key = (p: Pick) => `${p.a.gameId}#${p.i}`;
    for (const l of PLAIN_MARKS) {
      for (const p of spread(byMark.get(l)!, want.get(l) ?? 0)) {
        const k = key(p);
        if (!picks.has(k)) picks.set(k, p);
        picks.get(k)!.why.push('plain');
      }
    }
    for (const p of specials) {
      const k = key(p);
      if (!picks.has(k)) picks.set(k, p);
      picks.get(k)!.why.push('special');
    }
    const todo = [...picks.values()].slice(0, LIMIT);

    // ---- 2. the long searches, several engines side by side ----
    const engines: CoachEngine[] = Array.from({ length: ENGINES }, () => newEngine(appRoot));
    const cache = new Map<string, Promise<EngineLine[]>>();
    let next = 0;
    const lines = (e: CoachEngine, fen: string) => {
      if (!cache.has(fen)) cache.set(fen, e.analyse(fen, NODES, ENGINE.pass2Lines));
      return cache.get(fen)!;
    };
    interface Row {
      game: string; url?: string; playedAt?: number; ply: number; move: string; why: string[]; mine?: boolean;
      oldLabel: MoveLabel; newLabel: MoveLabel; oldStep: MoveLabel; newStep: MoveLabel; steps: number;
      old: { winBefore: number; winAfter: number; loss: number; best?: string };
      new: { winBefore: number; winAfter: number; loss: number; best?: string };
      oldSpecial?: SpecialMark; newSpecial?: SpecialMark | null; newSpecialWhy?: unknown;
      error?: string;
    }
    const rows: Row[] = [];
    const t0 = Date.now();
    let done = 0;
    const worker = async (e: CoachEngine) => {
      for (;;) {
        const p = todo[next++];
        if (!p) return;
        const { a, i, m } = p;
        const g = games.get(a.gameId);
        const prev = i > 0 ? a.moves[i - 1] : undefined;
        try {
          const P = await lines(e, m.fenBefore);
          const Q = await lines(e, m.fenAfter);
          const n = moveNumbers(P, Q, m.fenAfter);
          const isBest = !!P[0] && P[0].uci === m.uci;
          // "miss" looks at the move before (the opponent's): its saved loss is used, as it was not searched again
          const missed = i > 0 && (prev?.loss ?? 0) >= MISTAKE_LOSS && n.loss >= MISTAKE_LOSS;
          const newLabel = labelFor(n.loss, isBest, missed);
          const oldStep = labelFor(m.loss, m.bestUci !== undefined && m.bestUci === m.uci, false);
          const newStep = labelFor(n.loss, isBest, false);
          const row: Row = {
            game: a.gameId, url: g?.url, playedAt: g?.playedAt, ply: m.ply, move: moveName(m), why: p.why, mine: m.isPlayer,
            oldLabel: m.label, newLabel, oldStep, newStep, steps: Math.abs(LADDER.indexOf(newStep) - LADDER.indexOf(oldStep)),
            old: { winBefore: r1(m.winBefore), winAfter: r1(m.winAfter), loss: r1(m.loss), best: m.bestSan },
            new: { winBefore: r1(n.winBefore), winAfter: r1(n.winAfter), loss: r1(n.loss), best: P[0]?.san },
          };
          if (p.why.includes('special')) {
            // the same call analyse.ts makes (specialNumbers), on the deeper lines
            const verdict = judgeSpecial(specialInput(m, n, P, Q, prev));
            row.oldSpecial = m.special;
            row.newSpecial = verdict?.mark ?? null;
            row.newSpecialWhy = verdict?.why;
          }
          rows.push(row);
        } catch (err) {
          rows.push({
            game: a.gameId, ply: m.ply, move: moveName(m), why: p.why, oldLabel: m.label, newLabel: m.label,
            oldStep: m.label, newStep: m.label, steps: 0, old: { winBefore: m.winBefore, winAfter: m.winAfter, loss: m.loss },
            new: { winBefore: NaN, winAfter: NaN, loss: NaN }, oldSpecial: m.special, error: (err as Error).message,
          });
        }
        done++;
        if (done % 20 === 0) console.log(`${done}/${todo.length} moves, ${Math.round((Date.now() - t0) / 1000)} s`);
      }
    };
    await Promise.all(engines.map(worker));
    for (const e of engines) e.close();
    const seconds = Math.round((Date.now() - t0) / 1000);

    // ---- 3. the report ----
    const ok = rows.filter((r) => !r.error);
    const plain = ok.filter((r) => r.why.includes('plain'));
    const special = ok.filter((r) => r.why.includes('special'));
    const md: string[] = [];
    md.push(`# Deep proof of the move marks (${new Date().toISOString().slice(0, 10)})`, '');
    md.push(`- Data: ${analyses.length} analysed games, ${hisMoves} of the player's own moves.`);
    md.push(`- Picked: ${plain.length + rows.filter((r) => r.error && r.why.includes('plain')).length} moves spread evenly over the seven plain marks (fixed pick, not random: ${PLAIN_MARKS.map((l) => `${l} ${want.get(l) ?? 0}`).join(', ')}), plus all ${specials.length} saved moves marked Great or Brilliant (${specials.filter((p) => p.m.isPlayer).length} the player's, the rest the opponents'; only the ${analyses.filter((a) => a.specialVersion !== undefined).length} games whose marks were worked out with the current rules carry them).`);
    md.push(`- Each position searched again with ${NODES.toLocaleString('en-US')} nodes and ${ENGINE.pass2Lines} lines (the app: ${ENGINE.pass1Nodes.toLocaleString('en-US')}, then ${ENGINE.pass2Nodes.toLocaleString('en-US')} for the positions that matter), ${ENGINES} engines side by side, ${(seconds / 60).toFixed(1)} minutes.`);
    md.push(`- Marks from the app's own rules (labelFor, specialInput + judgeSpecial); numbers worked out as in src/core/analyse.ts.`);
    md.push(`- "Miss" depends on the opponent's move before; that move's saved loss is used (it was not searched again).`);
    md.push(`- Searches that failed: ${rows.length - ok.length}.`, '');

    md.push('## Plain marks: old (rows) against new (columns)', '');
    md.push(`| old \\ new | ${PLAIN_MARKS.join(' | ')} | total |`);
    md.push(`|---|${PLAIN_MARKS.map(() => '---:').join('|')}|---:|`);
    for (const o of PLAIN_MARKS) {
      const mine = plain.filter((r) => r.oldLabel === o);
      md.push(`| ${o} | ${PLAIN_MARKS.map((n) => mine.filter((r) => r.newLabel === n).length || '.').join(' | ')} | ${mine.length} |`);
    }
    const same = plain.filter((r) => r.oldLabel === r.newLabel).length;
    const one = plain.filter((r) => r.oldLabel !== r.newLabel && r.steps <= 1).length;
    const more = plain.filter((r) => r.steps > 1);
    md.push('');
    md.push(`- Same mark: ${same} of ${plain.length} (${pct(same, plain.length)}).`);
    md.push(`- Moved by one step (or only between miss and the mark its loss gives): ${one} (${pct(one, plain.length)}).`);
    md.push(`- Moved by more than one step: ${more.length} (${pct(more.length, plain.length)}).`);
    md.push(`- Steps are counted on best, excellent, good, inaccuracy, mistake, blunder; a miss counts as the step its loss gives.`, '');

    md.push('## Moves that moved by more than one step', '');
    if (!more.length) md.push('None.', '');
    else {
      md.push('| game | move | old mark | new mark | old: before / after / lost | new: before / after / lost | old best | new best |');
      md.push('|---|---|---|---|---|---|---|---|');
      for (const r of more.sort((x, y) => y.steps - x.steps)) {
        md.push(`| ${r.game} | ${r.move} | ${r.oldLabel} | ${r.newLabel} | ${r.old.winBefore} / ${r.old.winAfter} / ${r.old.loss} | ${r.new.winBefore} / ${r.new.winAfter} / ${r.new.loss} | ${r.old.best ?? ''} | ${r.new.best ?? ''} |`);
      }
      md.push('');
    }

    md.push('## Great and Brilliant with the deeper numbers (same rule)', '');
    for (const mark of ['brilliant', 'great'] as const) {
      const list = special.filter((r) => r.oldSpecial === mark);
      const keep = list.filter((r) => r.newSpecial === mark).length;
      const other = list.filter((r) => r.newSpecial && r.newSpecial !== mark).length;
      md.push(`- ${mark}: ${keep} of ${list.length} still qualify (${pct(keep, list.length)})${other ? `; ${other} now qualify as the other mark` : ''}.`);
    }
    const lost = special.filter((r) => r.newSpecial !== r.oldSpecial);
    md.push('');
    if (lost.length) {
      md.push('Not qualifying any more (or now the other mark):', '');
      md.push('| game | move | whose | old | new | old: before / after | new: before / after |');
      md.push('|---|---|---|---|---|---|---|');
      for (const r of lost) md.push(`| ${r.game} | ${r.move} | ${r.mine ? 'player' : 'opponent'} | ${r.oldSpecial} | ${r.newSpecial ?? 'none'} | ${r.old.winBefore} / ${r.old.winAfter} | ${r.new.winBefore} / ${r.new.winAfter} |`);
      md.push('');
    }
    const failed = rows.filter((r) => r.error);
    if (failed.length) {
      md.push('## Searches that failed', '');
      for (const r of failed) md.push(`- ${r.game} ${r.move}: ${r.error}`);
      md.push('');
    }

    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'labels-deep.md'), md.join('\n'));
    writeFileSync(path.join(outDir, 'labels-deep.json'), JSON.stringify({ nodes: NODES, engines: ENGINES, seconds, want: Object.fromEntries(want), specials: specials.length, rows }, null, 1));
    console.log(md.join('\n'));
    expect(rows.length).toBe(todo.length);
  });
});
