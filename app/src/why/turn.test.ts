import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../contracts/types';
import { nullMoveFen } from '../core/board';
import { winPercent } from '../core/win';
import { questionRows } from '../ui/games/review/rows';
import { settleLine } from '../core/line';
import { motifOf } from './motif';
import { explainCard, explainTurn, naturalMoves } from './turn';
import type { Look, Why } from './why';

// The card after THEIR move speaks to the player about the position he faces.
// A pretend engine: every position the code asks about is listed; one that is not listed has no lines.
function line(uci: string, san: string, score: { cp?: number; mate?: number }, pv: string[] = [uci]): EngineLine {
  return { uci, san, ...score, win: winPercent(score.cp, score.mate), pv, depth: 20 };
}
const fakeEngine = (book: Record<string, EngineLine[]>): Look => async (fen) => book[fen] ?? [];
function after(fen: string, ...ucis: string[]): string {
  const c = new Chess(fen);
  for (const u of ucis) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return c.fen();
}
const texts = (why: Why | null, q: string) => (why?.lines ?? []).filter((l) => l.q === q).map((l) => l.text);

describe("a real game: 1.e4 d6 2.d4 Nf6 3.Nc3 g6 4.Bc4 Nxe4", () => {
  const start = new Chess();
  for (const m of ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Bc4']) start.move(m);
  const prev = { fen: start.fen(), uci: 'f6e4' };
  const P = after(prev.fen, 'f6e4');
  const engine = fakeEngine({
    [P]: [
      line('c4f7', 'Bxf7+', { cp: 70 }, ['c4f7', 'e8f7', 'c3e4', 'd6d5', 'e4g5']),
      line('c3e4', 'Nxe4', { cp: 20 }, ['c3e4', 'd6d5', 'c4d3', 'd5e4', 'd3e4']),
    ],
  });

  it('is the position of the brief, with him (White) to move', () => {
    expect(P).toBe('rnbqkb1r/ppp1pp1p/3p2p1/8/2BPn3/2N5/PPP2PPP/R1BQK1NR w KQkq - 0 5');
  });

  it('on their move: Threat? warns of the fork, Chance? gives Bxf7+ first, Better? names Bxf7+', async () => {
    const why = await explainTurn({ fen: P, turn: true, prev }, engine);
    expect(texts(why, 'threat')).toEqual(['If you take back with Nxe4, ...d5 forks your bishop and knight.']);
    expect(texts(why, 'chance')).toEqual(['Bxf7+ first: after ...Kxf7, Nxe4 takes the knight, and ...d5 no longer forks.']);
    expect(texts(why, 'better')).toEqual(['Best: Bxf7+ first, then Nxe4.']);
    // every sentence keeps a proof; the trap and the move order name their motif
    expect(why!.proofs).toHaveLength(why!.lines.length);
    expect(why!.proofs.map((p) => p.kind)).toEqual(['trap', 'first', 'quiet']);
    expect(why!.proofs[0]).toMatchObject({ motif: 'fork', moves: ['c3e4', 'd6d5', 'c4d3', 'd5e4', 'd3e4'], winner: 'b' });
    // the trap is shown on the board after his natural move, with their reply in red
    expect(why!.views[0]).toMatchObject({ on: 'afterTry', fen: after(P, 'c3e4'), move: 'c3e4', label: 'If you play Nxe4' });
    expect(why!.views[0].arrows).toEqual([{ from: 'd6', to: 'd5', tone: 'red', on: 'afterTry' }]);
  });

  it('on his move Bxf7+: Chance? gives the same idea, Threat? finds nothing, Better? says it was the best', async () => {
    const why = await explainCard({ fen: P, played: 'c4f7', mine: true, prev }, engine);
    expect(texts(why, 'chance')).toEqual(['Bxf7+ first: after ...Kxf7, Nxe4 takes the knight, and ...d5 no longer forks.']);
    expect(texts(why, 'threat')).toEqual([]);
    const [, , better] = questionRows(why, { fen: P, played: 'c4f7' });
    expect(better.texts).toEqual(['Bxf7+ was the best move.']);
  });

  it('the fork is proved by the board: the pawn on d5 hits the bishop and the knight, and the line takes one', () => {
    const fenN = after(P, 'c3e4');
    expect(motifOf(fenN, 'd6d5', ['c4d3', 'd5e4', 'd3e4'])).toMatchObject({ kind: 'fork' });
    // after Bxf7+ Kxf7 Nxe4 the bishop is gone: ...d5 hits the knight alone
    expect(motifOf(after(P, 'c4f7', 'e8f7', 'c3e4'), 'd6d5', 'any')?.kind).not.toBe('fork');
  });

  it('the natural moves: the take-back first, then a safe check', () => {
    expect(naturalMoves(P, prev).map((n) => [n.uci, n.how])).toEqual([['c3e4', 'takeback'], ['c4b5', 'check']]);
  });
});

describe('a best move that stops something and threatens something', () => {
  it('names the move in Chance?: the sentence before it speaks about their threat', async () => {
    const f = '4k3/7p/8/3p4/4N3/8/8/R3K3 w - - 0 1';
    const b = after(f, 'a1a7');
    const why = await explainTurn({ fen: f, turn: true }, fakeEngine({
      [f]: [line('a1a7', 'Ra7', { cp: 300 }, ['a1a7', 'h7h5'])],
      [nullMoveFen(f)!]: [line('d5e4', 'dxe4', { cp: 300 }, ['d5e4', 'e1e2'])],
      [after(b, 'd5e4')]: [line('e1e2', 'Ke2', { cp: 300 }, ['e1e2'])],
      [nullMoveFen(b)!]: [line('a7h7', 'Rxh7', { cp: 900 }, ['a7h7', 'e8d8'])],
    }));
    expect(why!.lines.map((l) => l.text)).toEqual([
      'They threaten ...dxe4, which would win a knight.',
      'Ra7 threatens Rxh7, winning a pawn.',
      'Best: Ra7, it stops ...dxe4.',
    ]);
  });
});

describe('each tactic named by the board', () => {
  // the card after their move, for a position where he has a tactic (no previous move needed)
  const chance = async (fen: string, best: EngineLine) => texts(await explainTurn({ fen, turn: true }, fakeEngine({ [fen]: [best] })), 'chance');

  it('a knight fork', async () => {
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    expect(await chance(fen, line('b5c7', 'Nc7+', { cp: 500 }, ['b5c7', 'e8d7', 'c7a8']))).toEqual(['Nc7+ forks their king and rook and wins a rook.']);
  });
  it('a pin', async () => {
    const fen = '4k3/8/2n5/8/3P4/8/8/4KB2 w - - 0 1';
    expect(await chance(fen, line('f1b5', 'Bb5', { cp: 350 }, ['f1b5', 'e8d7', 'd4d5', 'd7d6', 'd5c6', 'd6c7'])))
      .toEqual(['Bb5 pins their knight to their king and wins a knight.']);
  });
  it('a skewer', async () => {
    const fen = '8/8/8/8/r2k4/8/8/4K2R w - - 0 1';
    expect(await chance(fen, line('h1h4', 'Rh4+', { cp: 500 }, ['h1h4', 'd4c3', 'h4a4'])))
      .toEqual(['Rh4+ skewers their king and the rook behind it and wins a rook.']);
  });
  it('a discovered attack', async () => {
    const fen = '3q2k1/5pp1/7p/8/8/3B4/8/3R2K1 w - - 0 1';
    expect(await chance(fen, line('d3h7', 'Bh7+', { cp: 600 }, ['d3h7', 'g8h7', 'd1d8'])))
      .toEqual(['Bh7+ uncovers an attack on their queen and wins the queen for a bishop.']);
  });
  it('a back-rank mate', async () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    expect(await chance(fen, line('a1a8', 'Ra8#', { mate: 1 }))).toEqual(['Ra8# is checkmate on the back rank.']);
  });
  it('a trapped piece', async () => {
    const fen = '4k3/8/8/8/8/8/bPP5/2K5 w - - 0 1';
    expect(await chance(fen, line('b2b3', 'b3', { cp: 300 }, ['b2b3', 'e8d7', 'c1b2', 'd7c6', 'b2a2'])))
      .toEqual(['b3 traps their bishop and wins a bishop.']);
  });
  it('a take-back', async () => {
    const prev = { fen: '4k3/8/8/8/3n4/8/4B3/4K3 b - - 0 1', uci: 'd4e2' };
    const fen = after(prev.fen, prev.uci);
    const why = await explainTurn({ fen, turn: true, prev }, fakeEngine({ [fen]: [line('e1e2', 'Kxe2', { cp: 300 }, ['e1e2', 'e8e7'])] }));
    expect(texts(why, 'chance')).toEqual(['Kxe2 takes back the knight.']);
    expect(texts(why, 'better')).toEqual(['Best: Kxe2, it takes back the knight.']);
  });
  it('a plain win stays plain: no motif without the shape on the board', async () => {
    const fen = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1';
    expect(await chance(fen, line('f3e5', 'Nxe5', { cp: 300 }, ['f3e5', 'e8e7']))).toEqual(['Nxe5 wins a knight.']);
  });
});

