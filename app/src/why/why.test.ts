import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import type { EngineLine } from '../contracts/types';
import { nullMoveFen } from '../core/board';
import { winPercent } from '../core/win';
import { cachedLook, explainWhy, type Look } from './why';
import { settleLine } from '../core/line';
import { quietFact } from '../core/quiet';

// Hand-made positions with a pretend engine: every position the code asks about is listed, so each test says
// exactly what the engine "saw". A position that is not listed has no lines (the code must then say nothing about it).
function line(uci: string, san: string, score: { cp?: number; mate?: number }, pv: string[] = [uci]): EngineLine {
  return { uci, san, ...score, win: winPercent(score.cp, score.mate), pv, depth: 20 };
}
function fakeEngine(book: Record<string, EngineLine[]>): Look {
  return async (fen) => book[fen] ?? [];
}
function after(fen: string, ...ucis: string[]): string {
  return ucis.reduce((f, u) => playFen(f, u), fen);
}
function playFen(fen: string, uci: string): string {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return c.fen();
}

describe('a hanging piece', () => {
  const fen = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1';
  it('the best move takes it: "Nxe5 wins a knight."', async () => {
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('f3e5', 'Nxe5', { cp: 300 }, ['f3e5', 'e8e7']), line('e1d2', 'Kd2', { cp: 0 })],
    }));
    expect(why?.lines).toEqual([{ q: 'chance', text: 'Nxe5 wins a knight.' }]);
    expect(why?.arrows).toEqual([{ from: 'f3', to: 'e5', tone: 'green', on: 'before' }]);
  });
});

describe('a played move that hangs the queen', () => {
  const fen = '4k3/8/2n5/8/8/8/8/1Q2K3 w - - 0 1';
  it('"After your Qb4, they play Nxb4 and win the queen." with their reply in red', async () => {
    const why = await explainWhy({ fen, played: 'b1b4' }, fakeEngine({
      [fen]: [line('b1b7', 'Qb7', { cp: 600 }, ['b1b7', 'c6e5']), line('b1b2', 'Qb2', { cp: 590 })],
      [after(fen, 'b1b4')]: [line('c6b4', 'Nxb4', { cp: 300 }, ['c6b4', 'e1d2'])],
    }));
    expect(why?.lines[0]).toEqual({ q: 'threat', text: 'After your Qb4, they play Nxb4 and win the queen.' });
    expect(why?.arrows).toContainEqual({ from: 'c6', to: 'b4', tone: 'red', on: 'afterPlayed' });
    expect(why?.lines[1]).toEqual({ q: 'better', text: 'Better: Qb7. It attacks their knight on c6.' });
  });
  it('the opponent\'s move is never explained under his questions, in any voice', async () => {
    const why = await explainWhy({ fen, played: 'b1b4', mine: false }, fakeEngine({
      [fen]: [line('b1b7', 'Qb7', { cp: 600 }, ['b1b7', 'c6e5'])],
      [after(fen, 'b1b4')]: [line('c6b4', 'Nxb4', { cp: 300 }, ['c6b4', 'e1d2'])],
    }));
    expect(why).toBeNull();
  });
});

describe('a fork', () => {
  const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
  it('"Nc7+ forks their king and rook and wins a rook." (the take comes two half-moves later; the board proves the fork)', async () => {
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('b5c7', 'Nc7+', { cp: 500 }, ['b5c7', 'e8d7', 'c7a8'])],
    }));
    expect(why?.lines[0]).toEqual({ q: 'chance', text: 'Nc7+ forks their king and rook and wins a rook.' });
  });
});

describe('a pin', () => {
  const fen = '4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1';
  it('"d5 attacks their pinned knight and wins a knight." (the pinned knight cannot run)', async () => {
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('d4d5', 'd5', { cp: 550 }, ['d4d5', 'e8e7', 'd5c6', 'e7d6'])],
    }));
    expect(why?.lines[0]).toEqual({ q: 'chance', text: 'd5 attacks their pinned knight and wins a knight.' });
  });
});

describe('a back-rank mate', () => {
  const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
  it('"Ra8# is checkmate on the back rank."', async () => {
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('a1a8', 'Ra8#', { mate: 1 })] }));
    expect(why?.lines).toEqual([{ q: 'chance', text: 'Ra8# is checkmate on the back rank.' }]);
  });
  it('a missed mate says so, under Better? (what was better, on his own move)', async () => {
    const f2 = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
    const why = await explainWhy({ fen: f2, played: 'g2g3' }, fakeEngine({
      [f2]: [line('a1a8', 'Ra8#', { mate: 1 }), line('g2g3', 'g3', { cp: 400 })],
      [after(f2, 'g2g3')]: [line('g8f8', 'Kf8', { cp: -400 }, ['g8f8', 'a1a8', 'f8e7'])],
    }));
    expect(why?.lines).toEqual([{ q: 'better', text: 'Missed: Ra8# is checkmate on the back rank.' }]);
  });
});

