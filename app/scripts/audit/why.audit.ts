// Runs the "why was this a mistake" logic (src/core/why.ts) over every costly move in the saved analyses.
// No engine. It checks that an explanation never breaks and that every drawing fits its board, counts the
// kinds of explanation, and writes examples to read through.
//   AUDIT_OUT   folder for the report (default: the system's temp folder + /chess-audit)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chess, type Square } from 'chess.js';
import type { GameAnalysis } from '../../src/contracts/types';
import { explainMove } from '../../src/core/why';

const appRoot = process.cwd();
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');

function readAll<T>(collection: string): T[] {
  const dir = path.join(appRoot, 'local-data', collection);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}

/** Can the other side take back on the same square after this capture? */
function takesBack(fen: string, uci: string): boolean {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4, 5) || undefined });
  return c.moves({ verbose: true }).some((m) => m.to === uci.slice(2, 4) && !!m.captured);
}

/**
 * What a quiet sentence says about a piece ("it attacks your knight on e7", "it pins their bishop on d7 to the queen"),
 * looked up again with plain chess.js on the position after that move. Null: true, or nothing to look up.
 */
function wrongClaim(fen: string, uci: string, text: string, their: 'your' | 'their'): string | null {
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4, 5) || undefined });
  const it = /\b(attacks|pins) (your|their) (pawn|knight|bishop|rook|queen) on ([a-h][1-8])(?: to the (\w+))?/.exec(text);
  const foe = m.color === 'w' ? 'b' : 'w';
  if (it) {
    const p = c.get(it[4] as Square);
    if (it[2] !== their) return 'the wrong side';
    if (p?.type !== TYPE[it[3]] || p.color !== foe) return `no such ${it[3]} on ${it[4]}`;
    if (!c.attackers(it[4] as Square, m.color).includes(m.to)) return `nothing attacked on ${it[4]} by the piece on ${m.to}`;
    if (it[1] === 'pins') {
      const [dx, dy] = [Math.sign(it[4].charCodeAt(0) - m.to.charCodeAt(0)), Math.sign(Number(it[4][1]) - Number(m.to[1]))];
      let [x, y] = [it[4].charCodeAt(0) + dx, Number(it[4][1]) + dy];
      while (x >= 97 && x <= 104 && y >= 1 && y <= 8 && !c.get(`${String.fromCharCode(x)}${y}` as Square)) { x += dx; y += dy; }
      const behind = c.get(`${String.fromCharCode(x)}${y}` as Square);
      if (behind?.type !== TYPE[it[5]] || behind.color !== foe) return `no ${it[5]} behind ${it[4]}`;
    }
  }
  if (/gives check/.test(text) && !c.inCheck()) return 'no check';
  const pawns = c.board().flat().filter((p) => p?.type === 'p');
  if (/no pawn is in its way/.test(text) && pawns.some((p) => p!.square[0] === m.to[0])) return 'a pawn on that file';
  const ahead = (sq: string) => (m.color === 'w' ? Number(sq[1]) > Number(m.to[1]) : Number(sq[1]) < Number(m.to[1]));
  const beside = (sq: string) => Math.abs(sq.charCodeAt(0) - m.to.charCodeAt(0));
  if (/passed pawn/.test(text) && pawns.some((p) => p!.color === foe && beside(p!.square) <= 1 && ahead(p!.square))) return 'not a passed pawn';
  if (/can chase it away/.test(text) && pawns.some((p) => p!.color === foe && beside(p!.square) === 1 && ahead(p!.square))) return 'a pawn can chase it';
  return null;
}
/**
 * What a quiet sentence says the better move does about their best answer ("it takes the square e5 before their pawn gets there",
 * "after it, queen to b6 lets you take the queen there"), looked up again. Undefined: the sentence says nothing of the kind.
 */
