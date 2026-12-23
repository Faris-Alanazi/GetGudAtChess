// What to look at in the position in front of him: the right question, one step more the second time, and the move only in the
// part that is for later.
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../src/contracts/types';
import { load, playUci } from '../../src/core/board';
import type { CoachEngine } from './nodeEngine';
import { leadIn, type Lead } from './playLead';
import { givesAway, type Secret } from './playSecret';

const L = (uci: string, win: number, more: Partial<EngineLine> = {}): EngineLine => ({ uci, san: uci, win, cp: Math.round((win - 50) * 12), pv: [uci], depth: 18, ...more });
/** An engine that finds the positions quiet, but for the ones that are told: by the board and whose turn it is. */
const engineOf = (known: Record<string, EngineLine[]>): CoachEngine & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    analyse: async (fen) => {
      asked.push(fen);
      const [board, turn] = fen.split(' ');
      const hit = known[`${board} ${turn}`];
      const m = load(fen)?.moves({ verbose: true })[0];
      return (hit ?? (m ? [L(m.from + m.to, 50)] : [])).map((l) => ({ ...l, san: playUci(load(fen)!, l.uci)?.san ?? l.uci }));
    },
    close: () => {},
  };
};
const at = (fen: string) => fen.split(' ').slice(0, 2).join(' ');
const secretAt = (fen: string, best: string, names: readonly string[] = []): Secret => ({ fen, him: fen.split(' ')[1] === 'w' ? 'white' : 'black', good: [best], known: new Set(names) });

async function lead(fen: string, lines: EngineLine[], more: Record<string, EngineLine[]> = {}, prev?: { fen: string; uci: string }): Promise<Lead> {
  const engine = engineOf({ [at(fen)]: lines, ...more });
  return (await leadIn(engine, fen, await engine.analyse(fen, 1, 3), prev))!;
}

