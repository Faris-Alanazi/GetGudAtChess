// Is everything true that the coach answers in a lesson without any AI? For the costly moves of the player's saved games it makes
// the answers he could get (what he feared, what he planned, a move he tries, "what if I play this?", "who guards this square?",
// "Test me") for a few moves each, and looks at every sentence twice:
//   1. with the check the AI's own sentences go through (server/coach/check.ts): the moves are possible, the pieces stand there,
//      and they belong to the side the sentence says;
//   2. with a second look of the engine, at least four times deeper than the one the sentence was made with: is it still so?
// Costs nothing: no AI, only the local engine. It only READS the saved data.
//   AUDIT_DATA   folder with the saved data (default: local-data of this app)
//   AUDIT_PART   words (only the first look, with a small engine: about 3 seconds a moment) or deep (only the second one,
//                without "Test me", which looks twice by itself: about a minute a moment). Default: deep
//   AUDIT_COUNT  how many moments to look at, spread over all games (default 30)
//   AUDIT_SEED   another number, other moves
//   AUDIT_NODES  the size of the lesson's own look, or a few of them to compare, "300000,1000000" (default: the app's own)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/lesson-sentences.audit.ts --silent=false
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../src/contracts/types';
import { judgeAnswer, judgeFear, judgePlan, askBoard, fearBoard, planBoard } from '../../src/coach/brain/judge';
import { guardsWords, tryOut } from '../../src/coach/brain/hear/replies';
import { sceneWords } from '../../src/coach/brain/lesson';
import { allMoments, type LessonMoment } from '../../src/coach/brain/moments';
import { testQuestion, testsFor } from '../../src/coach/brain/whatIf';
import { load } from '../../src/core/board';
import { parseGame } from '../../src/core/pgn';
import { THREAT } from '../../src/ui/hints/threat';
import { other, type Side } from '../../src/core/line';
import { NODES as LESSON_NODES } from '../../src/coach/brain/looks';
import { after, cachedLook, wins, type Look } from '../../src/why/why';
import { gamesAndAnalyses, setDataDir } from '../../server/coach/data';
import { checkSentence, findMentions, normSan, playLine, takeSentences, type CheckContext } from '../../server/coach/check';
import { closeEngine, getEngine } from '../../server/coach/nodeEngine';

