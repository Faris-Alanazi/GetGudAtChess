import { describe, expect, it } from 'vitest';
import { COMEBACK_DAYS, LEARNED_AFTER, afterRun, asksOf, dayAfter, dueOf, expandLine, gradeRun, lineState, playNext, practiceOrder, progressLabel, startRun, summarise, tryMove } from './trainer';
import type { CourseLine, CourseProgress } from './types';

const sans = (s: string) => s.split(' ').map((san) => ({ san, idea: `idea of ${san}` }));

describe('expandLine', () => {
  it('plays the moves and marks the player\'s own', () => {
    const p = expandLine(sans('e4 c6 d4 d5'), 'black');
    expect(p.map((x) => x.uci)).toEqual(['e2e4', 'c7c6', 'd2d4', 'd7d5']);
    expect(p.map((x) => x.mine)).toEqual([false, true, false, true]);
    expect(p[0].fenBefore.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w')).toBe(true);
    expect(p[1].fenBefore).toBe(p[0].fenAfter);
    expect(p[3].idea).toBe('idea of d5');
    expect(p[3].draw).toEqual([]);
  });

  it('throws with the move number on an illegal move', () => {
    expect(() => expandLine(sans('d4 d5 Bf4 Bf5 c4 e6 Qb3 Qb6'), 'white')).toThrow(/4\.\.\.Qb6/);
    expect(() => expandLine(sans('e4 e5 Nd2'), 'white')).toThrow(/2\.Nd2/);
  });
});

describe('a run from memory', () => {
  const white = expandLine(sans('d4 d5 Bf4 Nf6 e3'), 'white');
  const black = expandLine(sans('e4 c6 d4 d5'), 'black');

  it('asks for his own moves after the first ones on the board', () => {
    expect(asksOf(white, 0)).toEqual([0, 2, 4]);
    expect(asksOf(white, 1)).toEqual([2, 4]);
    expect(asksOf(black, 2)).toEqual([3]);
  });

  it('a wrong move is a slip: nothing moves, and the move he missed may be shown', () => {
    const r = tryMove(white, startRun(0), 'e2e4');
    expect(r).toEqual({ ok: false, run: { shown: 0, slips: 1, slipped: [0], missed: true } });
    // wrong again at the same move: another slip, the same place
    const again = tryMove(white, r.run, 'g1f3');
    expect(again.run).toEqual({ shown: 0, slips: 2, slipped: [0], missed: true });
  });

  it('the right move goes on the board, and the other side\'s plays by itself', () => {
    const r = tryMove(white, { shown: 0, slips: 1, slipped: [0], missed: true }, 'd2d4');
    expect(r).toEqual({ ok: true, run: { shown: 1, slips: 1, slipped: [0], missed: false } });
    expect(playNext(r.run)).toEqual({ shown: 2, slips: 1, slipped: [0], missed: false });
  });

  it('is over after the last move; then nothing counts any more', () => {
    const over = startRun(4);
    expect(tryMove(black, over, 'a7a6')).toEqual({ ok: false, run: over });
  });

  it('a promotion counts only with the same piece (whole uci)', () => {
    const p = expandLine(sans('a4 b5 axb5 a6 bxa6 Bb7 axb7 Nc6 bxa8=Q'), 'white');
    expect(p[8].uci).toBe('b7a8q');
    expect(tryMove(p, startRun(8), 'b7a8n').ok).toBe(false);
    expect(tryMove(p, startRun(8), 'b7a8').ok).toBe(false);
    expect(tryMove(p, startRun(8), 'b7a8q')).toMatchObject({ ok: true, run: { shown: 9 } });
  });
});

describe('gradeRun', () => {
  it('a clean run adds one, a run with slips sets clean runs back to 0', () => {
    const a = gradeRun(undefined, 'x', 0, 1);
    expect(a).toMatchObject({ id: 'x', attempts: 1, cleanRuns: 1, slips: 0, lastAt: 1 });
    const b = gradeRun(a, 'x', 2, 2);
    expect(b).toMatchObject({ attempts: 2, cleanRuns: 0, slips: 2 });
    expect(b.learnedAt).toBeUndefined();
  });

  it('learnedAt is set when clean runs reach LEARNED_AFTER, and kept', () => {
    let p = gradeRun(undefined, 'x', 0, 1);
    for (let i = 2; i <= LEARNED_AFTER; i++) p = gradeRun(p, 'x', 0, i);
    expect(p.cleanRuns).toBe(LEARNED_AFTER);
    expect(p.learnedAt).toBe(LEARNED_AFTER);
    const later = gradeRun(p, 'x', 1, 99);
    expect(later.learnedAt).toBe(LEARNED_AFTER);
  });

  it('says in words how far a line is', () => {
    const now = at(10);
    expect(progressLabel(undefined, now)).toBe('New');
    expect(progressLabel(gradeRun(undefined, 'x', 0, 1), now)).toBe('1 of 3 clean runs');
    expect(progressLabel({ id: 'x', attempts: 0, cleanRuns: 0, slips: 0, seenAt: 5 }, now)).toBe('Seen, not practised yet');
    expect(progressLabel(learned(at(10)), now)).toBe('Learned, back in 7 days');
    expect(progressLabel(learned(at(4)), now)).toBe('Learned, back tomorrow');
    expect(progressLabel(learned(at(3)), now)).toBe('Learned, time to refresh it');
  });
});

/** Noon (or another hour) of a day of March 2027, on the clock of the computer that runs the test. */
const at = (day: number, hour = 12) => new Date(2027, 2, day, hour).getTime();
const midnight = (day: number) => new Date(2027, 2, day).getTime();
/** A line learned by three clean runs at that moment. */
const learned = (when: number): CourseProgress => {
  let p: CourseProgress | undefined;
  for (let i = 0; i < LEARNED_AFTER; i++) p = gradeRun(p, 'x', 0, when);
  return p!;
};

describe('a learned line comes back', () => {
  it('counts in days: from midnight on', () => {
    expect(dayAfter(at(1, 23), 1)).toBe(midnight(2));
    expect(dayAfter(at(1, 0), 7)).toBe(midnight(8));
    expect(dayAfter(new Date(2027, 11, 31, 18).getTime(), 1)).toBe(new Date(2028, 0, 1).getTime());
  });

  it('has no date until it is learned, then comes back after a week', () => {
    const two = gradeRun(gradeRun(undefined, 'x', 0, at(1)), 'x', 0, at(1));
    expect(dueOf(two)).toBeUndefined();
    const p = learned(at(1));
    expect(p).toMatchObject({ learnedAt: at(1), fresh: 0, dueAt: midnight(8) });
    expect(lineState(p, at(7, 23))).toBe('learned');
    expect(lineState(p, midnight(8))).toBe('due');
  });

  it('comes back after 7, 21, 60 and 120 days, and then every 120', () => {
    let p = learned(at(1));
    const gaps: number[] = [];
    for (let i = 0; i < 5; i++) {
      const played = dueOf(p)!;
      p = gradeRun(p, 'x', 0, played);
      gaps.push(Math.round((dueOf(p)! - played) / 86_400_000));
    }
    expect(COMEBACK_DAYS).toEqual([7, 21, 60, 120]);
    expect(gaps).toEqual([21, 60, 120, 120, 120]);
  });

  it('a slip brings it back tomorrow; clean again tomorrow, it starts over with a week', () => {
    let p = learned(at(1));
    p = gradeRun(p, 'x', 0, at(8)); // the first refresh: three weeks now
    p = gradeRun(p, 'x', 1, at(29));
    expect(dueOf(p)).toBe(midnight(30));
    expect(p.learnedAt).toBe(at(1)); // it stays learned
    // "Again" right after the slip does not send it away for a week
    const again = gradeRun(p, 'x', 0, at(29, 13));
    expect(dueOf(again)).toBe(midnight(30));
    const next = gradeRun(again, 'x', 0, at(30));
    expect(dueOf(next)).toBe(new Date(2027, 3, 6).getTime());
    expect(next.fresh).toBe(0);
  });

  it('played sooner than asked, it keeps its step and counts from today', () => {
    const p = gradeRun(learned(at(1)), 'x', 0, at(5));
    expect(p.fresh).toBe(0);
    expect(dueOf(p)).toBe(midnight(12));
  });

  it('a line learned before the comebacks existed comes back a week after its last run', () => {
    const old: CourseProgress = { id: 'x', attempts: 4, cleanRuns: 4, slips: 0, learnedAt: at(1), lastAt: at(3) };
    expect(dueOf(old)).toBe(midnight(10));
    expect(lineState(old, at(9))).toBe('learned');
    expect(dueOf(gradeRun(old, 'x', 0, at(10)))).toBe(midnight(31));
  });

  it('tells new, started, learned and due apart (a line only looked at is still new)', () => {
    expect(lineState(undefined, at(1))).toBe('new');
    expect(lineState({ id: 'x', attempts: 0, cleanRuns: 0, slips: 0, seenAt: 1 }, at(1))).toBe('new');
    expect(lineState(gradeRun(undefined, 'x', 1, 1), at(1))).toBe('started');
  });
});

describe('what to practise first', () => {
  it('lines to refresh (the longest waiting first), then started ones, then new ones, then the rest by date', () => {
    const progress = {
      fresh: learned(at(20)),
      late: learned(at(5)),
      later: learned(at(2)),
      begun: gradeRun(undefined, 'begun', 0, at(19)),
      soon: learned(at(15)),
    };
    expect(practiceOrder(['new1', 'fresh', 'late', 'begun', 'later', 'new2', 'soon'], progress, at(20)))
      .toEqual(['later', 'late', 'begun', 'new1', 'new2', 'soon', 'fresh']);
  });
  it('a line he has looked at comes before one he has never seen', () => {
    const progress = { b: { id: 'b', attempts: 0, cleanRuns: 0, slips: 0, seenAt: 1 }, d: gradeRun(undefined, 'd', 1, at(1)) };
    expect(practiceOrder(['a', 'b', 'c', 'd'], progress, at(2))).toEqual(['d', 'b', 'a', 'c']);
  });
});

describe('what to say after a run', () => {
  it('counts the clean runs until the line is learned, and says when it comes back', () => {
    const one = gradeRun(undefined, 'x', 0, at(1));
    expect(afterRun(one, 0, at(1))).toBe('1 of 3 clean runs in a row.');
    expect(afterRun(learned(at(1)), 0, at(1))).toBe('This line is learned. It comes back in 7 days.');
    const again = gradeRun(learned(at(1)), 'x', 0, at(8));
    expect(afterRun(again, 0, at(8))).toBe('You still know it. It comes back in 21 days.');
  });
  it('after a slip', () => {
    expect(afterRun(gradeRun(undefined, 'x', 2, at(1)), 2, at(1))).toBe('3 clean runs in a row learn a line.');
    expect(afterRun(gradeRun(learned(at(1)), 'x', 1, at(8)), 1, at(8))).toBe('It comes back tomorrow.');
    // clean again on the same evening: still tomorrow
    const same = gradeRun(gradeRun(learned(at(1)), 'x', 1, at(8)), 'x', 0, at(8, 13));
    expect(afterRun(same, 0, at(8, 13))).toBe('You still know it. It comes back tomorrow.');
  });
});

describe('summarise', () => {
  const line = (id: string) => ({ id }) as CourseLine;
  it('counts learned lessons and points at the first one not learned', () => {
    const lines = [line('a'), line('b'), line('c')];
    expect(summarise(lines, {}, at(1))).toEqual({ lines: 3, learned: 0, due: 0, nextLineId: 'a' });
    expect(summarise(lines, { a: learned(at(1)) }, at(1))).toEqual({ lines: 3, learned: 1, due: 0, nextLineId: 'b' });
  });
  it('a line to refresh is still learned, and comes first', () => {
    const lines = [line('a'), line('b'), line('c')];
    expect(summarise(lines, { b: learned(at(1)) }, at(20))).toEqual({ lines: 3, learned: 1, due: 1, nextLineId: 'b' });
    expect(summarise([], {}, at(1))).toEqual({ lines: 0, learned: 0, due: 0, nextLineId: '' });
  });
});
