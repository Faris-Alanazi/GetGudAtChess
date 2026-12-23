// Two times are only compared fairly when he had the same time to think. With a longer clock every number looks better,
// with a shorter one worse (a month of 5+3 games beats a month of 3+0 at nearly everything), and that says nothing about him.
import type { GameRecord } from '../contracts/types';

type Clocked = Pick<GameRecord, 'baseSeconds' | 'incrementSeconds'>;

/** The time a game gives him for 40 moves, in seconds. */
export const gameClock = (g: Clocked): number => g.baseSeconds + 40 * g.incrementSeconds;

/** Against the games before: the same time to think, less, or more. Up to a tenth is the same. */
export type ClockChange = 'same' | 'less' | 'more';

export function clockChange(before: Clocked[], after: Clocked[]): ClockChange {
  const mean = (l: Clocked[]) => l.reduce((s, g) => s + gameClock(g), 0) / l.length;
  if (!before.length || !after.length) return 'same';
  const ratio = mean(after) / mean(before);
  return ratio < 0.9 ? 'less' : ratio > 1.1 ? 'more' : 'same';
}

/** A change the clock alone could have made is never called better or worse: better needs no more time, worse no less. */
export const clockAllows = (change: ClockChange, better: boolean): boolean => change === 'same' || (change === 'less') === better;

/** The clock most of these games were played with, as chess.com writes it: "3+2", "10 min". Empty without games. */
export function usualClock(games: Clocked[]): string {
  const by = new Map<string, number>();
  for (const g of games) {
    const min = +(g.baseSeconds / 60).toFixed(1);
    const name = g.incrementSeconds ? `${min}+${g.incrementSeconds}` : `${min} min`;
    by.set(name, (by.get(name) ?? 0) + 1);
  }
  return [...by.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
