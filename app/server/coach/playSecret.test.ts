// While he plays, his next move is his to find: what the coach may say and draw, and what its tools leave out.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CoachEvent } from '../../src/coach/protocol';
import { setDataDir } from './data';
import type { CoachEngine } from './nodeEngine';
import { givesAway, keepsSecret, namedHere, secretTools, type Secret } from './playSecret';
import { newSession } from './session';
import type { ToolCtx } from './toolKit';
import { runTool } from './tools';

/** After 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4. Best is taking the knight; castling is as good as anything else. */
const FEN = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const LAST = { to: 'd4', took: false };
const secret = (over: Partial<Secret> = {}): Secret => ({ fen: FEN, him: 'white', good: ['f3d4'], last: LAST, known: new Set(), ...over });

let dir = '';
beforeAll(() => setDataDir((dir = mkdtempSync(path.join(os.tmpdir(), 'coach-secret-test-')))));
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

describe('what a sentence may say while he still looks', () => {
  it.each(['Look for a check, a take or an attack.', 'What does their knight on d4 want?', 'Their knight went to d4.', 'Their knight attacks your knight on f3.', 'Your bishop on c1 cannot move yet.', 'It is about even.',
    'Castle soon, then your king is safe.', 'A fork is one piece that attacks two things at once.', 'Which of your pieces does the least?', 'They want to take on f3.', 'In the Italian you want your pieces out fast.', 'Your king still stands in the middle.',
  ])('fine: %s', (x) => expect(givesAway(x, secret())).toBeNull());

  it.each(['Play knight takes on d4.', 'Nxd4 wins a piece.', 'Take their knight.', 'The knight on d4 hangs.', 'Nobody guards d4.', 'Is d4 safe for them?', 'You can win something on d4.'])('the best move and its square: %s', (x) => expect(givesAway(x, secret())).not.toBeNull());

  it.each(['What about bishop takes on f7?', 'Play d3 and you are fine.', 'Your knight can take on e5.', 'Knight to g5 looks at f7.'])('no other move of his either, it could be a bad one: %s', (x) => expect(givesAway(x, secret())).toMatch(/nobody has named/));

  it('castling is a move to find when it is as good as the best one', () => {
    expect(givesAway('Castle soon, then your king is safe.', secret({ good: ['f3d4', 'e1g1'] }))).not.toBeNull();
  });
  it('says nothing about which move it was', () => {
    for (const x of ['Nxd4 wins a piece.', 'What about bishop takes on f7?', 'Nobody guards d4.']) expect(givesAway(x, secret())).not.toMatch(/best|good|right|wrong|d4|f7/);
  });
});

describe('what he or the page has named is no secret', () => {
  const here = (his: string[], page: string[] = []) => namedHere(secret(), his, page).sort();
  it('his own words, also half ones', () => {
    expect(here(['can I take on e5?'])).toEqual(expect.arrayContaining(['f3e5', 'e5']));
    expect(here(['what about castling'])).toContain('e1g1');
    expect(here(['is d4 protected?'])).toEqual(['d4']);
    expect(here(['he takes my knight on f3'])).toEqual(['f3']);
    expect(here(['hmm no idea'])).toEqual([]);
  });
  it('a move the page has said', () => {
    expect(here([], ['Better was knight takes on d4.'])).toEqual(expect.arrayContaining(['f3d4', 'd4']));
    expect(here([], ['They played knight to d4.', 'What does it want?'])).toEqual([]);
  });
  it('may be said back, and nothing else', () => {
    const x = secret({ known: new Set(here(['can I take on e5?'])) });
    expect(givesAway('Take on e5, I tell you at once if it is bad.', x)).toBeNull();
    expect(givesAway('Take on d4 instead.', x)).not.toBeNull();
    const y = secret({ known: new Set(here(['is d4 protected?'])) });
    expect(givesAway('No, nothing guards d4.', y)).toBeNull();
    expect(givesAway('No, so take on d4.', y)).not.toBeNull();
  });
});

describe('the drawing', () => {
  const read = { read: () => ({ ok: true as const }), at: {}, draw: () => ({ arrows: [{ from: 'f3', to: 'e5', color: 'green' as const }, { from: 'c4', to: 'f7', color: 'red' as const }, { from: 'd4', to: 'f3', color: 'red' as const }], squares: [], fens: [FEN] }) };
  it('does not show by its colour whether his move is good: theirs keep the colour', () => {
    expect(keepsSecret(read, secret()).draw('x')?.arrows.map((a) => a.color)).toEqual(['blue', 'blue', 'red']);
  });
  it('a sentence that says too much is stopped before the usual check', () => {
    const r = keepsSecret(read, secret());
    expect(r.read('Take on d4.').ok).toBe(false);
    expect(r.read('What does it want?').ok).toBe(true);
  });
});