const WORDS_ONLY = process.env.AUDIT_PART === 'words';
const LOOKS = process.env.AUDIT_NODES?.split(',').map(Number) ?? [WORDS_ONLY ? 15_000 : LESSON_NODES];
const COUNT = Number(process.env.AUDIT_COUNT) || 30;
const DEEP = WORDS_ONLY ? LOOKS[0] : 4 * Math.max(...LOOKS);
let seed = Number(process.env.AUDIT_SEED) || 7;
const chance = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 2 ** 24; };
const swap = (s: string) => s.replace(/\b(your|their)\b/gi, (w) => ({ your: 'their', their: 'your', Your: 'Their', Their: 'Your' })[w] ?? w);
const sideOf = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** A few moves to try on a board: takes and checks first (those are what people name), then anything. */
function some(fen: string | null, n: number): string[] {
  const c = fen && load(fen);
  if (!c) return [];
  const all = c.moves({ verbose: true }).map((m) => ({ uci: m.from + m.to + (m.promotion ?? ''), w: chance() + (m.captured ? 0.6 : 0) + (/[+#]/.test(m.san) ? 0.5 : 0) }));
  return all.sort((a, b) => b.w - a.w).slice(0, n).map((x) => x.uci);
}

describe('the answers of the lesson without AI', () => {
  it('are true', async () => {
    setDataDir(process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data'));
    const engine = getEngine(process.cwd());
    const look: Look = cachedLook((fen, o) => engine.analyse(fen, o.nodes, o.multipv));
    const deep = async (fen: string): Promise<EngineLine | undefined> => (await look(fen, { nodes: DEEP, multipv: 1 }))[0];
    const { games, analyses } = await gamesAndAnalyses();
    const every: { m: LessonMoment; fens: string[]; sans: string[] }[] = [];
    for (const g of games) {
      const a = analyses[g.id];
      if (!a) continue;
      let moves;
      try { moves = parseGame(g.pgn).moves; } catch { continue; }
      const fens = moves.flatMap((x) => [x.fenBefore, x.fenAfter]), sans = moves.map((x) => normSan(x.san));
      for (const m of allMoments(g, a)) every.push({ m, fens, sans });
    }
    const step = Math.max(1, Math.floor(every.length / COUNT));
    const chosen = every.filter((_, i) => i % step === 0).slice(0, COUNT);
    const n = { moments: chosen.length, of: every.length, sentences: 0, stopped: 0, swapped: 0, caught: 0, claims: 0, doubtful: 0 };
    const kinds: Record<string, { claims: number; doubtful: number }> = {};
    const stopped: string[] = [], doubtful: string[] = [];
    const t0 = Date.now();

    for (const { m, fens, sans } of chosen) {
      const me = sideOf(m.fenBefore), them = other(me);
      let NODES = LOOKS[0];
      /** 1. the words against the board. `lines`: what is played from which board, so that its moves may be named. */
      const read = (text: string, board: string, lines: [string, string[]][]) => {
        const played = lines.flatMap(([fen, ucis]) => { const l = playLine(fen, ucis); return l.ok ? l.moves : []; });
        const known = [...fens, board, ...lines.map((l) => l[0]), ...played.map((x) => x.fenAfter)], his = new Set(known);
        const ctx: CheckContext = { positions: [board], knownPositions: known, allowedSans: new Set([...sans, ...played.map((x) => normSan(x.san))]), himIn: (f) => (his.has(f) ? me : undefined) };
        for (const s of takeSentences(text, true).sentences) {
          n.sentences++;
          const r = checkSentence(s, ctx);
          if (!r.ok) { n.stopped++; stopped.push(`${r.reason}  <-  ${s}  [${board}]`); }
          // the same sentence with the two sides mixed up must not pass: a check that lets everything through proves nothing
          if (!findMentions(s).some((x) => (x.kind === 'placement' || x.kind === 'spoken') && x.owner)) continue;
          n.swapped++;
          if (!checkSentence(swap(s), ctx).ok) n.caught++;
        }
      };
      /** 2. what a sentence claims against a deeper look. `ok` null: this sentence claims nothing the engine can answer. */
      const claim = (kind: string, text: string, ok: boolean | null, seen: string) => {
        if (ok === null || WORDS_ONLY) return;
        const k = (kinds[LOOKS.length > 1 ? `${kind}, ${NODES}` : kind] ??= { claims: 0, doubtful: 0 });
        n.claims++; k.claims++;
        if (!ok) { n.doubtful++; k.doubtful++; doubtful.push(`${LOOKS.length > 1 ? `${NODES} ` : ''}${kind}: ${text}  (${seen})  [${m.fenBefore}]`); }
      };
      const p = (x: number): string => x.toFixed(0);

      read(sceneWords(m), m.fenBefore, [[m.fenBefore, [m.uci]], ...(m.prev ? [[m.prev.fen, [m.prev.uci]] as [string, string[]]] : [])]);
      for (const x of m.why.steps) read(x.text, x.where === 'before' ? m.fenBefore : m.fenAfter, [[m.fenBefore, m.best.line.slice(0, 9)], [m.fenAfter, m.refutation.slice(0, 9)]]);
      const c = load(m.fenBefore)!;
      for (const row of c.board()) for (const q of row) if (q) read(guardsWords(m.fenBefore, q.square, m.color) ?? '', m.fenBefore, []);

      const fear = fearBoard(m), plan = planBoard(m);
      const start = askBoard(m);
      const fears = some(fear, 3), plans = some(plan, 3), picks = m.ask ? some(start, 3) : [], ifHe = some(m.fenBefore, 3), ifThey = some(m.fenAfter, 2);
      for (NODES of LOOKS) {
      // "I was afraid of this move"
      for (const uci of fears) {
        const v = await judgeFear(m, uci, look, NODES);
        if (!v) continue;
        const then = after(fear!, uci)!, r = await deep(then);
        read(v.say, fear!, [[fear!, [uci, ...(r?.pv ?? [])]], [m.fenBefore, [m.uci]], ...(v.reply ? [[v.reply.fen, [v.reply.uci]] as [string, string[]]] : [])]);
        if (!r) continue;
        const costs = m.winBefore - r.win, mates = r.mate !== undefined && r.mate < 0;
        claim('fear', v.say, v.thinking === 'imagined' ? !mates && costs < THREAT.minGain + 5 : mates || costs >= THREAT.minGain - 5, `costs ${p(costs)}`);
      }
      // "I wanted to play this next"
      for (const uci of plans) {
        const v = await judgePlan(m, uci, look, NODES);
        if (!v) continue;
        const then = after(plan!, uci)!, r = await deep(then);
        read(v.say, plan!, [[plan!, [uci, ...(r?.pv ?? [])]], [m.fenBefore, [m.uci]], [m.fenBefore, [uci]], ...(v.reply ? [[v.reply.fen, [v.reply.uci]] as [string, string[]]] : [])]);
        if (!r) continue;
        const won = r.mate !== undefined && r.mate < 0 ? true : !!wins(me, plan!, [uci, ...r.pv], r, them);
        const lost = !!wins(them, plan!, [uci, ...r.pv], r, them);
        claim('plan', v.say, v.thinking !== 'empty' ? won : /and win /.test(v.say) ? lost : !won, `won ${won}, lost ${lost}`);
        if (v.thinking === 'late') {
          const now = after(m.fenBefore, uci)!, d = await deep(now), b = await deep(m.fenBefore);
          claim('plan, playable at once', v.say, !d || !b ? null : b.win - (100 - d.win) < 8, d && b ? `best ${p(b.win)}, this ${p(100 - d.win)}` : '');
        }
      }
      // his answer to the question on the board
      if (m.ask) {
        const b = await deep(m.fenBefore), g = await deep(m.fenAfter);
        for (const uci of [...new Set([...picks, ...(m.ask === 'reply' && m.refutation[0] ? [m.refutation[0]] : []), ...(m.ask === 'move' ? m.lines.slice(0, 2).map((l) => l.uci) : [])])]) {
          const v = await judgeAnswer(m, uci, look, NODES);
          const then = after(start, uci);
          if (!v || !then) continue;
          const r = await deep(then);
          read(v.say, start, [[start, [uci, ...(r?.pv ?? [])]], [m.fenBefore, [m.uci]], [m.fenBefore, [m.best.uci]], ...(v.reply ? [[v.reply.fen, [v.reply.uci]] as [string, string[]]] : [])]);
          if (!r || !b || !g || uci === m.uci) continue;
          if (m.ask === 'move') {
            const loss = b.win - (100 - r.win), his = b.win - (100 - g.win);
            claim('my move', v.say, v.how === 'yes' ? loss < 8 : v.how === 'near' ? loss < his + 2 && loss > 0.5 : loss > 3, `best ${p(b.win)}, this ${p(100 - r.win)}, his ${p(100 - g.win)}`);
          } else {
            const costs = m.winBefore - r.win, mates = r.mate !== undefined && r.mate < 0;
            claim('their move', v.say, v.how === 'yes' ? mates || costs >= THREAT.minGain - 5 : v.how === 'near' ? costs > 0 : !mates && costs < THREAT.minGain + 5, `costs ${p(costs)}`);
          }
        }
      }
      // "What if I play this?", "And if they take back?"
      for (const [fen, tries] of [[m.fenBefore, ifHe], [m.fenAfter, ifThey]] as const) {
        for (const uci of tries) {
          const t = await tryOut(fen, uci, m.color, look, NODES);
          if (!t) continue;
          const then = after(fen, uci)!, r = await deep(then), b = await deep(fen);
          read(t.say, fen, [[fen, [uci, ...(r?.pv ?? [])]], [fen, t.line], [fen, b?.pv.slice(0, 1) ?? []], [fen, (await look(fen, { nodes: NODES, multipv: 1 }))[0]?.pv.slice(0, 1) ?? []]]);
          if (!r || !b) continue;
          if (sideOf(fen) === me) {
            const loss = b.win - (100 - r.win);
            claim('what if I', t.say, /best move here/.test(t.say) ? loss < 6 : /about as good/.test(t.say) ? loss < 8 : /only a little weaker/.test(t.say) ? loss < 14 : /is weaker than|and win |loses at once/.test(t.say) ? loss > 3 : null, `best ${p(b.win)}, this ${p(100 - r.win)}`);
          } else {
            const forThem = !!wins(them, fen, [uci, ...r.pv], r, me), forHim = !!wins(me, fen, [uci, ...r.pv], r, me);
            claim('what if they', t.say, / for them\./.test(t.say) ? forThem || (r.mate ?? 0) < 0 : /and win /.test(t.say) ? forHim || (r.mate ?? 0) > 0 : null, `them ${forThem}, him ${forHim}`);
          }
        }
      }
      }
      // "Test me"
      for (const t of WORDS_ONLY ? await testsFor(m, look, NODES) : []) {
        const then = after(t.fen, t.uci)!;
        for (const s of [t.say, testQuestion(t), t.why]) read(s, t.fen, [[t.fen, [t.uci, ...t.line]], [t.fen, [t.uci]], [then, t.line], [then, m.refutation.slice(0, 1)], [m.fenAfter, m.refutation.slice(0, 1)]]);
      }
    }
    closeEngine();
    console.log(JSON.stringify({ ...n, kinds, seconds: Math.round((Date.now() - t0) / 1000) }, null, 1));
    console.log(`\nstopped by the check of the words (${stopped.length}):\n${stopped.slice(0, 40).join('\n')}`);
    console.log(`\na deeper look does not agree (${doubtful.length}):\n${doubtful.slice(0, 40).join('\n')}`);
    expect(n.sentences).toBeGreaterThan(0);
  }, 3_600_000);
});