function wrongStop(fen: string, best: string, played: string, reply: string, text: string): string | null | undefined {
  const at = (from: string, uci: string) => { const c = new Chess(from); const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4, 5) || undefined }); return { c, m }; };
  const { m: r } = at(at(fen, played).c.fen(), reply), { c, m: b } = at(fen, best);
  const can = c.moves({ verbose: true }).some((x) => x.from === r.from && x.to === r.to && c.get(r.from)?.type === r.piece);
  if (/^it takes the square/.test(text)) return can || b.to !== r.to || !text.includes(` ${r.to} before`) ? 'the square is still free' : null;
  if (/^it blocks the way/.test(text)) return can || c.inCheck() ? 'the way is open' : null;
  if (/ has to wait$/.test(text)) return can || !c.inCheck() ? 'no check that stops it' : null;
  if (/^it stops \w+ from castling/.test(text)) return can || !/^O-O/.test(r.san) ? 'they can still castle' : null;
  if (/ before it (?:takes|goes)/.test(text)) return b.captured !== r.piece || !(b.to === r.from || b.flags.includes('e')) ? 'that piece was not taken' : null;
  if (/^it moves your .* away before|^it moves their .* away before/.test(text)) return b.from !== r.to || !r.captured ? 'that piece was not the one they take' : null;
  const falls = /^after it, .* lets (?:you|them) take (?:the|your|their) (\w+) (?:there|on ([a-h][1-8]))$/.exec(text);
  if (!falls) return undefined;
  if (!can) return 'that answer cannot be played';
  const on = (falls[2] ?? r.to) as Square;
  // once with their answer to the better move, once with the same answer to the played one: only the first may lose the piece
  const lost = (from: string) => {
    const { c: d } = at(from, reply);
    if (d.get(on)?.type !== TYPE[falls[1]]) return false;
    return d.moves({ verbose: true }).some((x) => (x.to === on && !!x.captured) && (() => {
      const { c: e } = at(d.fen(), x.from + x.to + (x.promotion ?? ''));
      const back = e.moves({ verbose: true }).some((y) => y.to === on && !!y.captured);
      return !back || VALUE[x.piece === 'k' ? 'q' : x.piece] <= VALUE[x.captured!] || d.attackers(on, x.color).length > d.attackers(on, x.color === 'w' ? 'b' : 'w').length;
    })());
  };
  return lost(c.fen()) ? null : `nothing falls on ${on}`;
}
const TYPE: Record<string, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const PIECE = '(?:a|your|their|two|three) (?:pawn|knight|bishop|rook|queen)s?';
const PIECES = `${PIECE}(?:(?:, | and )${PIECE})*`;
const CLAIM = new RegExp(`\\b(?:won|wins?) (${PIECES})(?: for (${PIECES}))?`, 'g');
const worth = (words = ''): number => [...words.matchAll(/(\w+) (pawn|knight|bishop|rook|queen)/g)]
  .reduce((n, [, many, piece]) => n + (many === 'two' ? 2 : many === 'three' ? 3 : 1) * VALUE[TYPE[piece]], 0);

/**
 * What a step says is won ("they win your knight for a pawn", further on "After that they win a rook too"), counted again with
 * plain chess.js along the engine's line. There must be a point where the takes are over and just that is won; when the
 * sentence tells the whole line, it is where the telling ends. `skip`: how many moves stand before the first one that is told.
 */
function wrongWin(fen: string, ucis: readonly string[], skip: number, text: string): { claims: number; wrong: string | null } {
  const c = new Chess(fen);
  const won: number[] = [], takes: boolean[] = [];
  for (const u of ucis) {
    try {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.slice(4, 5) || undefined });
      const gain = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
      won.push((won[won.length - 1] ?? 0) + (takes.length % 2 === skip ? gain : -gain));
      takes.push(gain > 0);
    } catch {
      break;
    }
  }
  const told = /The engine's line: ([^.]+)\./.exec(text)?.[1];
  // "a new queen" and "material" have no number: then what comes "after that" cannot be added up
  const named = text.split(' After that ')[0].search(CLAIM) >= 0;
  let said = 0, claims = 0;
  for (const [, more, less] of named ? text.matchAll(CLAIM) : []) {
    said += worth(more) - worth(less);
    if (!won.some((n, k) => n === said && !takes[k + 1])) return { claims, wrong: `says ${said} are won, and no point of the line wins just that` };
    if (!claims++ && told && !told.includes('a few moves later') && won[skip + told.split(', then ').length - 1] !== said) return { claims, wrong: `says ${said} are won, and the moves it tells win something else` };
  }
  return { claims, wrong: null };
}

