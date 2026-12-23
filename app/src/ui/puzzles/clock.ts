// The clock of a session, as plain steps: it runs while he thinks and stands still while an answer is on the board
// ("when I click to the next puzzle, the time continues"). It only stores how much was used and since when it runs, so a
// slow tab or a missed tick can never change it. A session without a limit uses it to add up the time he really played.
export interface Clock {
  /** All the time there is (ms); null: no limit. */
  limit: number | null;
  /** Used up before it last stood still. */
  used: number;
  /** When it last began to run; null: it stands still. */
  since: number | null;
}

export const newClock = (limit: number | null): Clock => ({ limit, used: 0, since: null });

export const usedAt = (c: Clock, now: number): number => c.used + (c.since === null ? 0 : Math.max(0, now - c.since));

/** It runs (again). */
export const run = (c: Clock, now: number): Clock => (c.since === null ? { ...c, since: now } : c);

/** It stands still. */
export const hold = (c: Clock, now: number): Clock => (c.since === null ? c : { ...c, used: usedAt(c, now), since: null });

/** What is left; null without a limit. */
export const leftAt = (c: Clock, now: number): number | null => (c.limit === null ? null : Math.max(0, c.limit - usedAt(c, now)));

export const isOut = (c: Clock, now: number): boolean => leftAt(c, now) === 0;

/** "4:05": rounded up, so 0:00 is only shown when the time is over. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