describe('the tools on this board', () => {
  const engine: CoachEngine = {
    analyse: async (fen) => (fen.split(' ')[1] === 'w'
      ? [{ uci: 'f3d4', san: 'Nxd4', win: 80, pv: ['f3d4', 'e5d4'], depth: 20 }, { uci: 'e1g1', san: 'O-O', win: 60, pv: ['e1g1'], depth: 20 }]
      : [{ uci: 'd4f3', san: 'Nxf3+', win: 60, pv: ['d4f3', 'd1f3'], depth: 20 }]) as never,
    close: () => {},
  };
  let n = 0;
  async function call(name: string, input: unknown, x = secret()) {
    const events: CoachEvent[] = [];
    const s = newSession(`secret-tools-${n++}`, undefined, 'test');
    s.view = { fen: FEN };
    const ctx: ToolCtx = { s, engine, him: 'white', emit: (e) => events.push(e) };
    const r = await runTool(ctx, name, input, secretTools(x));
    return { text: r.content, out: JSON.parse(r.content), events, s };
  }

  it('who is better is told, the best moves are not', async () => {
    const { out, text } = await call('evaluate_position', {});
    expect(out.his_winning_chance).toBe(80);
    expect(out.best_moves).toMatch(/^left out/);
    expect(text).not.toMatch(/Nxd4|O-O/);
  });
  it('a move is judged without the better one', async () => {
    const { out, text } = await call('evaluate_move', { move: 'Nxe5' });
    expect(out.move.san).toBe('Nxe5');
    expect(out.lost).toBeGreaterThan(0);
    expect(text).not.toMatch(/Nxd4/);
  });
  it('"why not castle?": their answer to a move he has named may be told, and the move to find still not', async () => {
    const known = new Set(['e1g1', 'e1', 'g1']);
    const x = secret({ known, reveal: (names) => names.forEach((n) => known.add(n)) });
    const why = 'After castling, their knight on d4 takes your knight.';
    expect(givesAway(why, x)).not.toBeNull();
    await call('evaluate_move', { move: 'O-O' }, x);
    expect(givesAway(why, x)).toBeNull();
    for (const s of ['So take on d4 first.', 'Nxd4 is better.']) expect(givesAway(s, x), s).not.toBeNull();
    // a move that only the coach has looked at opens nothing
    const other = new Set<string>(), y = secret({ known: other, reveal: (names) => names.forEach((n) => other.add(n)) });
    await call('evaluate_move', { move: 'O-O' }, y);
    expect(other.size).toBe(0);
  });
  it('threats: theirs, and his pieces in danger; his own chances are left out', async () => {
    const { out, text } = await call('list_threats', {});
    expect(Object.keys(out)).toContain('black_threatens_next');
    expect(Object.keys(out)).not.toContain('white_can_play_now');
    expect(out.in_danger.every((x: { side: string }) => x.side === 'white')).toBe(true);
    expect(out.left_out).toMatch(/still looking/);
    expect(text).not.toMatch(/Nxd4/);
  });
  it('another position is looked at as anywhere', async () => {
    const { out } = await call('evaluate_position', { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' });
    expect(out.best_moves).toHaveLength(2);
  });
  it('an arrow does not show what a sentence may not say', async () => {
    expect((await call('draw', { arrows: [{ from: 'f3', to: 'd4' }] })).out.refused).toMatch(/nobody has named/);
    expect((await call('draw', { arrows: [{ from: 'c4', to: 'f7' }] })).out.refused).toMatch(/nobody has named/);
    expect((await call('draw', { arrows: [{ from: 'd4', to: 'f3', color: 'red' }] })).out.accepted).toBe(true);
    expect((await call('draw', { arrows: [{ from: 'f3', to: 'e5' }] }, secret({ known: new Set(['f3e5', 'e5']) }))).out.accepted).toBe(true);
    expect((await call('draw', { squares: [{ square: 'c1' }] })).out.accepted).toBe(true);
    expect((await call('draw', { squares: [{ square: 'c3' }] }, secret({ good: ['b1c3'] }))).out.refused).toMatch(/one square/);
  });
  it('while the bot thinks, its moves are told and his answers are not', async () => {
    const theirs = FEN.replace(' w ', ' b ');
    const { out } = await call('evaluate_position', { fen: theirs });
    expect(out.best_moves).toHaveLength(1);
    const t = await call('list_threats', { fen: theirs });
    expect(Object.keys(t.out)).toContain('black_can_play_now');
    expect(Object.keys(t.out)).not.toContain('white_threatens_next');
  });
});