const QUEEN = '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1';
const MATE_NEXT = 'rnb1k1nr/pppp1ppp/8/2b1p3/2B1P2q/2N5/PPPP1PPP/R1BQK1NR w KQkq - 4 4';
const CALM = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('what to look at', () => {
  it('something to win: Chance?, then the piece and what it does', async () => {
    const x = await lead(QUEEN, [L('c3d5', 75, { cp: 300, pv: ['c3d5', 'e8d7'] })]);
    expect(x.first).toMatch(/^Chance\?/);
    expect(x.first).not.toMatch(/knight|queen/);
    expect(x.more).toMatch(/a take, and the knight on c3/);
    expect(x.move.san).toBe('Nxd5');
    expect(x.move.why[0]).toBe('Knight takes on d5 wins the queen.');
    expect(x.own[2]).toBe('Knight takes on d5 wins the queen.');
  });

  it('something they want: Threat?, then what it is in words', async () => {
    const pass = 'rnb1k1nr/pppp1ppp/8/2b1p3/2B1P2q/2N5/PPPP1PPP/R1BQK1NR b';
    const x = await lead(MATE_NEXT, [L('d1e2', 60, { pv: ['d1e2', 'g8f6'] })], {
      [pass]: [L('h4f2', 100, { mate: 1, cp: undefined })],
      'rnb1k1nr/pppp1ppp/8/2b1p3/2B1P3/2N5/PPPPQqPP/R1B1K1NR w': [L('e2f2', 95)],
    });
    expect(x.first).toMatch(/^Threat\?/);
    expect(x.first).not.toMatch(/f2|queen/);
    expect(x.more).toBe('What the bot wants: queen takes on f2, which would be checkmate.');
    expect(x.own[1]).toBe('They want queen takes on f2, which would be checkmate. How do you stop that?');
    expect(x.names).toEqual(expect.arrayContaining(['h4', 'f2']));
    expect(x.move.san).toBe('Qe2');
    expect(x.own[2]).toBe('Queen to e2 stops their queen takes on f2, which would be checkmate.');
  });

  it('nothing urgent: Better?, and the piece that could do more', async () => {
    const x = await lead(CALM, [L('f1b5', 55, { pv: ['f1b5', 'a7a6'] })]);
    expect(x.first).toMatch(/^Better\?.*not out yet/);
    expect(x.more).toMatch(/bishop on f1 still stands where it began/);
    expect(x.own[0]).toBe('There is no quick win here. Which of your pieces is not out yet?');
    expect(x.own[2]).toBe('Play bishop to b5. It brings out a piece that still stood where it began.');
  });

  it('a pawn they can take is no calm position, also when the engine calls it a small thing', async () => {
    // 1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6: the knight attacks the pawn on e4
    const x = await lead('rnbqkb1r/pp2pppp/3p1n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 1 5', [L('b1c3', 55, { pv: ['b1c3', 'a7a6'] })]);
    expect(x.first).toMatch(/^Threat\?: the bot can take something next/);
    expect(x.first).not.toMatch(/pawn|e4/);
    expect(x.more).toBe('What the bot can take: the pawn on e4.');
    expect(x.own[1]).toBe('They can take your pawn on e4. What can you do about that?');
    expect(x.move.why).toEqual(['After it they can no longer win your pawn on e4.', 'It brings out a piece that still stood where it began.']);
    expect(x.own[2]).toBe('Play knight to c3. After it they can no longer win your pawn on e4.');
  });

  it('a king that should castle, a pawn that takes space, a plain calm move', async () => {
    const castle = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect((await lead(castle, [L('e1g1', 55)])).first).toMatch(/king/);
    expect((await lead('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [L('e2e4', 53)])).first).toMatch(/pawns/);
    expect((await lead('4k3/pppppppp/8/8/8/5N2/PPPPPPPP/4KQ2 w - - 0 1', [L('f3g5', 53)])).first).toMatch(/compare two/);
  });

  it('in check: what helps against a check', async () => {
    const x = await lead('4k3/8/8/8/8/8/4r3/4K1N1 w - - 0 1', [L('g1e2', 60, { cp: 300 })]);
    expect(x.first).toMatch(/in check/);
    expect(x.more).toMatch(/can be taken/);
    const between = '4k3/8/8/8/4r3/8/3P1P2/3QK2R w - - 0 1';
    expect((await lead(between, [L('d1e2', 40)])).more).toBe('Something can come between: the queen on d1.');
    expect((await lead(between.replace('3P1P2', 'P2P1P2'), [L('e1f1', 40)])).own[1]).toBe('Your king has to go. Where is it safe?');
  });

  it('they have just taken something: can he take back?', async () => {
    const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 2';
    const now = 'rnbqkbnr/ppp1pppp/8/8/4p3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 3';
    const x = await lead(now, [L('c3e4', 55, { cp: 40, pv: ['c3e4', 'c8f5'] })], {}, { fen: before, uci: 'd5e4' });
    expect(x.first).toMatch(/just taken/);
    expect(x.more).toMatch(/knight on c3/);
    const secret = { ...secretAt(now, 'c3e4'), last: { to: 'e4', took: true } };
    for (const t of [x.first, x.more, x.own[0], x.own[1]]) expect([t, givesAway(t, secret)]).toEqual([t, null]);
  });

  it('a pawn move is said as one', async () => {
    const x = await lead('4k3/8/6b1/8/8/7P/8/4K3 w - - 0 1', [L('h3h4', 60, { pv: ['h3h4', 'e8e7'] })], { '4k3/8/6b1/8/7P/8/8/4K3 w': [L('h4h5', 90, { cp: 0, pv: ['h4h5', 'e8e7', 'h5g6'] })] });
    expect(x.move.why[0]).toMatch(/^Pawn to h4 /);
    expect(x.more).toMatch(/an attack, and the pawn on h3/);
  });

  it('one legal move is no riddle', async () => {
    expect((await lead('7k/8/8/8/8/8/r7/6rK w - - 0 1', [L('h1g1', 3)])).first).toMatch(/only one legal move/);
  });
});

describe('what is said the first and the second time gives nothing away', () => {
  it.each([[QUEEN, 'c3d5', { cp: 300, pv: ['c3d5', 'e8d7'] }], [CALM, 'f1b5', {}], ['r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1', {}], ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', {}],
    ['4k3/pppppppp/8/8/8/5N2/PPPPPPPP/4KQ2 w - - 0 1', 'f3g5', {}], ['4k3/8/8/8/8/8/4r3/4K1N1 w - - 0 1', 'g1e2', { cp: 300 }]] as [string, string, Partial<EngineLine>][])('%s %s', async (fen, best, more) => {
    const x = await lead(fen, [L(best, 60, more)]);
    for (const t of [x.own[0], x.own[1], x.first, x.more]) for (const part of t.split(/(?<=[.?]) /)) expect([part, givesAway(part, secretAt(fen, best, x.names))]).toEqual([part, null]);
  });
});

describe('the engine', () => {
  it('looks once at a position, also when he asks again', async () => {
    const engine = engineOf({ [at(CALM)]: [L('f1c4', 55)] });
    const lines = await engine.analyse(CALM, 1, 3);
    await leadIn(engine, CALM, lines);
    const n = engine.asked.length;
    await leadIn(engine, CALM.replace(' 2 3', ' 4 9'), lines);
    expect(engine.asked.length).toBe(n);
  });
  it('has nothing to say: no lead', async () => {
    expect(await leadIn(engineOf({}), QUEEN.replace('N', 'B'), [])).toBeNull();
  });
});
