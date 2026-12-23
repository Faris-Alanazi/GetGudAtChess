import { describe, expect, it } from 'vitest';
import type { GameAnalysis } from '../../contracts/types';
import type { MoveFacts } from '../protocol';
import { game, moment, records, SLIPS, step, type Slip } from './fixture';
import { allMoments, goodMoment, lessonMoments, MAX_MOMENTS, momentInPlay, momentOf, storyOf, weight } from './moments';

const at = (s: Slip, ply: number, over: Partial<Slip> = {}): Slip => ({ ...s, ply, ...over });

describe('one costly move as a moment: what kind it is, and what he is asked', () => {
  it('his move let them take something: he looks for their reply', () => {
    expect(moment(SLIPS.intoTake)).toMatchObject({ kind: 'unsafe', ask: 'reply', san: 'Ne5', best: { uci: 'f3d4', san: 'Nd4' }, cost: 40 });
  });
  it('their threat stood there already: he looks for the threat, one move earlier', () => {
    expect(moment(SLIPS.ignored)).toMatchObject({ kind: 'threat', ask: 'threat' });
  });
  it('a missed chance and a weaker move: he looks for his own better move', () => {
    expect(moment(SLIPS.freePiece)).toMatchObject({ kind: 'chance', ask: 'move' });
    expect(moment(SLIPS.missedMate)).toMatchObject({ kind: 'chance', ask: 'move', color: 'black' });
    expect(moment(SLIPS.quiet)).toMatchObject({ kind: 'better', ask: 'move' });
  });
  it('checkmate in one is asked, a checkmate many moves deep is only explained', () => {
    expect(moment(SLIPS.mate).ask).toBe('reply');
    expect(moment({ ...SLIPS.mate, depthPlies: 9 }).ask).toBeNull();
  });
  it('what they do to him shows only many moves later, but the better move was there to be seen: that is asked', () => {
    // the pawn on h6 can take the bishop; after the queen move a pawn falls four moves later
    const s: Slip = {
      fen: 'r2qk2r/pp3pp1/2n1pn1p/4N1B1/Qb1pP1P1/3P3P/PP2KP2/R4B1R b kq - 1 15', uci: 'd8d6', refutation: ['g5f6', 'g7f6', 'e5c6', 'b7c6', 'a1c1', 'e8g8', 'c1c6', 'd6b8'],
      best: ['h6g5', 'e5c6', 'b7c6', 'a4b4', 'a8b8'], before: 68, after: 48, depthPlies: 7,
    };
    const x = moment(s);
    expect(x).toMatchObject({ kind: 'unsafe', ask: 'move' });
    // he has just found the better move: "this move" would be that one
    expect(x.why.steps[0].text).toMatch(/^After \.\.\.Qd6 they win your pawn\./);
    expect([x.why.summary, ...x.why.steps.map((y) => y.text)].join(' ')).not.toMatch(/this move|This lets/);
    // as good as something else, or nothing that anybody sees: it is only explained
    const { m, e } = records(s);
    expect(momentOf('g', { ...m, lines: [m.lines![0], { ...m.lines![0], uci: 'd8a5', win: 64 }] }, e, undefined)!.ask).toBeNull();
    expect(moment({ ...s, best: ['a7a5', 'e5c6', 'b7c6'] }).ask).toBeNull();
    // a checkmate many moves deep, while a queen stood there to be taken
    const mate = moment({ fen: '4r1k1/8/8/3n4/8/1B6/5PPP/3R2K1 w - - 0 1', uci: 'd1d2', refutation: ['e8e1'], best: ['b3d5', 'g8f8'], before: 99, after: 0, depthPlies: 9 });
    expect(mate).toMatchObject({ kind: 'unsafe', ask: 'move', why: { summary: 'After Rd2 they can give checkmate at once: rook to e1.' } });
  });
  it('in check nobody can pass: the threat is asked as their reply', () => {
    // the rook gives check and attacks the bishop; the king steps away and the bishop falls
    const x = moment({ fen: '4k3/8/8/8/8/8/8/r1B1K3 w - - 0 1', uci: 'e1d2', refutation: ['a1a2', 'd2e3'], best: ['e1f2'], before: 50, after: 30 }, {});
    expect(['reply', 'move', null]).toContain(x.ask);
    expect(x.ask).not.toBe('threat');
  });
  it('no moment without the engine\'s line, or when he played the best move', () => {
    const { m, e } = game([SLIPS.intoTake]).a.moves.reduce((_, x) => ({ m: x, e: game([SLIPS.intoTake]).a.ledger[0] }), {} as { m: GameAnalysis['moves'][0]; e: GameAnalysis['ledger'][0] });
    expect(momentOf('g', { ...m, lines: [], bestUci: undefined }, e, undefined)).toBeNull();
    expect(momentOf('g', { ...m, lines: [{ ...m.lines![0], uci: m.uci, pv: [m.uci] }] }, e, undefined)).toBeNull();
  });
  it('keeps their last move and his clock', () => {
    const prev = { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4' };
    expect(moment({ ...SLIPS.ignored, prev, spent: 3, clock: 200 })).toMatchObject({ prev: { uci: 'h5g4', san: 'Bg4' }, spent: 3, clock: 200 });
  });
});

/** The same slip as the Play page gets it: the engine's look at a move he has just played. */
function facts(s: Slip): MoveFacts {
  const { m } = records(s);
  return {
    ply: 5, san: m.san, uci: m.uci, fenBefore: m.fenBefore, fenAfter: m.fenAfter, winBefore: m.winBefore, winAfter: m.winAfter, loss: m.loss,
    bestUci: m.bestUci, bestSan: m.bestSan, theme: null, special: null, decided: false, punishUci: s.refutation[0],
    lines: [{ uci: s.best[0], win: s.before, pv: s.best }], reply: s.refutation,
  };
}

describe('a move he has just played on the Play page', () => {
  it('is read exactly like the same move in a saved game: one coach, one reason', () => {
    for (const [name, s] of Object.entries(SLIPS)) {
      const saved = moment(s);
      const now = momentInPlay(facts(s), 'g')!;
      expect(now, name).toMatchObject({ kind: saved.kind, ask: saved.ask, why: saved.why, best: saved.best, refutation: saved.refutation, cost: saved.cost, color: saved.color });
    }
  });
  it('names the weak spot itself, for the habits and for the practice after the game', () => {
    const spot = (s: Slip) => momentInPlay(facts(s), 'g')!.spot;
    expect(spot(SLIPS.intoTake)).toBe('safe.into_take');
    expect(spot(SLIPS.ignored)).toBe('threat.ignored');
    expect(spot(SLIPS.mate)).toBe('safe.mate');
    expect(spot(SLIPS.fork)).toBe('chance.fork');
  });
  it('takes the move number from the position and their last move from the game', () => {
    const prev = { fen: '4k3/8/8/7b/8/5N2/8/4K3 b - - 0 1', uci: 'h5g4', san: 'Bg4' };
    const x = momentInPlay(facts({ ...SLIPS.ignored, fen: SLIPS.ignored.fen.replace(/1$/, '23') }), 'g', prev);
    expect(x).toMatchObject({ gameId: 'g', ply: 5, moveNumber: 23, prev });
  });
  it('a move the engine likes as much is no moment', () => {
    const f = facts(SLIPS.intoTake);
    expect(momentInPlay({ ...f, lines: [{ uci: f.uci, win: 60, pv: [f.uci] }], bestUci: f.uci }, 'g')).toBeNull();
    expect(momentInPlay({ ...f, lines: [], bestUci: undefined }, 'g')).toBeNull();
  });
});

describe('how the game went, for the first sentence', () => {
  it('a loss has its one reason, a win and a draw their own words', () => {
    const { g, a } = game([at(SLIPS.intoTake, 41)]);
    expect(storyOf(g, a)).toBe('blow');
    expect(storyOf({ ...g, result: 'win' }, a)).toBe('win');
    expect(storyOf({ ...g, result: 'draw' }, a)).toBe('draw');
    const won = game([at(SLIPS.freePiece, 41, { after: 88 }), at(SLIPS.freePiece, 43), at(SLIPS.intoTake, 45, { before: 52, after: 50 })]);
    expect(storyOf({ ...won.g, result: 'draw' }, won.a)).toBe('draw_slip');
  });
  it('a loss the analysis says nothing about is a slow one, never a made-up reason', () => {
    const { g, a } = game([at(SLIPS.intoTake, 41)]);
    expect(storyOf(g, { ...a, moves: [] })).toBe('slide');
  });
});

describe('the moments of a game', () => {
  it('at most three, in the order of the game', () => {
    const { g, a } = game([at(SLIPS.quiet, 5), at(SLIPS.intoTake, 41), at(SLIPS.freePiece, 51), at(SLIPS.mate, 61), at(SLIPS.fork, 71)]);
    const out = lessonMoments(g, a);
    expect(out).toHaveLength(MAX_MOMENTS);
    expect(out.map((x) => x.ply)).toEqual([...out.map((x) => x.ply)].sort((x, y) => x - y));
    // a weaker calm move is the first one to be left out
    expect(out.some((x) => x.kind === 'better')).toBe(false);
  });
  it('a moment for which there is only the engine\'s word counts least', () => {
    const x = moment(SLIPS.quiet);
    expect(x.why.bare).toBeUndefined();
    expect(weight({ ...x, why: { ...x.why, bare: true } })).toBeLessThan(weight(x));
  });
  it('the move that decided the game is among them, even with costlier ones around', () => {
    const { g, a } = game([at(SLIPS.freePiece, 11), at(SLIPS.fork, 21), at(SLIPS.mate, 31), at(SLIPS.ignored, 61, { before: 60, after: 10 })]);
    const all = allMoments(g, a);
    expect(all.filter((x) => x.decided).map((x) => x.ply)).toEqual([61]);
    expect(lessonMoments(g, a).map((x) => x.ply)).toContain(61);
  });
  it('the same slip comes once: a knight left hanging for two moves is one lesson', () => {
    const first = at(SLIPS.ignored, 41);
    const again = at({ ...SLIPS.ignored, fen: step(step(first.fen, 'e1f1'), 'e8e7'), uci: 'f1g1', before: 40, after: 12, refutation: ['g4f3', 'g1f2', 'f3h5'] }, 43);
    const { g, a } = game([first, again]);
    expect(allMoments(g, a)).toHaveLength(2);
    expect(lessonMoments(g, a)).toHaveLength(1);
  });
  it('the same kind of slip much later is a second lesson', () => {
    const { g, a } = game([at(SLIPS.ignored, 41), at(SLIPS.ignored, 61)]);
    expect(lessonMoments(g, a)).toHaveLength(2);
  });
  it('from 98% to 5% counts; a small slip in a won game does not', () => {
    const { g, a } = game([at(SLIPS.intoTake, 41, { before: 98, after: 5 }), at(SLIPS.freePiece, 61, { before: 97, after: 84 })]);
    expect(allMoments(g, a).map((x) => x.ply)).toEqual([41]);
  });
  it('a game that is lost anyway, and slips of less than ten points, are left alone', () => {
    const { g, a } = game([at(SLIPS.intoTake, 41, { before: 4, after: 0 }), at(SLIPS.freePiece, 61, { before: 60, after: 53 })]);
    expect(lessonMoments(g, a)).toEqual([]);
    expect(lessonMoments(g, undefined)).toEqual([]);
  });
  it('what he works on now weighs a little more, a scramble on the clock less', () => {
    const x = moment(SLIPS.intoTake);
    expect(weight(x, ['safe.into_take'])).toBeGreaterThan(weight(x));
    expect(weight(moment({ ...SLIPS.intoTake, clock: 2, spent: 1 }))).toBeLessThan(weight(x));
  });
});

describe('something good to start with', () => {
  it('checkmate at the end', () => {
    const { a } = game([SLIPS.missedMate]);
    const last = { ...a.moves[0], san: 'Re1#', isPlayer: true };
    expect(goodMoment({ ...a, moves: [last] })).toMatchObject({ what: 'mate', san: '...Re1#' });
  });
  it('a win he found', () => {
    const { a } = game([SLIPS.freePiece]);
    const chances = [{ ply: 41, found: true, kind: 'winning_shot' }];
    // the knight goes to f6 and hits the king and the queen
    const fork = { ...a.moves[0], fenBefore: '6k1/3q1p1p/6p1/8/4N3/8/5PPP/6K1 w - - 0 1', uci: 'e4f6', san: 'Nf6+' };
    expect(goodMoment({ ...a, moves: [fork], chances } as unknown as GameAnalysis)).toMatchObject({ what: 'found', ply: 41 });
    // a move of Black's is written with its dots, like everywhere else
    const theirs = { ...fork, color: 'black', fenBefore: '6k1/5ppp/8/4n3/8/6P1/3Q1P1P/6K1 b - - 0 1', uci: 'e5f3', san: 'Nf3+' };
    expect(goodMoment({ ...a, moves: [theirs], chances } as unknown as GameAnalysis)).toMatchObject({ what: 'found', san: '...Nf3+' });
    // taking a queen that stands there is no feat: a coach who praises that is not heard the next time
    const free = { ...a.moves[0], fenBefore: '6k1/3q1p1p/6p1/4N3/8/8/5PPP/6K1 w - - 0 1', uci: 'e5d7', san: 'Nxd7' };
    expect(goodMoment({ ...a, moves: [free], chances } as unknown as GameAnalysis)).toBeNull();
  });
  it('a threat he stopped: a big one, after the opening, and not by the obvious move', () => {
    const { a } = game([SLIPS.freePiece]);
    // the rook on e8 goes for the knight on e4; f3 protects it
    const save = { ...a.moves[0], moveNumber: 21, color: 'white', loss: 0, fenBefore: '4r1k1/5ppp/8/8/4N3/8/5PPP/6K1 w - - 0 21', uci: 'f2f3', san: 'f3', fenAfter: '4r1k1/5ppp/8/8/4N3/5P2/6PP/6K1 b - - 0 21' };
    const one = (m: object, handled = true) => goodMoment({ ...a, moves: [m], threats: [{ ply: 41, handled }] } as unknown as GameAnalysis);
    expect(one(save)).toMatchObject({ what: 'stopped', san: 'f3', about: 'your knight on e4' });
    // in the opening everyone answers such threats
    expect(one({ ...save, moveNumber: 5 })).toBeNull();
    // it did not stop it
    expect(one({ ...save, uci: 'h2h3', san: 'h3', fenAfter: '4r1k1/5ppp/8/8/4N3/7P/5PP1/6K1 b - - 0 21' })).toBeNull();
    // a pawn is no big threat
    expect(one({ ...save, fenBefore: '4r1k1/5ppp/8/8/4P3/8/5PPP/6K1 w - - 0 21', fenAfter: '4r1k1/5ppp/8/8/4P3/5P2/6PP/6K1 b - - 0 21' })).toBeNull();
    // checkmate on the back row, and the king gets a way out
    expect(one({ ...save, fenBefore: '3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 21', uci: 'h2h3', san: 'h3', fenAfter: '3r2k1/5ppp/8/8/8/7P/R4PP1/6K1 b - - 0 21' })).toMatchObject({ what: 'stopped', about: 'checkmate' });
  });
  it('a long stretch without a mistake, when there is nothing better to say', () => {
    const { a } = game([SLIPS.freePiece]);
    const calm = (n: number, more: object = {}) => ({ ...a.moves[0], ply: 2 * n + 1, moveNumber: n + 1, color: 'white', san: `m${n}`, loss: 2, winBefore: 50, isPlayer: true, ...more });
    const run = (...moves: object[]) => goodMoment({ ...a, moves } as unknown as GameAnalysis);
    const twelve = Array.from({ length: 12 }, (_, i) => calm(i));
    expect(run(...twelve)).toMatchObject({ what: 'steady', n: 12, san: 'm11' });
    // a mistake ends it, and so does a game that is decided
    expect(run(...twelve.map((m, i) => (i === 6 ? { ...m, loss: 15 } : m)))).toBeNull();
    expect(run(...twelve.map((m, i) => (i === 6 ? { ...m, winBefore: 99 } : m)))).toBeNull();
  });
  it('says nothing when there is nothing', () => {
    expect(goodMoment(game([SLIPS.freePiece]).a)).toBeNull();
    expect(goodMoment(undefined)).toBeNull();
  });
});
