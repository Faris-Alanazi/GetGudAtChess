// Does the check that reads every sentence of the coach stop anything true, and does it catch a mix-up of the two sides?
// It reads each sentence our own code says about the player's saved games (why a move was bad, what is in danger): all true. Then
// the same ones with "your" and "their" swapped: all false. Costs nothing, no AI and no engine. It only READS the saved data.
//   AUDIT_DATA  folder with the saved data (default: local-data of this app)
//   AUDIT_EVERY look at every n-th game only (default 5; all of them take about seven minutes)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/coach-sentences.audit.ts --silent=false
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGame } from '../../src/core/pgn';
import { dangerOn, dangerSentence } from '../../src/core/vision';
import { explainMove } from '../../src/core/why';
import { gamesAndAnalyses, setDataDir } from '../../server/coach/data';
import { checkSentence, findMentions, normSan, playLine, takeSentences, type CheckContext } from '../../server/coach/check';

const swap = (s: string) => s.replace(/\b(your|their)\b/gi, (w) => ({ your: 'their', their: 'your', Your: 'Their', Their: 'Your' })[w] ?? w);
/** What the two new checks say. The older ones (is the move legal, is the piece there) are not measured here. */
const mixUp = (reason: string) => /(player|opponent)'s, not|is a move of|There is no square|is (white|black), not/.test(reason);
const owned = (s: string) => findMentions(s).filter((m) => (m.kind === 'placement' || m.kind === 'spoken') && m.owner);

describe('the check of what the coach says', () => {
  it('stops nothing true and catches the mix-ups', async () => {
    setDataDir(process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data'));
    const { games, analyses } = await gamesAndAnalyses();
    const n = { games: 0, sentences: 0, owned: 0, stopped: 0, older: 0, swapped: 0, caught: 0 };
    const wrong: string[] = [], older: string[] = [], missed: string[] = [];
    const t0 = Date.now(), every = Number(process.env.AUDIT_EVERY || 5);
    for (const [k, g] of games.entries()) {
      if (k % every) continue;
      const a = analyses[g.id];
      if (!a) continue;
      let moves;
      try { moves = parseGame(g.pgn).moves; } catch { continue; }
      n.games++;
      const him = g.playerColor === 'white' ? 'w' as const : 'b' as const;
      const gameFens = moves.flatMap((m) => [m.fenBefore, m.fenAfter]);
      const sans = moves.map((m) => normSan(m.san));
      const read = (text: string, board: string, lines: { san: string; fenAfter: string }[]) => {
        const known = [...gameFens, ...lines.map((x) => x.fenAfter)], his = new Set(known);
        const ctx: CheckContext = {
          positions: [board], knownPositions: known, allowedSans: new Set([...sans, ...lines.map((x) => normSan(x.san))]), himIn: (f) => (his.has(f) ? him : undefined),
        };
        for (const s of takeSentences(text, true).sentences) {
          n.sentences++;
          const r = checkSentence(s, ctx);
          if (!r.ok) { if (mixUp(r.reason)) { n.stopped++; wrong.push(`${r.reason}  <-  ${s}  [${board}]`); } else { n.older++; older.push(`${r.reason}  <-  ${s}  [${board}]`); } }
          if (!owned(s).length) continue;
          n.owned++; n.swapped++;
          const w = checkSentence(swap(s), ctx);
          if (!w.ok) n.caught++; else missed.push(`${swap(s)}  [${board}]`);
        }
      };
      a.moves.forEach((rec, i) => {
        const m = moves[i];
        if (!m) return;
        for (const d of dangerOn(m.fenAfter)) read(dangerSentence(d, m.fenAfter, g.playerColor), m.fenAfter, []);
        const best = rec.lines?.[0]?.pv ?? [];
        const why = explainMove({ fenBefore: m.fenBefore, uci: m.uci, refutation: rec.refutation, bestLine: best, mine: m.color === g.playerColor });
        if (!why) return;
        const lines = [playLine(m.fenBefore, best.slice(0, 9)), playLine(m.fenAfter, (rec.refutation ?? []).slice(0, 9))].flatMap((l) => (l.ok ? l.moves : []));
        for (const step of why.steps) read(step.text, step.where === 'before' ? m.fenBefore : m.fenAfter, lines);
      });
    }
    console.log(JSON.stringify({ ...n, seconds: Math.round((Date.now() - t0) / 1000), falseAlarms: `1 in ${n.stopped ? Math.round(n.sentences / n.stopped) : 'none'}`, caughtOfSwapped: `${((100 * n.caught) / Math.max(1, n.swapped)).toFixed(1)}%` }, null, 1));
    const sample = (list: string[], k: number) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / k)) === 0).slice(0, k);
    console.log(`\ntrue, and stopped:\n${sample(wrong, 25).join('\n')}`);
    console.log(`\ntrue, and stopped by the older checks (${older.length}):\n${sample(older, 40).join('\n')}`);
    console.log(`\nswapped, and not caught (${missed.length}):\n${sample(missed, 25).join('\n')}`);
    expect(n.sentences).toBeGreaterThan(0);
  }, 900_000);
});
