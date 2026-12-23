// "I was worried about this move." "You were right to worry: … would have won a knight. But your move only put it off."
// Is the second half true? For the costly moves of the player's saved games it takes the moves he could have feared (what wins
// something on the board before his move, with them to play), lets the coach answer, and looks again with a deeper search what
// his move did about that threat:
//   did stop it     the feared move cannot be played any more, or it wins nothing now
//   did not stop it the feared move still wins something, or mates
//   only put it off they win that piece a little later all the same: it is not just traded
// Costs nothing: no AI, only the local engine. It only READS the saved data.
//   AUDIT_DATA   folder with the saved data (default: local-data of this app)
//   AUDIT_EVERY  every how many-th costly move (default 4)
//   AUDIT_NODES  the size of the coach's look (default 150000); the second look is four times as deep
//   AUDIT_AT_ONCE  how many engines work side by side (default 4)
//   AUDIT_SECONDS  it stops asking after this many seconds and reports what it has seen (default: no end)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/fear.audit.ts --silent=false
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../src/contracts/types';
import { fearBoard, judgeFear } from '../../src/coach/brain/judge';
import { allMoments, type LessonMoment } from '../../src/coach/brain/moments';
import { load, playUci, winningCaptures } from '../../src/core/board';
import { other, type Side } from '../../src/core/line';
import { after, cachedLook, gainWords, san, wins, winsBack, type Look } from '../../src/why/why';
import { gamesAndAnalyses, setDataDir } from '../../server/coach/data';
import { newEngine } from '../../server/coach/nodeEngine';

const EVERY = Number(process.env.AUDIT_EVERY) || 4;
const NODES = Number(process.env.AUDIT_NODES) || 150_000;
const DEEP = 4 * NODES;
const SECONDS = Number(process.env.AUDIT_SECONDS) || Infinity;
const AT_ONCE = Number(process.env.AUDIT_AT_ONCE) || 4;
const sideOf = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
const legal = (fen: string, uci: string): boolean => { const c = load(fen); return !!c && !!playUci(c, uci); };

/** What the feared move would have won with them to play. */
const r0 = (r: EngineLine | undefined, uci: string, board: string, me: Side) => (r && !(r.mate !== undefined && r.mate < 0) ? wins(other(me), board, [uci, ...r.pv], r, me) : null);

describe('what his move did about the threat he feared', () => {
  it('is told right', async () => {
    setDataDir(process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data'));
    const { games, analyses } = await gamesAndAnalyses();
    const every: LessonMoment[] = games.flatMap((g) => (analyses[g.id] ? allMoments(g, analyses[g.id]) : []));
    const jobs = every.filter((_, i) => i % EVERY === 0).flatMap((m) => {
      const board = fearBoard(m);
      return board ? winningCaptures(board).sort((a, b) => b.gain - a.gain).slice(0, 2).map((x) => ({ m, uci: x.uci })) : [];
    });
    const n: Record<string, { said: number; wrong: number }> = {};
    const wrong: string[] = [], soft: string[] = [];
    const t0 = Date.now();
    const more = () => (Date.now() - t0 < SECONDS * 1000 ? jobs[next++] : undefined);
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      const engine = newEngine(process.cwd());
      const look: Look = cachedLook((fen, o) => engine.analyse(fen, o.nodes, o.multipv));
      const deep = async (fen: string): Promise<EngineLine | undefined> => (await look(fen, { nodes: DEEP, multipv: 1 }))[0];
      for (let job = more(); job; job = more()) {
        const { m, uci } = job;
        const v = await judgeFear(m, uci, look, NODES);
        if (!v) continue;
        const me = sideOf(m.fenBefore), them = other(me), last = { fen: m.fenBefore, uci: m.uci };
        const lost = r0(await deep(after(fearBoard(m)!, uci)!), uci, fearBoard(m)!, me);
        const kind = /only put it off/.test(v.say) ? 'only put it off' : /did not stop it/.test(v.say) ? 'did not stop it' : /did stop it/.test(v.say) ? 'did stop it' : /right to worry/.test(v.say) ? 'left open' : 'no threat';
        const k = (n[kind] ??= { said: 0, wrong: 0 });
        k.said++;
        if (/would have hurt you/.test(v.say)) soft.push(`${v.say}  [${m.fenBefore}]`);
        if (kind === 'no threat') {
          // "nothing is lost": a deeper look must not see them win something
          if (/nothing is lost/.test(v.say) && lost) { k.wrong++; wrong.push(`${v.say}  | it wins ${gainWords(lost)}  [${m.fenBefore}] ${m.san}`); }
          continue;
        }
        if (kind === 'left open') continue;
        // what the feared move wins now, counted from before his own move
        const then = legal(m.fenAfter, uci) ? after(m.fenAfter, uci) : null;
        const mate = !!then && load(then)!.isCheckmate();
        const r = then && !mate && load(then)!.moves().length ? await deep(then) : undefined;
        const now = mate || (r?.mate !== undefined && r.mate < 0) ? 'mate' : then && r ? winsBack(them, last, m.fenAfter, [uci, ...r.pv], r, me) : null;
        // what their best answer wins
        const g = await deep(m.fenAfter);
        const best = g ? (g.mate !== undefined && g.mate > 0 ? 'mate' : winsBack(them, last, m.fenAfter, g.pv, g, them)) : null;
        // where nothing is won, "it did not stop it" stands on their best answer being that very move, and on what it costs
        const hurts = !!r && !!g && g.pv[0] === uci && m.winBefore - r.win >= 8 && m.kind !== 'chance' && m.kind !== 'better';
        const ok = kind === 'did stop it' ? !now : kind === 'did not stop it' ? !!now || hurts : !!best;
        if (ok) continue;
        k.wrong++;
        const word = (x: typeof now) => (x === 'mate' ? 'mate' : x ? gainWords(x) : 'nothing');
        wrong.push(`${v.say}  | now it wins ${word(now)}, their best ${g ? san(m.fenAfter, g.pv[0]) : '?'} wins ${word(best)}  [${m.fenBefore}] ${m.san}, ${m.kind}`);
      }
      engine.close();
    }));
    console.log(JSON.stringify({ moments: every.length, moves: jobs.length, asked: Math.min(next, jobs.length), ...n, seconds: Math.round((Date.now() - t0) / 1000) }, null, 1));
    console.log(`\nnot so (${wrong.length}):\n${wrong.slice(0, 40).join('\n')}`);
    console.log(`\n"would have hurt you" (${soft.length}):\n${soft.slice(0, 12).join('\n')}`);
    expect(jobs.length).toBeGreaterThan(0);
  }, 3_600_000);
});