describe('why: every costly move in the saved games', () => {
  it('always gives an explanation whose drawings fit the board', () => {
    const analyses = readAll<GameAnalysis>('analyses');
    const counts: Record<string, number> = {};
    const examples: Record<string, string[]> = {};
    const faults: string[] = [];
    let total = 0;
    let none = 0;
    let held = 0;
    const quiet = { all: 0, reason: 0, claims: 0, stops: 0 };
    let wins = 0;
    for (const a of analyses) {
      for (const m of a.moves) {
        if (m.loss < 10) continue;
        total++;
        const why = explainMove({
          fenBefore: m.fenBefore, uci: m.uci, refutation: m.refutation, bestLine: m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : undefined),
          mine: m.isPlayer,
        });
        if (!why) {
          none++;
          continue;
        }
        const key = `${why.kind}${why.mechanism ? `/${why.mechanism}` : ''}`;
        counts[key] = (counts[key] ?? 0) + 1;
        const where = `${a.gameId} ply ${m.ply}`;
        // every arrow starts on a piece and every marked square is on the board shown
        for (const s of why.steps) {
          const fen = s.where === 'before' ? m.fenBefore : m.fenAfter;
          const board = new Chess(fen);
          for (const ar of s.arrows) if (!board.get(ar.from as Square)) faults.push(`${where}: an arrow starts on the empty square ${ar.from} (${key})`);
          if (!s.text.trim() || /undefined|null|NaN/.test(s.text)) faults.push(`${where}: a broken sentence (${key}): ${s.text}`);
        }
        // "it does not matter that it is protected" is only true where something can take back
        if (/does not matter that the \w+ is protected/.test(why.summary)) {
          const [fen, uci] = [m.fenBefore, m.lines?.[0]?.pv[0] ?? m.bestUci];
          if (uci && !takesBack(fen, uci)) faults.push(`${where}: called protected, and nothing can take back (${key}): ${why.summary}`);
        }
        if (/does not help that the \w+ is protected/.test(why.summary) && m.refutation?.[0] && !takesBack(m.fenAfter, m.refutation[0])) {
          faults.push(`${where}: called protected, and nothing can take back (${key}): ${why.summary}`);
        }
        if (/it cannot take back:|It looks protected, but/.test(why.summary)) {
          held++;
          (examples['a guard that cannot take back'] ??= []).push(`${where} | ${m.fenBefore} | ${why.summary}`);
        }
        if (why.kind === 'quiet') {
          const best = m.lines?.[0]?.pv[0] ?? m.bestUci, reply = m.refutation?.[0];
          const better = /Better was [^:]+: ([^.]+)\./.exec(why.summary)?.[1];
          const stop = better && best && reply ? wrongStop(m.fenBefore, best, m.uci, reply, better) : undefined;
          if (stop !== undefined) quiet.stops++;
          if (stop) faults.push(`${where}: ${stop}: ${m.fenBefore} ${why.summary} | ${why.steps[1]?.text}`);
          const answer = /best answer is [^:]+: ([^.]+)\./.exec(why.steps[1]?.text ?? '')?.[1];
          const looked = [
            ...(better && best && stop === undefined ? [wrongClaim(m.fenBefore, best, better, m.isPlayer ? 'their' : 'your')] : []),
            ...(answer && reply ? [wrongClaim(m.fenAfter, reply, answer, m.isPlayer ? 'your' : 'their')] : []),
          ];
          quiet.all++;
          quiet.claims += looked.length;
          if (looked.length || !/higher than [^.]+\.$/.test(why.summary)) quiet.reason++;
          if (!!why.bare !== / higher than /.test(why.summary)) faults.push(`${where}: called bare or not, and the words say otherwise: ${why.summary}`);
          for (const wrong of looked) if (wrong) faults.push(`${where}: ${wrong}: ${why.summary} | ${why.steps[1]?.text}`);
        }
        const bestLine = m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : []);
        for (const s of why.steps) {
          const { claims, wrong } = wrongWin(m.fenBefore, s.where === 'before' ? bestLine : [m.uci, ...(m.refutation ?? [])], s.where === 'before' ? 0 : 1, s.text);
          wins += claims;
          if (wrong) faults.push(`${where}: ${wrong} (${key}): ${s.text}`);
        }
        if (/undefined|null|NaN/.test(why.summary)) faults.push(`${where}: a broken summary (${key}): ${why.summary}`);
        const list = (examples[key] ??= []);
        if (list.length < 6) {
          list.push([
            `${where} | ${m.isPlayer ? "player's" : "opponent's"} ${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san} (lost ${Math.round(m.loss)}) | ${m.fenBefore}`,
            `   punished by: ${(m.refutation ?? []).slice(0, 6).join(' ')} | best line: ${(m.lines?.[0]?.pv ?? [m.bestUci]).slice(0, 5).join(' ')}`,
            `   SUMMARY: ${why.summary}`,
            ...why.steps.map((s, k) => `   ${k + 1}. [${s.where}] ${s.text}  arrows ${s.arrows.map((x) => `${x.from}${x.to}:${x.color}`).join(',') || '-'}  squares ${s.squares.map((x) => `${x.square}:${x.color}`).join(',') || '-'}`),
          ].join('\n'));
        }
      }
    }
    mkdirSync(outDir, { recursive: true });
    const lines = [
      `costly moves (10 points or more): ${total}; no explanation possible: ${none}; a guard that cannot take back: ${held}`,
      `quiet mistakes: ${quiet.all}, with a reason: ${quiet.reason}; sentences looked up again: ${quiet.claims}, about their answer: ${quiet.stops}`,
      `what is won, counted again: ${wins}`,
      ...Object.entries(counts).sort((x, y) => y[1] - x[1]).map(([k, n]) => `  ${String(n).padStart(5)}  ${k}`),
      '',
      `faults: ${faults.length}`,
      ...faults.slice(0, 40),
      '',
      ...Object.entries(examples).flatMap(([k, list]) => [`===== ${k} =====`, ...list, '']),
    ];
    writeFileSync(path.join(outDir, 'why.txt'), lines.join('\n'));
    expect(faults).toEqual([]);
  });
});