describe('Threat? on their move', () => {
  it('what they threaten now, from the null-move look', async () => {
    // Black to move would play ...dxe4 and win the knight; Nc3 stops it
    const fen = '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1';
    const why = await explainTurn({ fen, turn: true }, fakeEngine({
      [fen]: [line('e4c3', 'Nc3', { cp: 200 }, ['e4c3', 'e8e7'])],
      [nullMoveFen(fen)!]: [line('d5e4', 'dxe4', { cp: 250 }, ['d5e4', 'e1e2'])],
    }));
    expect(texts(why, 'threat')).toEqual(['They threaten ...dxe4, which would win a knight.']);
    expect(texts(why, 'better')).toEqual(['Best: Nc3, it stops ...dxe4.']);
    expect(why!.views[0].arrows).toEqual([{ from: 'd5', to: 'e4', tone: 'red', on: 'before' }]);
  });
  it('a natural move that is about as good as the best is never called a trap', async () => {
    const start = new Chess();
    for (const m of ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Bc4']) start.move(m);
    const prev = { fen: start.fen(), uci: 'f6e4' };
    const P = after(prev.fen, 'f6e4');
    const why = await explainTurn({ fen: P, turn: true, prev }, fakeEngine({
      [P]: [
        line('c4f7', 'Bxf7+', { cp: 70 }, ['c4f7', 'e8f7', 'c3e4', 'd6d5', 'e4g5']),
        line('c3e4', 'Nxe4', { cp: 62 }, ['c3e4', 'd6d5', 'c4d3', 'd5e4', 'd3e4']),
      ],
    }));
    expect(texts(why, 'threat')).toEqual([]);
    expect(texts(why, 'chance').some((t) => /first/.test(t))).toBe(false);
  });
});

describe('an in-between check is not a win (5...Kxf7 in the same game)', () => {
  it('...Nxc3 Qf3+ Ke8 Qxc3: the knight is taken back after the check, so nothing is won', () => {
    const nul = 'rnbq1b1r/ppp1pk1p/3p2p1/8/3Pn3/2N5/PPP2PPP/R1BQK1NR b KQ - 0 6';
    expect(settleLine(nul, ['e4c3', 'd1f3', 'f7e8', 'f3c3', 'f8g7', 'g1f3', 'c8e6', 'c1h6', 'g7h6'])).toBeNull();
  });
  it('so the card after Kxf7 does not say "they threaten ...Nxc3, which would win a knight"', async () => {
    const fen = 'rnbq1b1r/ppp1pk1p/3p2p1/8/3Pn3/2N5/PPP2PPP/R1BQK1NR w KQ - 0 6';
    const nul = nullMoveFen(fen)!;
    const why = await explainTurn({ fen, turn: true }, fakeEngine({
      [fen]: [line('c3e4', 'Nxe4', { cp: 60 }, ['c3e4', 'f8g7', 'g1e2'])],
      [nul]: [line('e4c3', 'Nxc3', { cp: 500 }, ['e4c3', 'd1f3', 'f7e8', 'f3c3', 'f8g7', 'g1f3', 'c8e6', 'c1h6', 'g7h6'])],
    }));
    expect(texts(why, 'threat')).toEqual([]);
    expect(texts(why, 'chance')).toEqual(['Nxe4 wins a knight.']);
  });
});

describe('a quiet position', () => {
  it('says so honestly: nothing under Threat? and Chance?, "No quick tactic" under Better?', async () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const why = await explainTurn({ fen, turn: true }, fakeEngine({ [fen]: [line('a1a2', 'Ra2', { cp: 500 }, ['a1a2', 'e8e7'])] }));
    expect(texts(why, 'threat')).toEqual([]);
    expect(texts(why, 'chance')).toEqual([]);
    expect(texts(why, 'better')).toEqual(['Best: Ra2. No quick tactic: a quiet move.']);
  });
});

