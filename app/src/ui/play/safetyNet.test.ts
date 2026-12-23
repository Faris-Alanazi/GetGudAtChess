import { describe, expect, it } from 'vitest';
import { momentInPlay } from '../../coach/brain/moments';
import type { MoveFacts } from '../../coach/protocol';
import { answerText, attemptsFor, foundAfter, foundShot, freshNet, holdsNow, netAfterMove, punishOf, shownNow, stopFor, summarise, times, type StopRecord } from './safetyNet';

// 1. e4 e5 2. Nf3 Nc6: White to move.
const F1 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const F2 = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

function facts(p: Partial<MoveFacts>): MoveFacts {
  return {
    ply: 5, san: 'Bc4', uci: 'f1c4', fenBefore: F1, fenAfter: F2, winBefore: 55, winAfter: 54, loss: 1,
    bestUci: 'f1c4', bestSan: 'Bc4', secondWin: 53, decided: false, special: null, theme: null, ...p,
  };
}

describe('when the coach stops the player', () => {
  it('names the question for each kind of slip', () => {
    expect(stopFor(facts({ loss: 10, theme: 'hung_piece' }))).toEqual({ stop: true, question: 'my_move_safe' });
    expect(stopFor(facts({ loss: 30, theme: 'missed_threat' }))).toEqual({ stop: true, question: 'their_move' });
    // allowing checkmate is a move that was not safe, like a hung piece
    expect(stopFor(facts({ loss: 30, theme: 'allowed_mate' }))).toEqual({ stop: true, question: 'my_move_safe' });
    expect(stopFor(facts({ loss: 12, theme: 'missed_shot' }))).toEqual({ stop: true, question: 'forcing' });
  });

  it('never stops a small slip, and a quiet mistake only from 20 points (no question)', () => {
    expect(stopFor(facts({ loss: 9.9, theme: 'hung_piece' })).stop).toBe(false);
    expect(stopFor(facts({ loss: 15, theme: 'quiet_mistake' })).stop).toBe(false);
    expect(stopFor(facts({ loss: 20, theme: 'quiet_mistake' }))).toEqual({ stop: true, question: null });
  });

  it('the reason the coach explains decides which question it is: a fork the board rule does not see is "Safe?", from 10 points on', () => {
    // the rook steps away; the knight on b4 gives check on c2 and attacks the rook on a1 at the same time
    const fork = facts({
      fenBefore: '4k3/8/8/8/1n6/8/8/R3K2R w - - 0 1', uci: 'h1h2', san: 'Rh2', fenAfter: '4k3/8/8/8/1n6/8/7R/R3K3 b - - 1 1',
      loss: 15, winBefore: 80, winAfter: 65, theme: 'quiet_mistake', bestUci: 'e1d2', bestSan: 'Kd2',
      lines: [{ uci: 'e1d2', win: 80, pv: ['e1d2', 'e8e7'] }], reply: ['b4c2', 'e1d2', 'c2a1'],
    });
    const m = momentInPlay(fork, 'g')!;
    expect(m).toMatchObject({ kind: 'unsafe', ask: 'reply', why: { mechanism: 'fork' }, spot: 'safe.fork', moveNumber: 1, color: 'white' });
    expect(stopFor(fork).stop).toBe(false);
    expect(stopFor(fork, m)).toEqual({ stop: true, question: 'my_move_safe' });
    expect(netAfterMove(freshNet(), fork, m).decision).toMatchObject({ kind: 'stop', question: 'my_move_safe' });
  });

  it('a weaker calm move is still only stopped when it gives away a lot', () => {
    const calm = facts({ uci: 'a2a3', san: 'a3', fenAfter: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/P4N2/1PPP1PPP/RNBQKB1R b KQkq - 0 3', loss: 12, theme: 'quiet_mistake', lines: [{ uci: 'f1c4', win: 55, pv: ['f1c4', 'g8f6'] }], reply: ['g8f6', 'b1c3'] });
    const m = momentInPlay(calm, 'g');
    expect(m).toMatchObject({ kind: 'better', ask: 'move' });
    expect(stopFor(calm, m).stop).toBe(false);
    expect(stopFor({ ...calm, loss: 22 }, m)).toEqual({ stop: true, question: null });
  });

  it('a game paused before the engine lines were kept still has its reason, from the two moves alone', () => {
    const m = momentInPlay(facts({ uci: 'f3g5', san: 'Ng5', fenAfter: 'r1bqkbnr/pppp1ppp/2n5/4p1N1/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 3 3', loss: 35, winAfter: 20, theme: 'hung_piece', punishUci: 'd8g5', punishSan: 'Qxg5' }), 'g');
    expect(m).toMatchObject({ kind: 'unsafe', ask: 'reply', refutation: ['d8g5'], best: { uci: 'f1c4' } });
    expect(momentInPlay(facts({ bestUci: undefined }), 'g')).toBeNull();
  });
});

describe('the flow in one position', () => {
  const slip = facts({ san: 'Nh4', uci: 'f3h4', loss: 30, theme: 'hung_piece', bestUci: 'f1c4', bestSan: 'Bc4' });

  it('first slip: stop (no answer); a second slip after the take-back: the answer; then no more stops there', () => {
    const a = netAfterMove(freshNet(), slip);
    expect(a.decision).toMatchObject({ kind: 'stop', question: 'my_move_safe' });
    const b = netAfterMove(a.mem, { ...slip, uci: 'd2d4', san: 'd4', theme: 'missed_threat' });
    expect(b.decision).toMatchObject({ kind: 'answer', question: 'their_move' });
    const c = netAfterMove(b.mem, { ...slip, uci: 'a2a3', san: 'a3' });
    expect(c.decision.kind).toBe('go');
  });

  it('after a stop, a move that holds is "fixed"; after "Keep my move" the next position starts fresh', () => {
    const a = netAfterMove(freshNet(), slip);
    const ok = netAfterMove(a.mem, facts({}));
    expect(ok.decision.kind).toBe('fixed');
    expect(ok.mem.retry).toBeNull();
    // another position: a slip there is a first stop again
    const other = netAfterMove(ok.mem, { ...slip, fenBefore: F2 });
    expect(other.decision.kind).toBe('stop');
  });

  it('a special move gets praise; an ordinary move nothing', () => {
    expect(netAfterMove(freshNet(), facts({ special: 'great' })).decision.kind).toBe('special');
    expect(netAfterMove(freshNet(), facts({})).decision.kind).toBe('go');
  });

  it('the answer names both arrows in words, never in notation', () => {
    const t = answerText({ ...slip, punishUci: 'd8h4', punishSan: 'Qxh4' });
    expect(t).toBe('A better move was bishop to c4 (green arrow). Your move let them play queen takes on h4 (red arrow).');
  });

  it('without the engine reply, the punishing move comes from the board', () => {
    // 1. e4 e5 2. Qh5?? is fine, but a knight to h4 next to the queen on d8 can be taken
    const p = punishOf({ ...slip, punishUci: undefined, punishSan: undefined });
    expect(p).toEqual({ uci: 'd8h4', san: 'Qxh4' });
  });
});

describe('what is saved', () => {
  const slip = facts({ san: 'Nh4', uci: 'f3h4', loss: 30, theme: 'hung_piece' });

  it('one untimed practice_game record per stop, wrong, with the position before the move', () => {
    const d = netAfterMove(freshNet(), slip).decision;
    const r = attemptsFor('g1', d, slip, 8200, 1000);
    expect(r).toEqual([{
      id: 'g1:5:my_move_safe:1000', at: 1000, kind: 'my_move_safe', source: 'practice_game', fen: F1,
      correct: false, ms: 8200, gameId: 'g1', untimed: true,
    }]);
  });

  it('nothing for an ordinary move or a quiet stop with no question', () => {
    expect(attemptsFor('g1', { kind: 'go' }, facts({}), 100, 1)).toEqual([]);
    const quiet = facts({ loss: 25, theme: 'quiet_mistake', uci: 'a2a3', san: 'a3' });
    expect(attemptsFor('g1', netAfterMove(freshNet(), quiet).decision, quiet, 100, 1)).toEqual([]);
  });

  it('a found winning capture is saved as a right "Chance?" answer', () => {
    // White to move: the knight on e5 is free to take
    const fen = 'rnbqkb1r/pppp1ppp/5n2/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
    const f = facts({ fenBefore: fen, uci: 'f3e5', san: 'Nxe5', bestUci: 'f3e5', bestSan: 'Nxe5' });
    expect(foundShot(f)).toBe(true);
    const r = attemptsFor('g1', { kind: 'go' }, f, 4000, 7);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'forcing', correct: true, untimed: true, source: 'practice_game' });
    expect(foundShot({ ...f, bestUci: 'b1c3' })).toBe(false);
  });

  it('the summary rows are the questions of the list: a move that was not safe counts under Threat?, with the shield', () => {
    const s = summarise([
      { fenBefore: 'a', question: 'my_move_safe', fixed: true },
      { fenBefore: 'b', question: 'my_move_safe', fixed: false },
      { fenBefore: 'c', question: 'their_move', fixed: false },
      { fenBefore: 'd', question: null, fixed: true },
      { fenBefore: 'e', question: 'forcing', fixed: false },
    ]);
    expect(s.stops).toBe(5);
    expect(s.fixed).toBe(2);
    expect(s.byLine).toEqual([
      { line: 'threat', count: 3, unsafe: 2 }, { line: 'chance', count: 1, unsafe: 0 }, { line: null, count: 1, unsafe: 0 },
    ]);
    expect(s.topLine).toBe('threat');
    expect(summarise([{ fenBefore: 'd', question: null, fixed: true }]).byLine).toEqual([{ line: null, count: 1, unsafe: 0 }]);
    expect(summarise([]).topLine).toBeNull();
    // only the questions of the list: the saved kinds (my_move_safe...) are never a row of their own
    expect(Object.keys(s).sort()).toEqual(['byLine', 'fixed', 'shown', 'stops', 'topLine']);
  });

  it('says in plain words what came after the stops, never "after 0 of them"', () => {
    const say = (stops: number, fixed: number) => `The coach stopped you ${times(stops)}. ${foundAfter({ stops, fixed })}`;
    expect(say(1, 1)).toBe('The coach stopped you once. You found a better move after it.');
    expect(say(1, 0)).toBe('The coach stopped you once. You did not find a better move after it.');
    expect(say(2, 0)).toBe('The coach stopped you twice. You did not find a better move after either of them.');
    expect(say(2, 1)).toBe('The coach stopped you twice. You found a better move after one of them.');
    expect(say(5, 0)).toBe('The coach stopped you 5 times. You did not find a better move after any of them.');
    expect(say(5, 3)).toBe('The coach stopped you 5 times. You found a better move after 3 of them.');
    expect(say(5, 5)).toBe('The coach stopped you 5 times. You found a better move every time.');
  });

  it('a better move the coach has shown is not one he found himself', () => {
    const stop = (fenBefore: string): StopRecord => ({ fenBefore, question: 'my_move_safe', fixed: false });
    let stops = [stop('a'), stop('b')];
    // found himself in the first position; in the second he asked twice, then played what he was told
    stops = holdsNow(stops, 'a');
    stops = holdsNow(shownNow(stops, 'b'), 'b');
    expect(stops.map((s) => [s.fixed, !!s.shown])).toEqual([[true, false], [false, true]]);
    const sum = summarise(stops);
    expect([sum.fixed, sum.shown]).toEqual([1, 1]);
    expect(foundAfter(sum)).toBe('You found a better move after one of them. The coach showed it to you once.');
    expect(foundAfter({ stops: 1, fixed: 0, shown: 1 })).toBe('You did not find a better move after it. The coach showed it to you.');
    expect(foundAfter({ stops: 5, fixed: 2, shown: 3 })).toBe('You found a better move after 2 of them. The coach showed it to you 3 times.');
  });
});