describe('a stopped threat', () => {
  const fen = '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1';
  it('"Nc3 stops their dxe4, which would win a knight." with their threat in red', async () => {
    const nul = nullMoveFen(fen)!;
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('e4c3', 'Nc3', { cp: 200 }, ['e4c3', 'e8e7'])],
      [nul]: [line('d5e4', 'dxe4', { cp: 250 }, ['d5e4', 'e1e2'])],
    }));
    expect(why?.lines).toEqual([{ q: 'threat', text: 'Nc3 stops their dxe4, which would win a knight.' }]);
    expect(why?.arrows).toContainEqual({ from: 'd5', to: 'e4', tone: 'red', on: 'before' });
  });
  it('a threat that is not real (gain under 10 points) is never mentioned', async () => {
    const nul = nullMoveFen(fen)!;
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('e4c3', 'Nc3', { cp: 200 }, ['e4c3', 'e8e7'])],
      [nul]: [line('e8e7', 'Ke7', { cp: -190 }, ['e8e7'])],
    }));
    expect(why?.lines.some((l) => /stops/i.test(l.text))).toBe(false);
  });
  it('a threat only just over the line (12 points) is not named: a deeper look could flip it', async () => {
    const nul = nullMoveFen(fen)!;
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('e4c3', 'Nc3', { cp: 200 }, ['e4c3', 'e8e7'])],
      [nul]: [line('d5e4', 'dxe4', { cp: -40 }, ['d5e4', 'e1e2'])],
    }));
    expect(why?.lines.some((l) => /stops/i.test(l.text))).toBe(false);
  });
  it('a real threat that wins nothing concrete is never named ("Stops their O-O" would confuse)', async () => {
    const nul = nullMoveFen(fen)!;
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('e4c3', 'Nc3', { cp: 200 }, ['e4c3', 'e8e7'])],
      [nul]: [line('e8d7', 'Kd7', { cp: 250 }, ['e8d7', 'e1e2'])],
      [after(fen, 'e4c3', 'e8d7')]: [line('e1e2', 'Ke2', { cp: 200 }, ['e1e2'])],
    }));
    expect(why?.lines.some((l) => /stops/i.test(l.text))).toBe(false);
  });
});

describe('words stay simple', () => {
  it('a knight for a bishop cancels out: "wins a pawn", not "a bishop and a pawn for a knight"', async () => {
    // Nxd5 exd5 Rxd5: white takes a bishop and a pawn and loses a knight
    const fen = '4k3/8/4p3/3b4/8/2N5/8/3RK3 w - - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('c3d5', 'Nxd5', { cp: 450 }, ['c3d5', 'e6d5', 'd1d5', 'e8e7'])],
    }));
    expect(why?.lines[0].text).toBe('Nxd5 wins a pawn.');
  });
  it('a check that wins nothing is not called "a quiet move"', async () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('a1a8', 'Ra8+', { cp: 500 }, ['a1a8', 'e8e7'])] }));
    expect(why?.lines).toEqual([{ q: 'better', text: 'No quick tactic: it gives check.' }]);
  });
  it('a fact the played move shares is not given as the reason ("Better: O-O, it castles" after O-O-O)', async () => {
    const fen = 'r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1';
    const why = await explainWhy({ fen, played: 'e8c8', loss: 8 }, fakeEngine({
      [fen]: [line('e8g8', 'O-O', { cp: 300 }, ['e8g8', 'e1e2'])],
      [after(fen, 'e8c8')]: [line('e1e2', 'Ke2', { cp: -250 }, ['e1e2'])],
    }));
    expect(why?.lines.some((l) => /castles/.test(l.text))).toBe(false);
  });
  it('the saved loss decides "about as good" when it is given', async () => {
    const fen = '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1';
    const why = await explainWhy({ fen, played: 'h2h3', loss: 9 }, fakeEngine({
      [fen]: [line('e1g1', 'O-O', { cp: 30 }, ['e1g1', 'e8e7'])],
      [after(fen, 'h2h3')]: [line('e8e7', 'Ke7', { cp: -25 }, ['e8e7'])],
    }));
    expect(why?.lines[0].text).not.toMatch(/about as good/);
  });
});

describe('a threat it makes', () => {
  const fen = '4k3/8/8/8/8/8/4q3/R3K3 w - - 0 1';
  it('never invents one when the engine does not see it', async () => {
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('e1e2', 'Kxe2', { cp: 500 }, ['e1e2'])] }));
    expect(why?.lines[0].text).not.toMatch(/Threatens/);
  });
  it('"Threatens Rxh7, …" only from the engine\'s own look with a free move', async () => {
    const f = '4k3/7p/8/8/8/8/8/R3K3 w - - 0 1';
    const b = after(f, 'a1a7');
    const nb = nullMoveFen(b)!;
    const why = await explainWhy({ fen: f }, fakeEngine({
      [f]: [line('a1a7', 'Ra7', { cp: 300 }, ['a1a7', 'h7h5'])],
      [nb]: [line('a7h7', 'Rxh7', { cp: 700 }, ['a7h7', 'e8d8'])],
    }));
    expect(why?.lines).toContainEqual({ q: 'chance', text: 'Ra7 threatens Rxh7, winning a pawn.' });
    expect(why?.arrows).toContainEqual({ from: 'a7', to: 'h7', tone: 'blue', on: 'afterBest' });
  });
});