describe('perspective: the questions are always his', () => {
  const start = new Chess();
  for (const m of ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Bc4']) start.move(m);
  const prev = { fen: start.fen(), uci: 'f6e4' };
  const P = after(prev.fen, 'f6e4');
  const engine = fakeEngine({
    [P]: [line('c4f7', 'Bxf7+', { cp: 70 }, ['c4f7', 'e8f7', 'c3e4', 'd6d5', 'e4g5']), line('c3e4', 'Nxe4', { cp: 20 }, ['c3e4', 'd6d5', 'c4d3', 'd5e4', 'd3e4'])],
  });

  it('on their move, the rows speak to "you" about the position after it, never in their voice', async () => {
    const why = await explainCard({ fen: P, turn: true, prev }, engine);
    const rows = questionRows(why);
    const all = rows.flatMap((r) => r.texts);
    expect(all.length).toBeGreaterThan(0);
    for (const t of all) {
      expect(t).not.toMatch(/^Their\b/);
      expect(t).not.toMatch(/\btheir (chance|best|threat)\b/i);
      expect(t).not.toMatch(/about as good/);
    }
    expect(rows[0].texts[0]).toMatch(/^If you /);
    expect(rows[2].texts[0]).toMatch(/^Best: /);
    // every board a row lights is the position he faces, or a board after a move from it
    for (const v of why!.views) expect(v.on === 'before' ? v.fen : P).toBe(P);
  });

  it('on his move, about what his move did: Threat? is what it allowed', async () => {
    const fen = '4k3/8/2n5/8/8/8/8/1Q2K3 w - - 0 1';
    const why = await explainCard({ fen, played: 'b1b4', mine: true }, fakeEngine({
      [fen]: [line('b1b7', 'Qb7', { cp: 600 }, ['b1b7', 'c6e5']), line('b1b2', 'Qb2', { cp: 590 })],
      [after(fen, 'b1b4')]: [line('c6b4', 'Nxb4', { cp: 300 }, ['c6b4', 'e1d2'])],
    }));
    expect(texts(why, 'threat')).toEqual(['After your Qb4, they play Nxb4 and win the queen.']);
    for (const l of why!.lines) expect(l.text).not.toMatch(/\btheir (chance|best)\b/i);
  });
});
