import { describe, expect, it } from 'vitest';
import type { CheckAttempt, CheckKind, GameAnalysis, GameRecord, LedgerEvent } from '../contracts/types';
import {
  checkForMistake, checksUmbrella, median, questionForCause, roundMix, routineLevel, savedByCheck, weakestCheck,
} from './checks';

let k = 0;
const att = (kind: CheckKind, correct: boolean, ms: number, source: CheckAttempt['source'] = 'drill'): CheckAttempt => ({
  id: `a${k}`, at: ++k, kind, source, fen: '', correct, ms,
});

describe('checksUmbrella', () => {
  it('nothing yet: every skill is empty', () => {
    const u = checksUmbrella([]);
    expect(u.id).toBe('routine');
    expect(u.name).toBe('Before every move');
    expect(u.skills).toHaveLength(9);
    expect(u.skills.every((s) => s.status === 'none' && s.value === null && s.n === 0)).toBe(true);
  });

  it('right answers come from drills only, time from both sources', () => {
    const a = [
      ...Array.from({ length: 8 }, (_, i) => att('their_move', i < 6, 2000)),
      att('their_move', true, 9000, 'practice_game'),
      att('their_move', true, 9000, 'practice_game'),
    ];
    const u = checksUmbrella(a);
    const right = u.skills.find((s) => s.id === 'routine_their_move_right')!;
    expect(right.value).toBe(75);
    expect(right.n).toBe(8);
    expect(right.status).toBe('early');
    expect(right.low!).toBeLessThan(75);
    expect(right.high!).toBeGreaterThan(75);
    const time = u.skills.find((s) => s.id === 'routine_their_move_time')!;
    expect(time.n).toBe(10);
    expect(time.value).toBe(2);
    expect(time.status).toBe('ok');
    expect(time.higherIsBetter).toBe(false);
    // the other checks have no data, so there is no total yet
    expect(u.skills.find((s) => s.id === 'routine_all_time')!.value).toBeNull();
  });

  it('the stops of a game with the coach (a whole move of thinking) never count for speed or right answers', () => {
    const net = (kind: CheckKind): CheckAttempt => ({ ...att(kind, false, 60_000, 'practice_game'), untimed: true });
    const a = [att('my_move_safe', true, 1000), net('my_move_safe'), net('my_move_safe'), net('forcing')];
    const u = checksUmbrella(a);
    const time = u.skills.find((s) => s.id === 'routine_my_move_safe_time')!;
    expect(time.n).toBe(1);
    expect(time.value).toBe(1);
    expect(u.skills.find((s) => s.id === 'routine_forcing_time')!.n).toBe(0);
    expect(u.skills.find((s) => s.id === 'routine_my_move_safe_right')!.n).toBe(1);
    expect(routineLevel(a).totalSeconds).toBeNull();
  });

  it('uses the last 50 and adds the four medians', () => {
    const a: CheckAttempt[] = [];
    for (let i = 0; i < 60; i++) a.push(att('loose_pieces', false, 10_000)); // old and wrong
    for (let i = 0; i < 50; i++) a.push(att('loose_pieces', true, 1000));
    a.push(att('their_move', true, 1500), att('forcing', true, 1000), att('my_move_safe', true, 500));
    const u = checksUmbrella(a);
    const loose = u.skills.find((s) => s.id === 'routine_loose_pieces_right')!;
    expect(loose.value).toBe(100);
    expect(loose.n).toBe(50);
    const all = u.skills.find((s) => s.id === 'routine_all_time')!;
    expect(all.value).toBeCloseTo(4, 5);
    expect(all.n).toBe(1);
    expect(all.status).toBe('early');
  });

  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('which check would have saved the player', () => {
  const ev = (cause: LedgerEvent['cause'], cost: number, extra: Partial<LedgerEvent> = {}): LedgerEvent =>
    ({ cause, cost, fenBefore: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', playedUci: 'e1e2', ...extra }) as LedgerEvent;

  it('maps each kind of mistake to a check', () => {
    expect(checkForMistake(ev('missed_threat', 20))).toBe('their_move');
    expect(checkForMistake(ev('missed_shot', 20))).toBe('forcing');
    expect(checkForMistake(ev('hung_piece', 20))).toBe('my_move_safe');
    expect(checkForMistake(ev('walked_into_tactic', 20))).toBe('my_move_safe');
    expect(checkForMistake(ev('allowed_mate', 20))).toBe('my_move_safe');
    expect(checkForMistake(ev('quiet_mistake', 20))).toBeNull();
    // the bishop on c3 was already unprotected before the player's pawn move
    expect(checkForMistake(ev('hung_piece', 20, {
      fenBefore: '2r1k3/8/8/8/8/2B5/P7/4K3 w - - 0 1', playedUci: 'a2a3', refutation: ['c8c3'],
    }))).toBe('my_move_safe');
  });

  it('counts the player\'s last games only, mistakes of 10 points or more, and names the check to train first', () => {
    const games = [1, 2, 3].map((t) => ({ id: `g${t}`, playedAt: t, speed: 'blitz', plyCount: 40 }) as GameRecord);
    const an = (id: string, ledger: LedgerEvent[]) => ({ id, gameId: id, ledger }) as unknown as GameAnalysis;
    const analyses = {
      g1: an('g1', [ev('missed_shot', 50)]), // oldest: left out with last = 2
      g2: an('g2', [ev('hung_piece', 30), ev('hung_piece', 6)]),
      g3: an('g3', [ev('missed_threat', 12), ev('hung_piece', 15)]),
    };
    const s = savedByCheck(analyses, games, 'all', 2);
    expect(s.games).toBe(2);
    expect(s.rows.find((r) => r.kind === 'my_move_safe')).toEqual({ kind: 'my_move_safe', count: 2, cost: 45 });
    expect(s.rows.find((r) => r.kind === 'their_move')!.count).toBe(1);
    expect(s.rows.find((r) => r.kind === 'forcing')!.count).toBe(0);
    expect(s.first).toBe('my_move_safe');
    expect(savedByCheck({}, [], 'all').first).toBeNull();
  });
});

describe('the hint question for a practice position', () => {
  it('names the question that catches each kind of mistake, or none', () => {
    expect(questionForCause('hung_piece')).toBe('my_move_safe');
    expect(questionForCause('walked_into_tactic')).toBe('my_move_safe');
    expect(questionForCause('allowed_mate')).toBe('my_move_safe');
    expect(questionForCause('missed_threat')).toBe('their_move');
    expect(questionForCause('missed_shot')).toBe('forcing');
    expect(questionForCause('quiet_mistake')).toBeNull();
    expect(questionForCause('endgame_technique')).toBeNull();
  });
});

describe('round mix and levels', () => {
  it('an even mix before any practice; then the weakest check gets the most, never fewer than two', () => {
    expect(roundMix([], 12)).toEqual({ their_move: 3, forcing: 3, my_move_safe: 3, loose_pieces: 3 });
    const a = [
      ...Array.from({ length: 10 }, () => att('their_move', true, 1000)),
      ...Array.from({ length: 10 }, () => att('forcing', true, 1000)),
      ...Array.from({ length: 10 }, (_, i) => att('my_move_safe', i < 3, 1000)),
      ...Array.from({ length: 10 }, (_, i) => att('loose_pieces', i < 7, 1000)),
    ];
    const m = roundMix(a, 12);
    expect(m).toEqual({ their_move: 2, forcing: 2, my_move_safe: 5, loose_pieces: 3 });
    expect(weakestCheck(a)).toBe('my_move_safe');
  });

  it('levels: Learning until all right, then by the total time', () => {
    expect(routineLevel([]).name).toBe('Learning');
    expect(routineLevel([]).next!.name).toBe('Steady');
    const all = (right: boolean, ms: number) =>
      (['their_move', 'forcing', 'my_move_safe', 'loose_pieces'] as CheckKind[]).flatMap((kind) =>
        Array.from({ length: 6 }, () => att(kind, right, ms)));
    const slow = routineLevel(all(true, 3000)); // 12 seconds in all
    expect(slow.level).toBe(0);
    expect(slow.next!.needs).toEqual(['Run the whole routine in under 10 seconds. Now 12.0 seconds.']);
    expect(routineLevel(all(true, 2000)).name).toBe('Steady');
    expect(routineLevel(all(true, 1000)).name).toBe('Fast');
    const top = routineLevel(all(true, 500));
    expect(top.name).toBe('Automatic');
    expect(top.next).toBeNull();
    const wrong = routineLevel(all(false, 500));
    expect(wrong.level).toBe(0);
    expect(wrong.next!.needs[0]).toMatch(/right 85% of the time. Now 0%/);
  });
});