describe('a quiet move', () => {
  it('"No quick tactic: it takes your king out of the middle."', async () => {
    const fen = '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({
      [fen]: [line('e1g1', 'O-O', { cp: 30 }, ['e1g1', 'e8e7']), line('h2h3', 'h3', { cp: 25 })],
    }));
    expect(why?.lines).toEqual([{ q: 'better', text: 'No quick tactic: it takes your king out of the middle.' }]);
  });
  it('"No quick tactic: it brings a new knight out and attacks their pawn on e4."', async () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('g8f6', 'Nf6', { cp: -30 }, ['g8f6', 'e4e5'])] }));
    expect(why?.lines).toEqual([{ q: 'better', text: 'No quick tactic: it brings a new knight out and attacks their pawn on e4.' }]);
  });
  it('nothing provable: says so and invents nothing', async () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('a1a2', 'Ra2', { cp: 500 }, ['a1a2', 'e8e7'])] }));
    expect(why?.lines).toEqual([{ q: 'better', text: 'No quick tactic: a quiet move.' }]);
  });
  it('a played move worth about the same is "about as good"', async () => {
    const fen = '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1';
    const why = await explainWhy({ fen, played: 'h2h3' }, fakeEngine({
      [fen]: [line('e1g1', 'O-O', { cp: 30 }, ['e1g1', 'e8e7'])],
      [after(fen, 'h2h3')]: [line('e8e7', 'Ke7', { cp: -25 }, ['e8e7'])],
    }));
    expect(why?.lines[0]).toEqual({ q: 'better', text: 'Your h3 is about as good.' });
  });
});

describe('a promotion', () => {
  it('"e8=Q makes a new queen."', async () => {
    const fen = '8/4P3/8/8/8/k7/8/4K3 w - - 0 1';
    const why = await explainWhy({ fen }, fakeEngine({ [fen]: [line('e7e8q', 'e8=Q', { cp: 950 }, ['e7e8q', 'a3b2'])] }));
    expect(why?.lines[0]).toEqual({ q: 'chance', text: 'e8=Q makes a new queen.' });
  });
});

describe('the line rules', () => {
  it('a level trade is no event; a trade that ends a pawn up is', () => {
    const fen = '4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1';
    expect(settleLine(fen, ['f3e5', 'd6e5'])).toBeNull();
    const f2 = '4k3/8/8/4n3/3P4/8/8/4K3 b - - 0 1';
    expect(settleLine(f2, ['e5c4', 'd4d5'])).toBeNull();
  });
  it('a line cut off in the middle of a trade says nothing', () => {
    const fen = '4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1';
    expect(settleLine(fen, ['f3e5'])).toBeNull();
  });
  it('a takeback after the previous move is "takes back", not "wins"', async () => {
    const prev = { fen: '4k3/8/8/8/3n4/8/4B3/4K3 b - - 0 1', uci: 'd4e2' };
    const fen = after(prev.fen, prev.uci);
    const why = await explainWhy({ fen, prev }, fakeEngine({ [fen]: [line('e1e2', 'Kxe2', { cp: 300 }, ['e1e2', 'e8e7'])] }));
    expect(why?.lines[0]).toEqual({ q: 'chance', text: 'Kxe2 takes back the knight.' });
  });
  it('quiet facts come from the board alone', () => {
    expect(quietFact('4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', 'e1g1')).toBe('castles');
    expect(quietFact('4k3/8/8/8/8/8/3P4/4K3 w - - 0 1', 'd2d4')).toBe('space');
  });
});

describe('cache and game end', () => {
  it('asks the engine once per position', async () => {
    const fen = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1';
    const raw = vi.fn(fakeEngine({ [fen]: [line('f3e5', 'Nxe5', { cp: 300 }, ['f3e5', 'e8e7'])] }));
    const look = cachedLook(raw);
    await explainWhy({ fen }, look);
    const calls = raw.mock.calls.length;
    await explainWhy({ fen }, look);
    expect(raw.mock.calls.length).toBe(calls);
  });
  it('a look that failed is asked again, not remembered', async () => {
    const answer = [line('f3e5', 'Nxe5', { cp: 300 }, ['f3e5'])];
    const raw = vi.fn().mockRejectedValueOnce(new Error('no engine')).mockResolvedValue(answer);
    const look = cachedLook(raw);
    await expect(look('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1', { nodes: 1, multipv: 1 })).rejects.toThrow('no engine');
    expect(await look('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1', { nodes: 1, multipv: 1 })).toBe(answer);
    await look('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1', { nodes: 1, multipv: 1 });
    expect(raw).toHaveBeenCalledTimes(2);
  });
  it('no Why for a finished game', async () => {
    const mated = 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1';
    expect(await explainWhy({ fen: mated }, fakeEngine({}))).toBeNull();
  });
});
